import assert from 'node:assert/strict';
import test from 'node:test';
import handler from '../api/transfers.ts';
import {
  TRANSFER_ORIGIN,
  TRANSFER_TTL_MS,
  createBrowserEcdhKeyPair,
  decryptTransferChunks,
  deriveTransferAesKey,
  encodeBase64Url,
  exportRawPublicKey,
  parseTransferQr,
  transferChunkAad,
} from '../src/app/services/transfer-crypto.ts';

test('pairs a browser and phone through the API, decrypts the CSV, then consumes the relay session', async () => {
  process.env.UPSTASH_REDIS_REST_URL = 'https://redis.e2e.invalid';
  process.env.UPSTASH_REDIS_REST_TOKEN = 'e2e-only-token';
  process.env.TRANSFER_ALLOWED_ORIGINS = 'https://mizani.test';
  const redis = new Map();
  const active = new Map();
  const rateLimits = new Map();
  globalThis.fetch = async (_url, options) => {
    assert.equal(options.headers.Authorization, 'Bearer e2e-only-token');
    const result = executeRedisCommand(JSON.parse(options.body), redis, active, rateLimits);
    return new Response(JSON.stringify({ result }), { status: 200 });
  };

  const browser = await createBrowserEcdhKeyPair();
  const webPublicKey = await exportRawPublicKey(browser.publicKey);
  const create = await call({ method: 'POST', body: { action: 'create', version: 1, webPublicKey } });
  assert.equal(create.response.statusCode, 201);

  const payload = parseTransferQr(JSON.stringify({
    type: 'mizani-transfer',
    v: 1,
    origin: TRANSFER_ORIGIN,
    id: create.body.id,
    webPublicKey,
    expiresAt: create.body.expiresAt,
  }));
  assert.equal(payload.expiresAt > Date.now(), true);

  const csv = new TextEncoder().encode(
    'date,type,amount,currency,fee,category\n' +
    '2026-12-07,EXPENSE,12500,UGX,100,"Food, home"\n',
  );
  const phone = await createBrowserEcdhKeyPair();
  const phonePublicKey = await exportRawPublicKey(phone.publicKey);
  const phoneAesKey = await deriveTransferAesKey(phone.privateKey, webPublicKey, payload.id, 'encrypt');
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const sealed = new Uint8Array(await crypto.subtle.encrypt({
    name: 'AES-GCM',
    iv: nonce,
    additionalData: transferChunkAad(payload.id, payload.expiresAt, 0, 1, csv.byteLength),
    tagLength: 128,
  }, phoneAesKey, csv));
  const packed = new Uint8Array(nonce.byteLength + sealed.byteLength);
  packed.set(nonce);
  packed.set(sealed, nonce.byteLength);

  const upload = await call({ method: 'POST', body: {
    action: 'write',
    id: payload.id,
    index: 0,
    totalBytes: csv.byteLength,
    chunkCount: 1,
    phonePublicKey,
    ciphertext: encodeBase64Url(packed),
  } });
  assert.equal(upload.response.statusCode, 201);

  const status = await call({ method: 'GET', authorization: `Bearer ${payload.id}` });
  assert.equal(status.body.webPublicKey, webPublicKey);
  assert.deepEqual(status.body.receivedChunks, [0]);
  const chunk = await call({ method: 'GET', authorization: `Bearer ${payload.id}`, query: { chunk: '0' } });
  assert.equal(chunk.response.statusCode, 200);

  const browserAesKey = await deriveTransferAesKey(browser.privateKey, chunk.body.phonePublicKey, payload.id);
  const clear = await decryptTransferChunks(
    browserAesKey,
    payload.id,
    payload.expiresAt,
    csv.byteLength,
    1,
    [chunk.body.ciphertext],
  );
  assert.deepEqual(clear, csv);
  assert.equal(new TextDecoder().decode(clear).includes('Food, home'), true);
  assert.equal([...redis.values()].some((value) => typeof value === 'string' && value.includes('Food, home')), false);

  const consumed = await call({ method: 'POST', body: { action: 'consume', id: payload.id } });
  assert.equal(consumed.response.statusCode, 200);
  assert.equal((await call({ method: 'GET', authorization: `Bearer ${payload.id}` })).response.statusCode, 404);
  clear.fill(0);
  csv.fill(0);
  packed.fill(0);
  sealed.fill(0);
});

