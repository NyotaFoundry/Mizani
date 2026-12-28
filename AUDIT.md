# Mizani review and verification

Initial source 1.14.1 (1014001). Windows, installed API 36.1 emulator in an isolated profile, airplane mode, 360 × 760 dp, 4 KB pages. The user's running profile was excluded. Production stays on hold.

## Android lint and performance follow-up

- `.\gradlew.bat --offline --console=plain --continue :shared:testAndroidHostTest :app:testDebugUnitTest :app:assembleDebug :app:assembleDebugAndroidTest :app:lintRelease --max-workers=4` passed with 60 shared and 193 Android tests. Release lint reported no issues, down from 23 warnings and eight hints. No lint baseline or disabled rule was added. The application retains its API 33 predictive Back opt-in and the launcher shortcut uses an API 25 resource.
- Release and direct now package x86-64 in addition to ARM64 and 32-bit ARM. Verify each native library and account for the extra architecture when comparing universal APK sizes. The AndroidX catalog matches the cached versions used by the build.
- Each immutable ledger snapshot computes balances once on a background dispatcher for analytics and screens. A new host test checks that editing and deleting a payment do not reuse previous balances. No change to the calculation, database, security or backup format.
- For a repeatable comparison, preserve the synthetic ledger and device profile. Record three `am start -W -S` first draws. Poll the UI hierarchy for Home and More each time and record that elapsed time separately. Reset `dumpsys gfxinfo com.mizani.money`, then tap More, Activity, Insights, Bills, Home, More and Home at 1.4-second intervals. Record janky frames, total frames and missed vsyncs. UI polling includes automation latency. The old optimized APK ran translated ARM code. An emulator comparison cannot predict a physical ARM device's speed.
- The [PR verification summary](https://github.com/NyotaFoundry/Mizani/pull/20) records the current device and optimized build checks. The figures below describe the earlier ARM-only artifact.

## Initial review through 626e725

**Hold Play submission.** See [owner checks](PLAY_CHECKLIST.md), [draft PR #20](https://github.com/NyotaFoundry/Mizani/pull/20), [design](DESIGN.md) and [launch material](docs/launch/README.md). Closed testing and production eligibility require separate evidence. Keep any decision letters outside this public repository.

| Check | Initial | Review build |
| --- | ---: | ---: |
| Shared and Android host tests | 60 + 189 | 60 + 192 passed, none skipped |
| Release lint errors / warnings / hints | 0 / 39 / 8 | 0 / 23 / 8 |
| Debug APK, bytes | 35,148,941 | 35,860,398 |
| Unsigned optimized APK, bytes | 7,216,831 | 7,234,627 |
| Unsigned bundle, bytes | 10,733,486 | 10,787,602 |
| Initial site JS and CSS, estimated transfer | 86.02 kB | 87.17 kB |

Repeated the Gradle command below with `:app:assembleDirect --max-workers=4`. Successful. No release credentials used. Three intermediate Compose lint errors were corrected with LocalResources. Remaining warnings cover ABI support, dependency versions, modifiers, plural candidates, a label, attributes and Kotlin extensions. Build tooling warned about Compose trace mappings in the Google licenses UI.

- Installed the debug and instrumentation APKs with `adb -s <disposable> install -r <apk>`. Ran `adb -s <disposable> shell am instrument -w -e class com.mizani.money.<Class> com.mizani.money.test/androidx.test.runner.AndroidJUnitRunner` separately for all 20 checked-in classes. All 59 tests passed. This included offline guest entry and Undo, typed and shared input, wallets, lock, reminders, migration, old encrypted backup restore, current backup and CSV round trip, navigation and compact layouts. Reran GuestJourneyTest, QuickExpenseTest and SettingsPersistenceTest after the final legal and lint changes. Eight passed.
- A temporary local fixture installed 1.14.0 from f7c0e3c and wrote fictional UGX 50,000 cash, a 4,200 payment and a 100 fee. Installing the new debug APK in place preserved the record, fee and 45,700 balance, with updated legal acceptance required. No migration or backup format change. Fixture and screenshot helpers were excluded from the PR.
- Signed a separate QA copy of the minified Play APK with the local debug key. Checked `apksigner verify`, `aapt2 dump permissions`, `aapt2 dump badging`, `zipalign -c -P 16 -v 4`, `llvm-readelf -lW` per AAB library and `jarsigner -verify` on the unsigned AAB. All six native libraries including SQLCipher had 0x4000 segment alignment. Archive alignment passed. This emulator uses 4 KB pages and ARM translation.
- Also installed the optimized build over a seeded QA copy. Renewed consent, opened Export and backup without a crash, and confirmed that About offered Google Play updates when sideloaded. The expense shortcut reopened on a blank amount with Old cash, UGX 45,700 and Transport. The release navigation sample reported 38 slow frames of 50 on the loaded emulator. Treat that as a device performance follow-up.
- Initial post-change cold starts on the resumed host took 3,458 / 2,797 / 2,066 ms. After reboot, three more starts on the test build took 1,909 / 2,253 / 2,017 ms. Reinstalling the baseline under similar load gave 3,027 / 1,908 / 2,071 ms. Different synthetic fixtures and host contention limit comparison. The old splash animated continuously (242/532 janky frames on rerun). The static splash drew just one frame per five-second sample, each marked slow. This does not establish an improvement in interaction smoothness. The app could still be on its splash well after first draw. Measure time to usable Home, actual missed deadlines and input responsiveness on low-end ARM hardware before release.
- From `website/`, ran `npm.cmd run notices:write`, `npm.cmd run test:notices`, `npm.cmd run test:csv` (3), `npm.cmd run test:transfer` (14), `npm.cmd run build` and `node tests/qr-browser.cjs`. All passed. QR remains a lazy CommonJS dependency with build warnings. The browser test caught a renderer import error and passed after the fix. A synthetic intercepted origin verified QR rendering, revocation, restart and expiry. No production transfer.
- Chrome repeated the six-page matrix, including standalone Android notices, keyboard navigation, local sample, offline CSV, malformed input and wrong-origin rejection. No runtime errors or horizontal overflow observed. Four Angular routes also passed a 360 px dark appearance check with 200 ms latency and 130 kB/s throughput. Play URLs were checked for the correct application ID. Anonymous HEAD checks of the Play listing and the Uganda variant both returned HTTP 404. The site routes visitors to enrollment instructions and a sample report before the enrolled-user link. Verify access in Console and with an invited account.
- [macOS CI](https://github.com/NyotaFoundry/Mizani/actions/runs/52340270856) passed shared iOS simulator tests, Swift package compilation and the SwiftUI simulator build at 6697438. No later Swift or shared changes in this review. Use [the Mac checklist](docs/IOS_APP_STORE_READINESS.md) for live behavior.

## Remaining coverage

No independent child agent was available. The local comparison page is `build/review/comparison.html`. QA images cover representative Android views and website routes. They exclude OS keyboard, iOS and some dialogs. Large type, TalkBack, VoiceOver, native biometric prompts, full rotation and interruption coverage, actual carrier variants, Play delivery, live QR scanning, provider retention, physical 16 KB execution and production keys remain open. Existing long screens and hard-coded copy need further work. No blanket all-screen or approval claim.

## Baseline priorities

| Rank | Finding | Evidence and next check |
| --- | --- | --- |
| 1 · Play | Both decisions, track history, account type, public listing and policy URL are unverified. | Check the exact policy or access decision and affected artifact in Console. The old checklist still identified 1.14.0. A badge is not proof of public availability. |
| 1 · Play | A Play binary can present a GitHub release check after installer lookup fails. | About treats a null installer as a sideload. Restored prompt state also bypasses the installer check. Gate updates by artifact, including restored UI. No APK install permission or in-app Patreon link found. |
| 2 · Crash and integrity | The previous release had an optimized scanner startup regression. The form silently strips pasted characters and can suggest archived categories. | Retain ML Kit keep rules, open Export on optimized build, reject malformed input and test stale selections. No baseline host test failed. |
| 3 · Privacy | The site FAQ and Android README omit voluntary website transfers from internet use. The website privacy page is separate from Android's notice. | Explain the minimized, encrypted relay and link both Android documents. Confirm metadata and SDK disclosures separately. |
| 4 · Daily use | A 360 dp expense form spends most of the viewport on transaction type and currency. A blocking celebration delays navigation by 650 ms. | Start on the amount, keep wallet and category visible, retain a way to reverse an accidental save. Respect motion preferences. |
| 5 · Cleanup | Release lint has 39 warnings and 8 hints, including 18 unused resources. | Verify resource references and attribution. Avoid unrelated dependency upgrades. SwiftUI still requires Mac verification. |

## Reproduction and baseline

- `.\gradlew.bat --offline --console=plain --continue :shared:testAndroidHostTest :app:testDebugUnitTest :app:assembleDebug :app:assembleDebugAndroidTest :app:lintRelease :app:assembleRelease :app:bundleRelease :app:printReleaseVersion` passed. 60 shared and 189 Android host tests passed. Lint had no errors. Debug APK 35,148,941 bytes, ARM release APK 7,216,831 bytes, unsigned AAB 10,733,486 bytes.
- Signed a separate minified APK with the local debug key. ARM64 via emulator translation. Three `am start -W -S` cold starts took 1,619 / 1,720 / 1,380 ms. Five seconds after each start, `dumpsys gfxinfo` reported 10/305, 15/290 and 9/299 janky frames. These are slow frames, not a count of dropped frames. One shared workstation under variable load, no hardware benchmark.
- Ran each instrumentation class separately. AppLock, BackupRestore, DatabaseMigration, DemoData, LargeDatasetPerformance, RepositoryIntegration and SettingsPersistence passed (26 tests). An additional local Compose tour rendered Home, Activity, entry, Insights, Bills, More, Settings, About and Export. Synthetic debug view captures are local only. The secure window flag stayed on. Other flows require further checks.
- From `website/`, `npm.cmd run test:transfer` passed 14 tests and `npm.cmd run build` produced 311.12 kB initial JS/CSS (86.02 kB estimated transfer). QR code dependency emitted a CommonJS warning. Local Chrome opened all four paths at 320, 390, 768, 1024 and 1440 px, one H1 per page and no horizontal overflow. Menu Escape, keyboard view selection, sample, missing-column rejection and offline CSV loading worked. No runtime errors observed.
- Screenshots and logs under local `build/review/` use `before-` and `after-` prefixes. The iOS preview was reviewed in source only. No claim of full screen, accessibility, production relay, device or store coverage.
