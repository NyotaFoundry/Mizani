# Security and data recovery

Mizani stores personal financial records. Its protections are designed to reduce exposure on a lost device, prevent accidental data replacement, and make recovery possible through a user-managed encrypted backup. No mobile app can guarantee protection on a rooted, compromised, or actively monitored device.

## Protections in the app

- The Room database is encrypted with SQLCipher. A random database key is wrapped by an AES-GCM key in Android Keystore. If the wrapped key cannot be saved, database startup fails closed. If the key is missing while database files remain, Mizani refuses to create a new key that would orphan those records.
- Android cloud backup and device transfer are disabled for app data. A database file must not be restored without its matching Keystore key.
- The optional app PIN is stored as a salted PBKDF2-HMAC-SHA256 verifier and checked with a constant-time comparison. Failed-attempt backoff is persisted. The PIN is an access barrier; device encryption and Android Keystore protect the database at rest.
- Each CSV export, Excel export, and encrypted-backup creation requires a fresh confirmation with the app PIN, or device biometrics when the user has enabled them. PIN confirmation uses the same persisted failed-attempt backoff as app unlock. A user without a PIN must set one up first; this also enables app lock when Mizani is reopened.
- App windows use `FLAG_SECURE` to prevent ordinary screenshots and non-secure displays from capturing financial screens. Android notes that this protection is not complete on older versions of Android ([platform guidance](https://developer.android.com/security/fraud-prevention/activities)).
- Encrypted backups use AES-GCM and a passphrase-derived key. New backups use the versioned `MZNB2` envelope with PBKDF2-HMAC-SHA256 at 600,000 iterations; `MZNB1` files remain readable for compatibility. This iteration count follows current OWASP PBKDF2 guidance ([Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)). Backup input is size-bounded, decoded values are validated, and replacement happens in one Room transaction.
- CSV and Excel exports are intentionally unencrypted for analysis. After fresh identity confirmation, the app warns before export and uses Android's document picker; save those files only in a location you trust.
- Network requests use HTTPS. Exchange-rate requests send currency codes, not transaction records. Update checks fetch public release metadata. Daily, commitment and habit-based reminders contain no balances, amounts, names or transaction details and use private notification visibility. Habit signals are computed from the encrypted local snapshot and are not uploaded.
- Mobile-money import accepts only text a user chooses to paste or share. Parsing stays on device, the original message is discarded after review, and no SMS permission or background message listener is used. Commitment reminders show generic text without names or amounts on the lock screen.
- Wallet balances are concealed on Home and Wallets by default. Revealing them requires a fresh app PIN confirmation, or biometrics when the user enabled them. A user without a PIN must set up app lock to create one. The reveal lasts only while the app stays on that screen and in the foreground.

## iOS storage foundation status

The `iosApp/MizaniCore` Swift package contains an initial encrypted database foundation. It pins the
SQLCipher.swift 4.20.0 community package, creates a random 256-bit database key in Keychain with
`kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly`, and marks the item non-synchronizable. If the key
is missing while the database, WAL, SHM, or rollback-journal file exists, the key provider fails
closed instead of creating a replacement key. The database verifies SQLCipher on open, enables
memory security, and applies complete file protection and backup exclusion to the database and
sidecars on iOS.

The iOS app now uses the package for an early workspace, wallet, category, income-source, ledger,
savings-goal, and manual investment snapshot slice through a validated repository. Investment
records use the same SQLCipher database, and their shared validation and aggregation rules come from
KMP. Its Swift package tests have not been run in this Windows environment, and Keychain accessibility,
device locking, file protection, lifecycle behavior, and recovery still require macOS/Xcode simulator
and physical-device verification. Do not store real financial records in the iOS preview.

The iOS source now includes an optional six-digit app lock. It calls the shared KMP PIN validation,
PBKDF2 work factor, retry backoff, and 15-second background grace policy; the native verifier and
retry record use a non-synchronizable, passcode-protected, device-only Keychain item. Biometric
unlock uses a biometric-only LocalAuthentication prompt with explicit PIN fallback. The app checks
lock state before opening the encrypted database, covers the interface when it becomes inactive,
and clears the in-memory ledger and closes the connection after the background grace period. These
flows have not been compiled or tested on an Apple platform yet. The shield does not prevent a user
from taking an ordinary screenshot while the app is active.

## Recovery and data-loss precautions

1. Create an encrypted backup before uninstalling, resetting, or replacing a device. Keep the backup file and its passphrase in separate trusted places.
2. To check a backup, select it in **Data export & backup → Restore or move data** and enter its passphrase. Mizani shows a contents summary before changing the ledger.
3. Restore replaces the current local ledger. Confirm only after checking that the summary is for the intended backup. The restore validates the records before applying them in a database transaction.
4. Keep periodic backups if the records matter. Mizani has no cloud sync or server-side recovery. If the device and Keystore key are lost, the encrypted database cannot be recovered without a usable encrypted backup and its passphrase.
5. Protect CSV and Excel exports separately; they are not encrypted by Mizani.

An in-place app update preserves private app data only when Android can update the existing package
with the same application ID and signing identity. Uninstalling, clearing app storage, or installing
a differently signed build creates a fresh app-data area; Mizani cannot recover the old PIN or
preferences from it. Because automatic backup is disabled and the database key is Keystore-bound,
use an encrypted Mizani backup before moving to another device or reinstalling.

## Limits

Encryption at rest does not protect data while the device is unlocked and the app is running. Malware with device-level access, a compromised operating system, screen-reading accessibility software, or someone who knows the backup passphrase may expose data. `FLAG_SECURE` is a platform deterrent, not a guarantee. Backups are user-managed, so Mizani cannot restore a lost file or forgotten passphrase.

## Website report page

The separate Angular `website/` dashboard accepts the app's human-readable transaction CSV only.
Manual file selection parses it in the current browser tab and does not send its rows to a server.
The optional QR flow is a separate, explicit user action: Android makes a minimized CSV and encrypts
it to the browser's one-time P-256 public key using ECDH, HKDF-SHA-256 and AES-256-GCM. The Vercel
function and Upstash Redis relay public metadata and ciphertext for at most ten minutes; neither
receives the readable transaction rows. The browser keeps its private key in tab memory, validates
all ciphertext and CSV rows, then imports the report in memory. Successful completion or cancellation
requests deletion; interrupted sessions expire. Provider backups may persist longer than Redis TTL.
The page does not persist the ledger in browser storage or log imported values. Vercel and Upstash
may process request metadata such as IP address and user agent.

The QR contains a bearer transfer ID and must be treated as sensitive. Anyone who sees it may
interrupt the temporary session, although they cannot decrypt the transfer; scan only a QR shown in
the official website tab the user opened. Exact allowlisted HTTPS-origin and key-pinning checks, short expiry, payload
bounds, authenticated encryption, HTTPS, same-origin API checks, generic errors, and request
no-store headers reduce exposure. These controls do not protect against a compromised device,
browser, website account, or provider infrastructure. Configure Vercel WAF rate limits and verify
that request bodies and authorization headers are excluded from logs before production. The client
creation endpoint has per-client and global Redis rate limits; same-origin checks are not an abuse
control for non-browser callers.

The dashboard has a deterministic question helper and an optional, separately authorized AI note.
The note is limited to supported desktop Google Chrome with an already-ready on-device model.
Only five summary totals, currency, row count and up to six monthly spending totals enter the model.
The CSV, individual transactions, user-entered labels and typed questions are excluded. Cancel and
destroy the session when the report changes or the user clears it. `connect-src 'self'` is permitted
only for the relay API. Do not add a model download, provider credentials or remote fallback.
Before selecting a file, it links the website-specific Terms and Privacy Notice and asks the user to
acknowledge that the export is unencrypted and results are descriptive. The page reports accepted
and rejected rows and does not silently coerce invalid money values.

The website currently has an opt-in minimized Android-to-browser transfer, but no remote AI,
accounts, or ledger sync. Before enabling the relay in production, use a dedicated Upstash database,
configure Vercel secrets for the intended environment, verify logs omit request bodies and
authorization headers, configure Vercel WAF rate limiting, and review Upstash and Vercel retention
and backups. Test create, pairing, chunk upload, browser decrypt/import, cancellation and expiry in
an isolated Preview environment. Provider keys must not be shipped in public browser code.

Any future remote AI, account, or sync feature needs a new threat model and privacy review. Define
the exact fields sent, purpose, provider terms, retention, deletion, consent, abuse controls, secret
handling, and request-log redaction before implementation.

## Security maintenance

For changes to database encryption, backup format, PIN verification, exported Android components, or personal-data handling, review the threat model and recovery behavior alongside code changes. Run JVM unit tests and a debug build before release. Instrumentation tests in this repository reset the app database and settings; run them only with disposable test data, never against a device whose Mizani ledger must be preserved.

This repository does not contain a release signing key, so `assembleRelease` produces an unsigned APK unless protected build inputs are configured. Put these values in the user's Gradle home `gradle.properties` or a protected CI Gradle home file, not the project `gradle.properties`:

| Gradle property | Value |
| --- | --- |
| `MIZANI_RELEASE_STORE_FILE` | Path to the private release keystore |
| `MIZANI_RELEASE_STORE_PASSWORD` | Keystore password |
| `MIZANI_RELEASE_KEY_ALIAS` | Signing key alias |
| `MIZANI_RELEASE_KEY_PASSWORD` | Signing key password |

Set all four properties or none; partial configuration fails the build. Gradle recommends user-home properties for credentials because their contents are not serialized into configuration-cache entries ([Gradle configuration-cache security guidance](https://docs.gradle.org/current/userguide/configuration_cache.html)). Keep the keystore and passwords out of the repository and command line. Coordinate signing-key rotation with the app distribution channel and verify that existing installs can update before rotating.
