const TRANSFER_TTL_SECONDS = 10 * 60;
const MAX_TRANSFER_BYTES = 10 * 1024 * 1024;
const MAX_CHUNKS = 64;
const MAX_PLAINTEXT_CHUNK_BYTES = 200 * 1024;
const MAX_CIPHERTEXT_CHARACTERS = 300 * 1024;
const MAX_ACTIVE_TRANSFERS = 20;
const REDIS_TIMEOUT_MS = 5_000;
const KEY_PREFIX = 'mizani:{transfers}';

declare const process: { env: Record<string, string | undefined> };

export interface TransferMetadata {
  readonly version: 1;
  readonly webPublicKey: string;
  readonly totalBytes: number | null;
  readonly chunkCount: number | null;
  readonly createdAt: number;
  readonly expiresAt: number;
}

export interface ApiRequest {
  readonly method?: string;
  readonly url?: string;
  readonly headers: Readonly<Record<string, string | readonly string[] | undefined>>;
  readonly body?: unknown;
  readonly query?: Readonly<Record<string, string | readonly string[] | undefined>>;
}

export interface ApiResponse {
  statusCode: number;
  setHeader(name: string, value: string): void;
  end(body?: string): void;
}

export type ApiHandler = (request: ApiRequest, response: ApiResponse) => Promise<void>;

export class RelayError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string) {
    super(code);
    this.name = 'RelayError';
    this.status = status;
    this.code = code;
  }
}

export function sendJson(response: ApiResponse, status: number, value: unknown): void {
  response.statusCode = status;
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.setHeader('Cache-Control', 'no-store, max-age=0');
  response.setHeader('Pragma', 'no-cache');
  response.setHeader('Expires', '0');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'no-referrer');
  response.setHeader('X-Frame-Options', 'DENY');
  response.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  response.end(JSON.stringify(value));
}

export function sendError(response: ApiResponse, status: number, code: string): void {
  sendJson(response, status, { error: code });
}

export function requestHeader(request: ApiRequest, name: string): string | undefined {
  const value = request.headers[name.toLowerCase()] ?? request.headers[name];
  if (typeof value === 'string') return value;
  return value?.[0];
}

/** Browsers may call the relay only from an explicitly trusted HTTPS site origin. */
export function hasSameOrigin(request: ApiRequest): boolean {
  const origin = requestHeader(request, 'origin');
  if (origin === undefined) return true; // Android's native client does not send Origin.

  try {
    const parsed = new URL(origin);
    if (parsed.origin !== origin || parsed.protocol !== 'https:' || parsed.username || parsed.password) {
      return false;
    }
    return trustedBrowserOrigins().has(parsed.origin);
  } catch {
    return false;
  }
}

function trustedBrowserOrigins(): Set<string> {
  const origins = new Set(['https://mizani-six.vercel.app']);
  for (const entry of process.env.TRANSFER_ALLOWED_ORIGINS?.split(',') ?? []) {
    const value = entry.trim();
    if (!value) continue;
    try {
      const parsed = new URL(value);
      if (parsed.origin === value && parsed.protocol === 'https:' && !parsed.username && !parsed.password) {
        origins.add(parsed.origin);
      }
    } catch {
      // Ignore invalid configuration and fail closed for the corresponding origin.
    }
  }
  return origins;
}

export function readJsonBody(request: ApiRequest): Record<string, unknown> {
  const contentType = requestHeader(request, 'content-type')?.split(';')[0]?.trim().toLowerCase();
  if (contentType !== 'application/json') throw new RelayError(415, 'json_required');

  let value: unknown = request.body;
  if (typeof value === 'string') {
    if (new TextEncoder().encode(value).byteLength > 512 * 1024) throw new RelayError(413, 'request_too_large');
    try {
      value = JSON.parse(value) as unknown;
    } catch {
      throw new RelayError(400, 'invalid_json');
    }
  }
  if (value instanceof Uint8Array) {
    if (value.byteLength > 512 * 1024) throw new RelayError(413, 'request_too_large');
    try {
      value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(value)) as unknown;
    } catch {
      throw new RelayError(400, 'invalid_json');
    }
  }
  if (!isPlainObject(value)) throw new RelayError(400, 'invalid_body');
  if (new TextEncoder().encode(JSON.stringify(value)).byteLength > 512 * 1024) {
    throw new RelayError(413, 'request_too_large');
  }
  return value;
}

