import assert from 'node:assert/strict';
import test, { beforeEach } from 'node:test';
import handler from '../api/transfers.ts';

const redis = new Map();
const expires = new Map();
const webPublicKey = Buffer.from(Uint8Array.from([4, ...Array(64).fill(0)])).toString('base64url');
const phonePublicKey = Buffer.from(Uint8Array.from([4, ...Array(64).fill(1)])).toString('base64url');
let fetchCount = 0;

beforeEach(() => {
  redis.clear();
  expires.clear();
  fetchCount = 0;
  process.env.UPSTASH_REDIS_REST_URL = 'https://redis.test.invalid';
  process.env.UPSTASH_REDIS_REST_TOKEN = 'test-token';
  process.env.TRANSFER_ALLOWED_ORIGINS = 'https://mizani.test';
  globalThis.fetch = async (_url, options) => {
    fetchCount += 1;
    assert.equal(options.headers.Authorization, 'Bearer test-token');
    const command = JSON.parse(options.body);
    const result = runRedis(command);
    return new Response(JSON.stringify({ result }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
});

test('creates, uploads, reads, and consumes a one-time encrypted transfer', async () => {
  const created = await call({
    method: 'POST',
    body: { action: 'create', version: 1, webPublicKey },
  });
  assert.equal(created.response.statusCode, 201);
  assert.equal(created.body.id.length, 43);
  assert.equal(created.body.expiresAt > Date.now(), true);
  assert.deepEqual([...redis.keys()].filter((key) => key.includes(created.body.id)).length, 1);

  const waiting = await call({ method: 'GET', authorization: `Bearer ${created.body.id}` });
  assert.equal(waiting.response.statusCode, 200);
  assert.equal(waiting.body.totalBytes, null);
  assert.equal(waiting.body.webPublicKey, webPublicKey);
  assert.equal(waiting.body.chunkCount, null);
  assert.deepEqual(waiting.body.receivedChunks, []);

  const ciphertext = Buffer.alloc(29, 1).toString('base64url');
  const firstWrite = await call({
    method: 'POST',
    body: { action: 'write', id: created.body.id, index: 0, totalBytes: 3, chunkCount: 1, phonePublicKey, ciphertext },
  });
  assert.equal(firstWrite.response.statusCode, 201);
  assert.deepEqual(firstWrite.body, { accepted: true });

  const retry = await call({
    method: 'POST',
    body: { action: 'write', id: created.body.id, index: 0, totalBytes: 3, chunkCount: 1, phonePublicKey, ciphertext },
  });
  assert.equal(retry.response.statusCode, 200);

  const conflict = await call({
    method: 'POST',
    body: { action: 'write', id: created.body.id, index: 0, totalBytes: 3, chunkCount: 1, phonePublicKey, ciphertext: Buffer.alloc(29, 2).toString('base64url') },
  });
  assert.equal(conflict.response.statusCode, 409);

  const status = await call({ method: 'GET', authorization: `Bearer ${created.body.id}` });
  assert.equal(status.response.statusCode, 200);
  assert.equal(status.body.totalBytes, 3);
  assert.equal(status.body.chunkCount, 1);
  assert.deepEqual(status.body.receivedChunks, [0]);
  assert.equal('ciphertext' in status.body, false);
  assert.equal(status.response.headers.get('cache-control'), 'no-store, max-age=0');

  const chunk = await call({ method: 'GET', authorization: `Bearer ${created.body.id}`, query: { chunk: '0' } });
  assert.equal(chunk.response.statusCode, 200);
  assert.deepEqual(chunk.body, { phonePublicKey, ciphertext });

  const consumed = await call({ method: 'POST', body: { action: 'consume', id: created.body.id } });
  assert.equal(consumed.response.statusCode, 200);
  assert.deepEqual(consumed.body, { consumed: true });
  assert.equal([...redis.keys()].some((key) => key.includes(created.body.id)), false);

  const afterConsume = await call({ method: 'GET', authorization: `Bearer ${created.body.id}` });
  assert.equal(afterConsume.response.statusCode, 404);
});

test('keeps IDs out of the URL and rejects cross-origin requests before touching Redis', async () => {
  const result = await call({ method: 'POST', body: { action: 'create', version: 1, webPublicKey }, origin: 'https://attacker.invalid' });
  assert.equal(result.response.statusCode, 403);
  assert.equal(fetchCount, 0);
});

test('does not trust forwarded host or protocol headers when checking browser origins', async () => {
  const result = await call({
    method: 'POST',
    body: { action: 'create', version: 1, webPublicKey },
    origin: 'https://attacker.invalid',
    forwardedHost: 'attacker.invalid',
    forwardedProtocol: 'https',
  });
  assert.equal(result.response.statusCode, 403);
  assert.equal(fetchCount, 0);
});

test('accepts only configured canonical HTTPS browser origins', async () => {
  const allowed = await call({ method: 'POST', body: { action: 'create', version: 1, webPublicKey } });
  assert.equal(allowed.response.statusCode, 201);

  for (const origin of ['http://mizani.test', 'https://mizani.test/path', 'null', 'https://other.test']) {
    const result = await call({ method: 'POST', body: { action: 'create', version: 1, webPublicKey }, origin });
    assert.equal(result.response.statusCode, 403, `expected ${origin} to be rejected`);
  }
  assert.equal(fetchCount, 2); // One rate-limit command and one session-create command.
});

test('keeps the native Android request path available without a browser Origin header', async () => {
  const result = await call({ method: 'POST', body: { action: 'create', version: 1, webPublicKey }, origin: null });
  assert.equal(result.response.statusCode, 201);
});

test('fails closed when the relay store is not configured', async () => {
  delete process.env.UPSTASH_REDIS_REST_URL;
  const result = await call({ method: 'POST', body: { action: 'create', version: 1, webPublicKey } });
  assert.equal(result.response.statusCode, 503);
  assert.deepEqual(result.body, { error: 'relay_unavailable' });
  assert.equal(fetchCount, 0);
});

test('rejects malformed chunk metadata, bad IDs, and unauthorized reads', async () => {
  const created = await call({ method: 'POST', body: { action: 'create', version: 1, webPublicKey } });
  const malformed = await call({
    method: 'POST',
    body: { action: 'write', id: created.body.id, index: 1, totalBytes: 3, chunkCount: 1, phonePublicKey, ciphertext: Buffer.alloc(29, 1).toString('base64url') },
  });
  assert.equal(malformed.response.statusCode, 404);
  const unauthorized = await call({ method: 'GET' });
  assert.equal(unauthorized.response.statusCode, 401);
  const invalidId = await call({ method: 'POST', body: { action: 'consume', id: '../bad' } });
  assert.equal(invalidId.response.statusCode, 404);
});

test('expires an abandoned transfer session', async () => {
  const created = await call({ method: 'POST', body: { action: 'create', version: 1, webPublicKey } });
  for (const key of redis.keys()) {
    if (key.includes(created.body.id)) expires.set(key, Date.now() - 1);
  }
  const expired = await call({ method: 'GET', authorization: `Bearer ${created.body.id}` });
  assert.equal(expired.response.statusCode, 404);
});

test('caps active relay sessions to bound temporary ciphertext storage', async () => {
  for (let index = 0; index < 20; index += 1) {
    const created = await call({ method: 'POST', body: { action: 'create', version: 1, webPublicKey }, ip: `192.0.2.${index + 1}` });
    assert.equal(created.response.statusCode, 201);
  }
  const capped = await call({ method: 'POST', body: { action: 'create', version: 1, webPublicKey }, ip: '192.0.2.21' });
  assert.equal(capped.response.statusCode, 429);
});

test('limits session creation by client IP without storing a plain IP address', async () => {
  for (let index = 0; index < 10; index += 1) {
    const result = await call({ method: 'POST', body: { action: 'create', version: 1, webPublicKey } });
    assert.equal(result.response.statusCode, 201);
  }
  const limited = await call({ method: 'POST', body: { action: 'create', version: 1, webPublicKey } });
  assert.equal(limited.response.statusCode, 429);
  assert.equal([...redis.keys()].some((key) => key.includes('192.0.2.1')), false);
});

async function call({ method, body, authorization, origin = 'https://mizani.test', query = {}, ip = '192.0.2.1', forwardedHost = 'mizani.test', forwardedProtocol = 'https' }) {
  const response = {
    statusCode: 0,
    headers: new Headers(),
    body: '',
    setHeader(name, value) { this.headers.set(name, value); },
    end(value = '') { this.body = value; },
  };
  const headers = {
    host: forwardedHost,
    'x-forwarded-host': forwardedHost,
    'x-forwarded-proto': forwardedProtocol,
    'x-forwarded-for': ip,
    'content-type': 'application/json',
  };
  if (origin !== null) headers.origin = origin;
  if (authorization) headers.authorization = authorization;
  const request = { method, url: '/api/transfers', headers, query };
  if (body !== undefined) request.body = body;
  await handler(request, response);
  return { response, body: response.body ? JSON.parse(response.body) : null };
}

function runRedis(command) {
  if (command[0] === 'SET') {
    const [, key, value, , ttl, condition] = command;
    expireIfNeeded(key);
    if (condition === 'NX' && redis.has(key)) return null;
    redis.set(key, value);
    expires.set(key, Date.now() + Number(ttl) * 1_000);
    return 'OK';
  }
  if (command[0] !== 'EVAL') throw new Error('Unexpected Redis command.');
  const [, script, keyCountText, ...rest] = command;
  const keyCount = Number(keyCountText);
  const keys = rest.slice(0, keyCount);
  const args = rest.slice(keyCount);
  if (script.includes("redis.call('INCR'")) {
    const clientCount = Number(redis.get(keys[0]) ?? 0) + 1;
    const globalCount = Number(redis.get(keys[1]) ?? 0) + 1;
    redis.set(keys[0], clientCount);
    redis.set(keys[1], globalCount);
    return clientCount > Number(args[1]) || globalCount > Number(args[2]) ? 0 : 1;
  }
  if (script.includes("redis.call('ZREMRANGEBYSCORE'")) {
    const activeKey = keys[0];
    const [id, metadata, ttlText, nowText, expiryText, maxText] = args;
    const now = Number(nowText);
    const active = redis.get(activeKey) ?? new Map();
    for (const [activeId, activeExpiry] of active.entries()) {
      if (Number(activeExpiry) <= now) active.delete(activeId);
    }
    if (active.size >= Number(maxText)) return -2;
    if (redis.has(keys[1])) return 0;
    redis.set(keys[1], metadata);
    expires.set(keys[1], Date.now() + Number(ttlText) * 1_000);
    active.set(id, Number(expiryText));
    redis.set(activeKey, active);
    expires.set(activeKey, Date.now() + Number(ttlText) * 1_000);
    return 1;
  }
  if (script.includes("redis.call('SMEMBERS'")) {
    keys.forEach(expireIfNeeded);
    const indexes = [...(redis.get(keys[2]) ?? [])].sort((a, b) => Number(a) - Number(b));
    return [redis.get(keys[0]) ?? '', redis.get(keys[1]) ?? '', indexes];
  }
  if (script.includes('local totalBytes = tonumber(ARGV[2])')) {
    keys.forEach(expireIfNeeded);
    const raw = redis.get(keys[0]);
    if (!raw) return -1;
    const meta = JSON.parse(raw);
    const [indexText, totalBytesText, chunkCountText, publicKey, ciphertext, cipherBytesText] = args;
    const index = Number(indexText);
    const totalBytes = Number(totalBytesText);
    const chunkCount = Number(chunkCountText);
    const cipherBytes = Number(cipherBytesText);
    if (index < 0 || chunkCount < 1 || chunkCount > 64 || index >= chunkCount || totalBytes < 1 || totalBytes > 10 * 1024 * 1024) return -2;
    if (chunkCount !== Math.ceil(totalBytes / (200 * 1024))) return -2;
    if (redis.has(keys[3])) return redis.get(keys[3]) === ciphertext ? 1 : -4;
    const receivedBytes = Number(redis.get(keys[2]) ?? 0);
    if (receivedBytes + cipherBytes > totalBytes + chunkCount * 28) return -5;
    if (meta.totalBytes === null) {
      meta.totalBytes = totalBytes;
      meta.chunkCount = chunkCount;
      redis.set(keys[0], JSON.stringify(meta));
    } else if (meta.totalBytes !== totalBytes || meta.chunkCount !== chunkCount) return -2;
    if (redis.has(keys[1]) && redis.get(keys[1]) !== publicKey) return -3;
    redis.set(keys[1], publicKey);
    redis.set(keys[3], ciphertext);
    redis.set(keys[2], receivedBytes + cipherBytes);
    const indexes = redis.get(keys[4]) ?? new Set();
    indexes.add(indexText);
    redis.set(keys[4], indexes);
    return 0;
  }
  if (script.includes("return {0, '', ''}")) {
    keys.forEach(expireIfNeeded);
    if (!redis.has(keys[0])) return [0, '', ''];
    return [1, redis.get(keys[1]) ?? '', redis.get(keys[2]) ?? ''];
  }
  if (script.includes('for index = 6, #KEYS do')) {
    keys.forEach(expireIfNeeded);
    if (!redis.has(keys[0])) return 0;
    const active = redis.get(keys[4]);
    active?.delete(args[0]);
    keys.forEach((key) => {
      if (key !== keys[4]) redis.delete(key);
    });
    return 1;
  }
  throw new Error('Unexpected Redis script.');
}

function expireIfNeeded(key) {
  const expiry = expires.get(key);
  if (expiry !== undefined && expiry <= Date.now()) {
    redis.delete(key);
    expires.delete(key);
  }
}
