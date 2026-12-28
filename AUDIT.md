# Mizani review at f424c3f

Initial source 1.14.1 (1014001). Windows, installed API 36.1 emulator in an isolated profile, airplane mode, 360 × 760 dp, 4 KB pages. The user's running profile was excluded. Production stays on hold.

## Priorities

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