export function expectExactKeys(value: Record<string, unknown>, keys: readonly string[]): void {
  const allowed = new Set(keys);
  if (Object.keys(value).some((key) => !allowed.has(key)) || keys.some((key) => !(key in value))) {
    throw new RelayError(400, 'invalid_body');
  }
}

export function parseCreateBody(value: Record<string, unknown>): { version: 1; webPublicKey: string } {
  expectExactKeys(value, ['action', 'version', 'webPublicKey']);
  const webPublicKey = value.webPublicKey;
  const decodedKey = typeof webPublicKey === 'string' ? decodeBase64Url(webPublicKey) : null;
  if (value.action !== 'create' || value.version !== 1) throw new RelayError(400, 'invalid_transfer_version');
  if (!decodedKey || decodedKey.byteLength !== 65 || decodedKey[0] !== 4) {
    throw new RelayError(400, 'invalid_public_key');
  }
  return { version: 1, webPublicKey: webPublicKey as string };
}

export function parseChunkBody(value: Record<string, unknown>): {
  index: number;
  totalBytes: number;
  chunkCount: number;
  phonePublicKey: string;
  ciphertext: string;
  cipherBytes: number;
} {
  expectExactKeys(value, ['action', 'index', 'totalBytes', 'chunkCount', 'phonePublicKey', 'ciphertext']);
  const { action, index, totalBytes, chunkCount, phonePublicKey, ciphertext } = value;
  if (action !== 'write' || !Number.isSafeInteger(totalBytes) ||
      (totalBytes as number) < 1 || (totalBytes as number) > MAX_TRANSFER_BYTES ||
      !Number.isSafeInteger(chunkCount) || (chunkCount as number) < 1 || (chunkCount as number) > MAX_CHUNKS ||
      (chunkCount as number) !== Math.ceil((totalBytes as number) / MAX_PLAINTEXT_CHUNK_BYTES)) {
    throw new RelayError(400, 'invalid_transfer_limits');
  }
  const parsedIndex = parseChunkIndex(index);
  if (parsedIndex >= (chunkCount as number)) throw new RelayError(404, 'chunk_not_found');
  if (typeof phonePublicKey !== 'string') throw new RelayError(400, 'invalid_public_key');
  const decodedPhoneKey = decodeBase64Url(phonePublicKey);
  if (!decodedPhoneKey || decodedPhoneKey.byteLength !== 65 || decodedPhoneKey[0] !== 4) {
    throw new RelayError(400, 'invalid_public_key');
  }
  if (typeof ciphertext !== 'string' || ciphertext.length < 1 ||
      ciphertext.length > MAX_CIPHERTEXT_CHARACTERS || !/^[A-Za-z0-9_-]+$/.test(ciphertext)) {
    throw new RelayError(400, 'invalid_ciphertext');
  }

  const decoded = decodeBase64Url(ciphertext);
  if (decoded === null || decoded.byteLength < 12 + 16) throw new RelayError(400, 'invalid_ciphertext');
  if (decoded.byteLength > MAX_PLAINTEXT_CHUNK_BYTES + 12 + 16) throw new RelayError(413, 'chunk_too_large');
  return {
    index: parsedIndex,
    totalBytes: totalBytes as number,
    chunkCount: chunkCount as number,
    phonePublicKey,
    ciphertext,
    cipherBytes: decoded.byteLength,
  };
}

export function parseTransferId(value: string | readonly string[] | undefined): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(value)) {
    throw new RelayError(404, 'transfer_not_found');
  }
  return value;
}

export function parseChunkIndex(value: unknown): number {
  const text = typeof value === 'number' && Number.isSafeInteger(value) ? String(value) : value;
  if (typeof text !== 'string' || !/^(0|[1-9][0-9]*)$/.test(text)) throw new RelayError(404, 'chunk_not_found');
  const index = Number(text);
  if (!Number.isSafeInteger(index) || index < 0 || index >= MAX_CHUNKS) throw new RelayError(404, 'chunk_not_found');
  return index;
}