async function call({ method, body, authorization, query = {} }) {
  const response = {
    statusCode: 0,
    headers: new Headers(),
    body: '',
    setHeader(name, value) { this.headers.set(name, value); },
    end(value = '') { this.body = value; },
  };
  const headers = {
    host: 'mizani.test',
    'x-forwarded-proto': 'https',
    'x-forwarded-for': '192.0.2.7',
    origin: 'https://mizani.test',
    'content-type': 'application/json',
  };
  if (authorization) headers.authorization = authorization;
  await handler({ method, url: '/api/transfers', headers, body, query }, response);
  return { response, body: response.body ? JSON.parse(response.body) : null };
}

function executeRedisCommand(command, redis, active, rateLimits) {
  if (command[0] !== 'EVAL') throw new Error('Unexpected Redis command.');
  const [, script, keyCountText, ...rest] = command;
  const keyCount = Number(keyCountText);
  const keys = rest.slice(0, keyCount);
  const args = rest.slice(keyCount);

  if (script.includes("redis.call('INCR'")) {
    const [clientKey, globalKey] = keys;
    const [ttl, clientMax, globalMax] = args.map(Number);
    const client = (rateLimits.get(clientKey) ?? 0) + 1;
    const global = (rateLimits.get(globalKey) ?? 0) + 1;
    rateLimits.set(clientKey, client);
    rateLimits.set(globalKey, global);
    void ttl;
    return client <= clientMax && global <= globalMax ? 1 : 0;
  }
  if (script.includes("redis.call('ZREMRANGEBYSCORE'")) {
    const [id, metadata] = args;
    if (active.size >= Number(args[5])) return -2;
    redis.set(keys[1], metadata);
    active.set(id, true);
    return 1;
  }
  if (script.includes('local totalBytes = tonumber(ARGV[2])')) {
    const metadataText = redis.get(keys[0]);
    if (!metadataText) return -1;
    const metadata = JSON.parse(metadataText);
    const [indexText, totalBytesText, countText, phoneKey, ciphertext] = args;
    const index = Number(indexText);
    const totalBytes = Number(totalBytesText);
    const chunkCount = Number(countText);
    const previousChunk = redis.get(keys[3]);
    if (previousChunk) return previousChunk === ciphertext ? 1 : -4;
    if (chunkCount !== Math.ceil(totalBytes / (200 * 1024))) return -2;
    if (metadata.totalBytes === null) {
      metadata.totalBytes = totalBytes;
      metadata.chunkCount = chunkCount;
      redis.set(keys[0], JSON.stringify(metadata));
    } else if (metadata.totalBytes !== totalBytes || metadata.chunkCount !== chunkCount) return -2;
    if (redis.has(keys[1]) && redis.get(keys[1]) !== phoneKey) return -3;
    redis.set(keys[1], phoneKey);
    redis.set(keys[3], ciphertext);
    const received = redis.get(keys[4]) ?? [];
    redis.set(keys[4], [...received, indexText]);
    return 0;
  }
  if (script.includes("redis.call('SMEMBERS'")) {
    return [redis.get(keys[0]) ?? '', redis.get(keys[1]) ?? '', redis.get(keys[2]) ?? []];
  }
  if (script.includes("return {0, '', ''}")) {
    if (!redis.has(keys[0])) return [0, '', ''];
    return [1, redis.get(keys[1]) ?? '', redis.get(keys[2]) ?? ''];
  }
  if (script.includes('for index = 6, #KEYS do')) {
    if (!redis.has(keys[0])) return 0;
    keys.forEach((key) => redis.delete(key));
    active.delete(args[0]);
    return 1;
  }
  throw new Error('Unexpected Redis script.');
}
