export const TRANSFER_ORIGIN = 'https://mizani-six.vercel.app';
export const TRANSFER_TTL_MS = 10 * 60 * 1_000;
export const TRANSFER_MAX_BYTES = 10 * 1024 * 1024;
export const TRANSFER_MAX_CHUNKS = 64;
export const TRANSFER_CHUNK_BYTES = 200 * 1024;
const AES_GCM_NONCE_BYTES = 12;
const AES_GCM_TAG_BYTES = 16;
const HKDF_INFO = new TextEncoder().encode('mizani-relay-v1');

export interface TransferQrPayload {
  readonly type: 'mizani-transfer';
  readonly v: 1;
  readonly origin: typeof TRANSFER_ORIGIN;
  readonly id: string;
  readonly webPublicKey: string;
  readonly expiresAt: number;
}

export interface TransferStatus {
  readonly version: 1;
  readonly webPublicKey: string;
  readonly totalBytes: number | null;
  readonly chunkCount: number | null;
  readonly createdAt: number;
  readonly expiresAt: number;
  readonly phonePublicKey: string | null;
  readonly receivedChunks: readonly number[];
}

export function createBrowserEcdhKeyPair(): Promise<CryptoKeyPair> {
  return crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveBits'],
  ) as Promise<CryptoKeyPair>;
}

export async function exportRawPublicKey(publicKey: CryptoKey): Promise<string> {
  return encodeBase64Url(new Uint8Array(await crypto.subtle.exportKey('raw', publicKey)));
}

export function parseTransferQr(raw: string, nowMs = Date.now()): TransferQrPayload {
  if (raw.length < 1 || raw.length > 512) throw new Error('This is not a valid Mizani transfer QR code.');
  let value: unknown;
  try {
    value = JSON.parse(raw) as unknown;
  } catch {
    throw new Error('This is not a valid Mizani transfer QR code.');
  }
  if (!isRecord(value) || Object.keys(value).sort().join(',') !== 'expiresAt,id,origin,type,v,webPublicKey' ||
      value['type'] !== 'mizani-transfer' || value['v'] !== 1 || value['origin'] !== TRANSFER_ORIGIN ||
      typeof value['id'] !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(value['id']) ||
      typeof value['webPublicKey'] !== 'string' || !/^[A-Za-z0-9_-]{87}$/.test(value['webPublicKey']) ||
      !Number.isSafeInteger(value['expiresAt']) || (value['expiresAt'] as number) <= nowMs ||
      (value['expiresAt'] as number) > nowMs + TRANSFER_TTL_MS + 60_000) {
    throw new Error('This QR code is invalid, expired, or not from the Mizani website.');
  }
  const idBytes = decodeBase64Url(value['id'] as string);
  const publicKeyBytes = decodeBase64Url(value['webPublicKey'] as string);
  if (idBytes.byteLength !== 32 || publicKeyBytes.byteLength !== 65 || publicKeyBytes[0] !== 4) {
    throw new Error('This QR code contains invalid transfer key data.');
  }
  return value as unknown as TransferQrPayload;
}

export async function deriveTransferAesKey(
  privateKey: CryptoKey,
  peerPublicKeyBase64Url: string,
  transferId: string,
  usage: KeyUsage = 'decrypt',
): Promise<CryptoKey> {
  const peerBytes = decodeBase64Url(peerPublicKeyBase64Url);
  if (peerBytes.byteLength !== 65 || peerBytes[0] !== 4) throw new Error('The transfer key is invalid.');
  const peerPublicKey = await crypto.subtle.importKey(
    'raw',
    peerBytes,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  );
  const sharedSecret = new Uint8Array(await crypto.subtle.deriveBits(
    { name: 'ECDH', public: peerPublicKey },
    privateKey,
    256,
  ));
  try {
    const hkdfKey = await crypto.subtle.importKey('raw', sharedSecret, 'HKDF', false, ['deriveKey']);
    return await crypto.subtle.deriveKey(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: decodeBase64Url(transferId),
        info: HKDF_INFO,
      },
      hkdfKey,
      { name: 'AES-GCM', length: 256 },
      false,
      [usage],
    );
  } finally {
    sharedSecret.fill(0);
  }
}

export function transferChunkAad(
  transferId: string,
  expiresAt: number,
  index: number,
  chunkCount: number,
  totalBytes: number,
): Uint8Array<ArrayBuffer> {
  if (![expiresAt, index, chunkCount, totalBytes].every(Number.isSafeInteger)) {
    throw new Error('Invalid transfer chunk metadata.');
  }
  return new TextEncoder().encode(
    `mizani-transfer-v1\n${transferId}\n${expiresAt}\n${index}\n${chunkCount}\n${totalBytes}`,
  );
}

export async function decryptTransferChunks(
  aesKey: CryptoKey,
  transferId: string,
  expiresAt: number,
  totalBytes: number,
  chunkCount: number,
  encryptedChunks: readonly string[],
): Promise<Uint8Array> {
  if (!Number.isSafeInteger(totalBytes) || totalBytes < 1 || totalBytes > TRANSFER_MAX_BYTES ||
      !Number.isSafeInteger(chunkCount) || chunkCount < 1 || chunkCount > TRANSFER_MAX_CHUNKS ||
      chunkCount !== Math.ceil(totalBytes / TRANSFER_CHUNK_BYTES) || encryptedChunks.length !== chunkCount) {
    throw new Error('The transfer is incomplete or exceeds the supported size.');
  }

  const parts: Uint8Array[] = [];
  let decryptedBytes = 0;
  for (let index = 0; index < chunkCount; index += 1) {
    const packed = decodeBase64Url(encryptedChunks[index]);
    const expectedPlainBytes = Math.min(TRANSFER_CHUNK_BYTES, totalBytes - index * TRANSFER_CHUNK_BYTES);
    if (packed.byteLength !== expectedPlainBytes + AES_GCM_NONCE_BYTES + AES_GCM_TAG_BYTES) {
      throw new Error('A transfer chunk has an invalid size.');
    }
    const nonce = packed.subarray(0, AES_GCM_NONCE_BYTES);
    const authenticatedCiphertext = packed.subarray(AES_GCM_NONCE_BYTES);
    const plaintext = new Uint8Array(await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: nonce,
        additionalData: transferChunkAad(transferId, expiresAt, index, chunkCount, totalBytes),
        tagLength: AES_GCM_TAG_BYTES * 8,
      },
      aesKey,
      authenticatedCiphertext,
    ));
    if (plaintext.byteLength !== expectedPlainBytes) {
      plaintext.fill(0);
      throw new Error('A transfer chunk failed authentication.');
    }
    parts.push(plaintext);
    decryptedBytes += plaintext.byteLength;
    packed.fill(0);
  }

  if (decryptedBytes !== totalBytes) {
    parts.forEach((part) => part.fill(0));
    throw new Error('The transfer size did not match its metadata.');
  }
  const output = new Uint8Array(totalBytes);
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.byteLength;
    part.fill(0);
  }
  return output;
}

export function decodeBase64Url(value: string): Uint8Array<ArrayBuffer> {
  if (value.length === 0 || !/^[A-Za-z0-9_-]+$/.test(value) || value.length % 4 === 1) {
    throw new Error('Invalid base64url data.');
  }
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4);
  let binary: string;
  try {
    binary = atob(base64);
  } catch {
    throw new Error('Invalid base64url data.');
  }
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  if (encodeBase64Url(bytes) !== value) throw new Error('Invalid base64url data.');
  return bytes;
}

export function encodeBase64Url(bytes: Uint8Array<ArrayBufferLike>): string {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + 0x8000, bytes.length)));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}