export async function createTransfer(webPublicKey: string): Promise<{ id: string; metadata: TransferMetadata }> {
  const now = Date.now();
  const metadata: TransferMetadata = {
    version: 1,
    webPublicKey,
    totalBytes: null,
    chunkCount: null,
    createdAt: now,
    expiresAt: now + TRANSFER_TTL_SECONDS * 1000,
  };

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const id = randomId();
    const result = await redisCommand(['EVAL', CREATE_TRANSFER_SCRIPT, '2',
      `${KEY_PREFIX}:active`, transferKey(id, 'meta'),
      id, JSON.stringify(metadata), String(TRANSFER_TTL_SECONDS), String(now), String(metadata.expiresAt),
      String(MAX_ACTIVE_TRANSFERS),
    ]);
    if (result === 1) return { id, metadata };
    if (result === -2) throw new RelayError(429, 'too_many_active_transfers');
  }
  throw new RelayError(503, 'relay_unavailable');
}

export async function takeCreateRateLimit(request: ApiRequest): Promise<boolean> {
  const address = requestHeader(request, 'x-forwarded-for') ?? requestHeader(request, 'x-real-ip');
  if (typeof address !== 'string' || address.trim().length < 2 || address.length > 64 || address.includes(',')) {
    throw new RelayError(503, 'relay_unavailable');
  }
  const config = getRedisConfig();
  const hmacKey = await globalThis.crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(config.token),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const digest = await globalThis.crypto.subtle.sign('HMAC', hmacKey, new TextEncoder().encode(address.trim()));
  const clientKey = `${KEY_PREFIX}:create-rate-limit:${encodeBase64Url(new Uint8Array(digest))}`;
  const result = await redisCommand(['EVAL', [
    "local client = redis.call('INCR', KEYS[1]); if client == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end",
    "local global = redis.call('INCR', KEYS[2]); if global == 1 then redis.call('EXPIRE', KEYS[2], ARGV[1]) end",
    'if client > tonumber(ARGV[2]) or global > tonumber(ARGV[3]) then return 0 end',
    'return 1',
  ].join('\n'), '2', clientKey, `${KEY_PREFIX}:create-rate-limit:global`, '60', '10', '120']);
  return result === 1;
}

export async function getTransferStatus(id: string): Promise<{
  metadata: TransferMetadata;
  phonePublicKey: string | null;
  receivedChunks: number[];
} | null> {
  const response = await redisCommand(['EVAL',
    "return {redis.call('GET', KEYS[1]) or '', redis.call('GET', KEYS[2]) or '', redis.call('SMEMBERS', KEYS[3])}",
    '3', transferKey(id, 'meta'), transferKey(id, 'phone-key'), transferKey(id, 'chunk-indexes'),
  ]);
  if (!Array.isArray(response) || response.length !== 3 || typeof response[0] !== 'string') {
    throw new RelayError(503, 'relay_unavailable');
  }
  if (response[0] === '') return null;
  const metadata = decodeMetadata(response[0]);
  const phonePublicKey = typeof response[1] === 'string' && response[1] !== '' ? response[1] : null;
  if (!Array.isArray(response[2])) throw new RelayError(503, 'relay_unavailable');
  const receivedChunks = response[2].flatMap((item): number[] => {
    if (typeof item !== 'string' || !/^(0|[1-9][0-9]*)$/.test(item)) {
      throw new RelayError(503, 'relay_unavailable');
    }
    const parsed = Number(item);
    if (!Number.isSafeInteger(parsed) || parsed < 0 || metadata.chunkCount === null || parsed >= metadata.chunkCount) {
      throw new RelayError(503, 'relay_unavailable');
    }
    return [parsed];
  }).sort((a, b) => a - b);
  return { metadata, phonePublicKey, receivedChunks };
}

/** Returns true when new data was stored and false for an identical idempotent retry. */
export async function putTransferChunk(
  id: string,
  index: number,
  totalBytes: number,
  chunkCount: number,
  phonePublicKey: string,
  ciphertext: string,
  cipherBytes: number,
): Promise<boolean> {
  const result = await redisCommand(['EVAL', PUT_CHUNK_SCRIPT, '5',
    transferKey(id, 'meta'), transferKey(id, 'phone-key'), transferKey(id, 'cipher-bytes'),
    transferKey(id, `chunk:${index}`), transferKey(id, 'chunk-indexes'),
    String(index), String(totalBytes), String(chunkCount), phonePublicKey, ciphertext,
    String(cipherBytes),
  ]);
  if (result === 0) return true;
  if (result === 1) return false;
  if (result === -1) throw new RelayError(404, 'transfer_not_found');
  if (result === -2) throw new RelayError(404, 'chunk_not_found');
  if (result === -3) throw new RelayError(409, 'public_key_conflict');
  if (result === -4) throw new RelayError(409, 'chunk_conflict');
  if (result === -5) throw new RelayError(413, 'transfer_too_large');
  throw new RelayError(503, 'relay_unavailable');
}

