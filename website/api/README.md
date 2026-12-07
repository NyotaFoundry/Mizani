# Encrypted analysis transfer relay

`POST /api/transfers` implements the optional QR-paired export relay. The relay stores only the
app's end-to-end encrypted CSV chunks and a phone public key. It has no API that returns a plaintext
CSV, Excel workbook, encrypted backup, wallet, or schedule.

## Hosting configuration

The Vercel project must use `website/` as its Root Directory and configure these server-only
environment variables only in environments where relay transfers are intentionally enabled:

- `UPSTASH_REDIS_REST_URL`: the HTTPS REST URL for the project's Upstash Redis database.
- `UPSTASH_REDIS_REST_TOKEN`: a write-capable Upstash REST token, stored as a protected Vercel
  secret and never prefixed with `NEXT_PUBLIC_`, `VITE_`, or another client-visible prefix.
- `TRANSFER_ALLOWED_ORIGINS`: optional comma-separated canonical HTTPS origins for isolated Preview
  deployments. The production origin `https://mizani-six.vercel.app` is always allowed. Do not add
  wildcard hosts or untrusted preview domains; browser `Origin` checks use this allowlist and never
  infer trust from forwarded host or protocol headers. Android's native HTTPS client omits `Origin`.

Without both values, every relay operation fails with HTTP 503 and the local CSV export remains
available. Redis requests use a five-second timeout. The API uses a ten-minute absolute session TTL,
limits creation to 10 requests per client per minute and 120 requests globally per minute, permits
at most 20 concurrent sessions, and bounds each transfer to 10 MiB, 64 chunks, and 200 KiB of
plaintext per chunk (plus nonce and authentication tag). Client rate-limit keys contain an
HMAC-SHA-256 digest of the host-provided client address, never a plain IP address. Redis keys use a
Mizani-specific prefix. Consume deletes the session and all of its chunks atomically; otherwise
Redis expires the records.

Upstash keeps encrypted bytes for at most ten minutes after session creation. Verify the selected
Upstash plan's backup, persistence, and retention behavior before production: Redis expiry does not
remove a copy that a provider may have retained in a backup. Keep request-body and authorization
header logging disabled at the hosting and database layers.

## HTTP contract (version 1)

- The browser first generates an ephemeral P-256 ECDH key pair. `POST /api/transfers` with
  `{"action":"create","version":1,"webPublicKey":"…"}` validates and pins the 65-byte
  uncompressed browser public key in session metadata, then returns a random 256-bit `id` and expiry
  timestamp. Keep the ID and private key in page memory; never put the ID in a link, query string,
  local storage, or QR URL. The QR contains structured JSON, not a URL.
- `POST /api/transfers` with `{"action":"write","id":"…","index":0,"totalBytes":123,
  "chunkCount":1,"phonePublicKey":"…","ciphertext":"…"}` uploads one authenticated-
  encryption ciphertext chunk. The first write fixes the byte count, chunk count, and phone public
  key atomically. Later writes must use the same values. Identical retries are safe; conflicting
  retries fail.
- `GET /api/transfers` with `Authorization: Bearer <id>` returns the pinned web public key, status,
  and received chunk indexes. Android compares that key and expiry with the QR before encrypting or
  uploading transaction data.
  `GET /api/transfers?chunk=N` with the same header returns that ciphertext chunk. The ID is never
  in the URL. Chunks may be fetched again until consume so an interrupted browser read can retry.
- `POST /api/transfers` with `{"action":"consume","id":"…"}` atomically deletes the session
  and all chunk records after the browser decrypts and validates the complete CSV.

All endpoints are restricted to configured HTTPS origins for browser calls, omit CORS access headers, use `Cache-Control:
no-store`, and return generic errors. Native Android requests have no `Origin` header and use the
same HTTPS site endpoint. The session ID is a bearer capability; protect it in memory and consume
it immediately after successful local decryption. The v1 protocol uses ephemeral P-256 ECDH,
HKDF-SHA256 with the decoded transfer ID as salt and `mizani-relay-v1` as info, and AES-256-GCM
per 200 KiB plaintext chunk. Each encoded chunk is `nonce || ciphertext || tag`; authenticated
additional data binds the version, transfer ID, expiry, index, count, and total byte length. The
browser validates every decrypted chunk and the complete CSV before loading a report and consuming
the relay session. The API cannot decrypt or validate plaintext rows.

Keep the QR private and scan it only from the official website page the user opened. Same-origin
checks mitigate browser cross-site requests; they do not replace Vercel WAF controls or protect
against a compromised browser, device, or hosting account. The first phone write pins the phone
public key and upload metadata; a malicious party that obtains the transfer ID may cause a denial
of service even though it cannot decrypt data encrypted to the browser key.

## Local verification

Run the relay contract tests with Node 24:

```powershell
node --experimental-strip-types --test tests/transfer-relay.test.mjs
```

Tests replace the Upstash HTTP boundary with an in-memory fake. They do not validate provider
retention, Vercel routing/configuration, or production secrets. Do not point test clients at a
production Redis database.
