import assert from 'node:assert/strict';
import test from 'node:test';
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

test('decrypts a P-256/HKDF/AES-GCM transfer with the documented chunk contract', async () => {
  const browser = await createBrowserEcdhKeyPair();
  const phone = await createBrowserEcdhKeyPair();
  const webPublicKey = await exportRawPublicKey(browser.publicKey);
  const phonePublicKey = await exportRawPublicKey(phone.publicKey);
  const transferId = encodeBase64Url(crypto.getRandomValues(new Uint8Array(32)));
  const expiresAt = Date.now() + TRANSFER_TTL_MS;
  const plaintext = new TextEncoder().encode('date,type,amount,currency,fee,category\n2026-12-01,EXPENSE,12.50,UGX,0.00,Food\n');
  const webKey = await deriveTransferAesKey(browser.privateKey, phonePublicKey, transferId);
  const phoneKey = await deriveTransferAesKey(phone.privateKey, webPublicKey, transferId, 'encrypt');
  const chunkCount = 1;
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = new Uint8Array(await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: nonce,
      additionalData: transferChunkAad(transferId, expiresAt, 0, chunkCount, plaintext.byteLength),
      tagLength: 128,
    },
    phoneKey,
    plaintext,
  ));
  const packed = new Uint8Array(nonce.byteLength + encrypted.byteLength);
  packed.set(nonce);
  packed.set(encrypted, nonce.byteLength);

  const recovered = await decryptTransferChunks(
    webKey,
    transferId,
    expiresAt,
    plaintext.byteLength,
    chunkCount,
    [encodeBase64Url(packed)],
  );
  assert.deepEqual(recovered, plaintext);
  assert.equal(webPublicKey.length, 87);
  assert.equal(phonePublicKey.length, 87);
});

test('rejects changed authenticated metadata, truncated chunks, and missing chunks', async () => {
  const browser = await createBrowserEcdhKeyPair();
  const phone = await createBrowserEcdhKeyPair();
  const transferId = encodeBase64Url(crypto.getRandomValues(new Uint8Array(32)));
  const expiresAt = Date.now() + TRANSFER_TTL_MS;
  const plain = new TextEncoder().encode('x');
  const key = await deriveTransferAesKey(browser.privateKey, await exportRawPublicKey(phone.publicKey), transferId);
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = new Uint8Array(await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: nonce, additionalData: transferChunkAad(transferId, expiresAt, 0, 1, 1), tagLength: 128 },
    await deriveTransferAesKey(phone.privateKey, await exportRawPublicKey(browser.publicKey), transferId, 'encrypt'),
    plain,
  ));
  const packed = new Uint8Array(nonce.byteLength + encrypted.byteLength);
  packed.set(nonce);
  packed.set(encrypted, nonce.byteLength);
  const ciphertext = encodeBase64Url(packed);

  await assert.rejects(
    decryptTransferChunks(key, transferId, expiresAt + 1, 1, 1, [ciphertext]),
  );
  await assert.rejects(decryptTransferChunks(key, transferId, expiresAt, 2, 1, [ciphertext]));
  await assert.rejects(decryptTransferChunks(key, transferId, expiresAt, 1, 1, []));
});

test('accepts only the exact, unexpired Mizani QR schema and origin', async () => {
  const keyPair = await createBrowserEcdhKeyPair();
  const payload = {
    type: 'mizani-transfer',
    v: 1,
    origin: TRANSFER_ORIGIN,
    id: encodeBase64Url(crypto.getRandomValues(new Uint8Array(32))),
    webPublicKey: await exportRawPublicKey(keyPair.publicKey),
    expiresAt: 2_000_000,
  };
  assert.deepEqual(parseTransferQr(JSON.stringify(payload), 1_500_000), payload);
  assert.throws(() => parseTransferQr(JSON.stringify({ ...payload, origin: 'https://attacker.example' }), 1_500_000));
  assert.throws(() => parseTransferQr(JSON.stringify(payload), 2_000_000));
  assert.throws(() => parseTransferQr(JSON.stringify({ ...payload, extra: 'unexpected' }), 1_500_000));
});