export async function getTransferChunk(id: string, index: number): Promise<{ phonePublicKey: string; ciphertext: string } | null> {
  const result = await redisCommand(['EVAL',
    "if not redis.call('EXISTS', KEYS[1]) then return {0, '', ''} end; return {1, redis.call('GET', KEYS[2]) or '', redis.call('GET', KEYS[3]) or ''}",
    '3', transferKey(id, 'meta'), transferKey(id, 'phone-key'), transferKey(id, `chunk:${index}`),
  ]);
  if (!Array.isArray(result) || result.length !== 3) throw new RelayError(503, 'relay_unavailable');
  if (result[0] === 0) throw new RelayError(404, 'transfer_not_found');
  if (typeof result[1] !== 'string' || result[1] === '' || typeof result[2] !== 'string' || result[2] === '') return null;
  return { phonePublicKey: result[1], ciphertext: result[2] };
}

export async function consumeTransfer(id: string): Promise<boolean> {
  const keys = [
    transferKey(id, 'meta'), transferKey(id, 'phone-key'), transferKey(id, 'chunk-indexes'),
    transferKey(id, 'cipher-bytes'), `${KEY_PREFIX}:active`,
  ];
  for (let index = 0; index < MAX_CHUNKS; index += 1) keys.push(transferKey(id, `chunk:${index}`));
  const result = await redisCommand(['EVAL', CONSUME_SCRIPT, String(keys.length), ...keys, id]);
  return result === 1;
}

export async function apiHandler(operation: () => Promise<void>, response: ApiResponse): Promise<void> {
  try {
    await operation();
  } catch (error) {
    if (error instanceof RelayError) {
      sendError(response, error.status, error.code);
      return;
    }
    sendError(response, 503, 'relay_unavailable');
  }
}

export function requireSameOriginOrReject(request: ApiRequest, response: ApiResponse): boolean {
  if (hasSameOrigin(request)) return true;
  sendError(response, 403, 'origin_not_allowed');
  return false;
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}

const PUT_CHUNK_SCRIPT = [
  "local raw = redis.call('GET', KEYS[1])",
  'if not raw then return -1 end',
  'local ttl = redis.call(\'TTL\', KEYS[1])',
  'if ttl < 1 then return -1 end',
  'local meta = cjson.decode(raw)',
  'local index = tonumber(ARGV[1])',
  'local totalBytes = tonumber(ARGV[2])',
  'local chunkCount = tonumber(ARGV[3])',
  'if index < 0 or chunkCount < 1 or chunkCount > 64 or index >= chunkCount then return -2 end',
  'if totalBytes < 1 or totalBytes > 10485760 or chunkCount ~= math.ceil(totalBytes / 204800) then return -2 end',
  'local existingChunk = redis.call(\'GET\', KEYS[4])',
  'if existingChunk then if existingChunk == ARGV[5] then return 1 else return -4 end end',
  'local received = tonumber(redis.call(\'GET\', KEYS[3]) or \'0\')',
  'if received + tonumber(ARGV[6]) > totalBytes + chunkCount * 28 then return -5 end',
  'if meta.totalBytes == cjson.null then',
  '  meta.totalBytes = totalBytes; meta.chunkCount = chunkCount',
  '  redis.call(\'SET\', KEYS[1], cjson.encode(meta), \'KEEPTTL\')',
  'else if tonumber(meta.totalBytes) ~= totalBytes or tonumber(meta.chunkCount) ~= chunkCount then return -2 end end',
  'local existingKey = redis.call(\'GET\', KEYS[2])',
  'if existingKey and existingKey ~= ARGV[4] then return -3 end',
  'redis.call(\'SET\', KEYS[2], ARGV[4], \'EX\', ttl)',
  'redis.call(\'SET\', KEYS[4], ARGV[5], \'EX\', ttl)',
  'redis.call(\'SET\', KEYS[3], received + tonumber(ARGV[6]), \'EX\', ttl)',
  'redis.call(\'SADD\', KEYS[5], ARGV[1])',
  'redis.call(\'EXPIRE\', KEYS[5], ttl)',
  'return 0',
].join('\n');

const CREATE_TRANSFER_SCRIPT = [
  'redis.call(\'ZREMRANGEBYSCORE\', KEYS[1], \'-inf\', ARGV[4])',
  'if redis.call(\'ZCARD\', KEYS[1]) >= tonumber(ARGV[6]) then return -2 end',
  'local created = redis.call(\'SET\', KEYS[2], ARGV[2], \'EX\', ARGV[3], \'NX\')',
  'if not created then return 0 end',
  'redis.call(\'ZADD\', KEYS[1], ARGV[5], ARGV[1])',
  'redis.call(\'EXPIRE\', KEYS[1], ARGV[3])',
  'return 1',
].join('\n');

const CONSUME_SCRIPT = [
  "if not redis.call('EXISTS', KEYS[1]) then return 0 end",
  'for index = 6, #KEYS do redis.call(\'DEL\', KEYS[index]) end',
  'redis.call(\'ZREM\', KEYS[5], ARGV[1])',
  "return redis.call('DEL', KEYS[1], KEYS[2], KEYS[3], KEYS[4])",
].join('\n');

function transferKey(id: string, suffix: string): string {
  return `${KEY_PREFIX}:{${id}}:${suffix}`;
}

function randomId(): string {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(32));
  return encodeBase64Url(bytes);
}

function encodeBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function decodeBase64Url(value: string): Uint8Array | null {
  try {
    const base64 = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4);
    const binary = atob(base64);
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    return encodeBase64Url(bytes) === value ? bytes : null;
  } catch {
    return null;
  }
}

function decodeMetadata(raw: string): TransferMetadata {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    throw new RelayError(503, 'relay_unavailable');
  }
  if (!isPlainObject(parsed) || parsed.version !== 1 || typeof parsed.webPublicKey !== 'string' ||
      !/^[A-Za-z0-9_-]{87}$/.test(parsed.webPublicKey) ||
      (parsed.totalBytes !== null && (!Number.isSafeInteger(parsed.totalBytes) || (parsed.totalBytes as number) < 1 || (parsed.totalBytes as number) > MAX_TRANSFER_BYTES)) ||
      (parsed.chunkCount !== null && (!Number.isSafeInteger(parsed.chunkCount) || (parsed.chunkCount as number) < 1 || (parsed.chunkCount as number) > MAX_CHUNKS)) ||
      !Number.isSafeInteger(parsed.createdAt) || !Number.isSafeInteger(parsed.expiresAt) ||
      (parsed.totalBytes === null) !== (parsed.chunkCount === null)) {
    throw new RelayError(503, 'relay_unavailable');
  }
  return parsed as unknown as TransferMetadata;
}

async function redisCommand(command: readonly string[]): Promise<unknown> {
  const config = getRedisConfig();
  let response: Response;
  try {
    response = await fetch(config.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(command),
      signal: AbortSignal.timeout(REDIS_TIMEOUT_MS),
      cache: 'no-store',
      redirect: 'error',
    });
  } catch {
    throw new RelayError(503, 'relay_unavailable');
  }

  let payload: unknown;
  try {
    payload = await response.json() as unknown;
  } catch {
    throw new RelayError(503, 'relay_unavailable');
  }
  if (!response.ok || !isPlainObject(payload) || 'error' in payload || !('result' in payload)) {
    throw new RelayError(503, 'relay_unavailable');
  }
  return payload['result'];
}

function getRedisConfig(): { url: string; token: string } {
  const url = process.env['UPSTASH_REDIS_REST_URL'];
  const token = process.env['UPSTASH_REDIS_REST_TOKEN'];
  if (!url || !token) throw new RelayError(503, 'relay_unavailable');
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || parsed.pathname !== '/' || parsed.username || parsed.password ||
        parsed.search || parsed.hash) {
      throw new Error('invalid configuration');
    }
  } catch {
    throw new RelayError(503, 'relay_unavailable');
  }
  return { url, token };
}
