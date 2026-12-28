# Mizani production review

Branch `review/play-readiness` starts at `f424c3f`. **Hold production.**

## Done

- Prepared Android 1.15.0 for closed testing. Gradle reported version code 1015000, above the prior source code of 1014001. Confirm every Play track separately. All 59 device tests passed in 20 isolated classes, including 10,000 transactions. The 1.14.0 synthetic upgrade retained both income and spending after renewed consent. No release was published.

- Cleared the 23 Android release lint warnings and eight hints. Host tests passed (253) including per-snapshot balance reuse. AndroidX versions are aligned, x86-64 is included and both ARM variants remain. Repeated site build, notice, CSV, relay and browser checks passed. See [PR #20](https://github.com/NyotaFoundry/Mizani/pull/20) for the full device and release verification update.

- Anonymous Play checks returned 404. Added enrollment guidance and an immediate browser sample path, then verified mobile focus, navigation, QR behavior and the production build in Chrome. The listing still requires owner verification. Android CI passed at 5de6c53.

- The optimized QA APK reopened the upgraded wallet, Export, About and amount-first shortcut. About offered Play updates. Verified the local gallery links and four slow-connection, dark mobile routes. Performance on the translating emulator remains inconclusive. See [audit and commands](AUDIT.md).

- Drafted the [Play copy, feature graphic and market research](docs/launch/README.md) and [30-day outreach calendar](docs/launch/outreach.md). Title and short description have 27 and 74 characters. Verified the RGB PNG dimensions. No invitations or public launch were sent.

- Website production build and rendered notices passed. Chrome covered six paths at five widths, offline files, keyboard focus, reduced motion and mock QR pairing, cancellation and expiry. Fixed a lazy CommonJS renderer failure found in the compiled app. Three CSV and fourteen transfer tests passed.

- 59 device tests in 20 separate classes passed in airplane mode on the isolated 360 dp profile. After lint and legal copy fixes, 8 focused tests and the upgrade check passed again. The offline Gradle build passed with 252 host tests, both minified APKs, unsigned AAB, 0 lint errors and 23 warnings. [macOS CI](https://github.com/NyotaFoundry/Mizani/actions/runs/52340270856) passed on retry.

- Pinned a stable ID for the new savings group expense category. Shared tests and the debug build passed. Draft [#20](https://github.com/NyotaFoundry/Mizani/pull/20) passed Android CI. Its first Apple job never acquired a hosted runner. A new push retries both checks.

- iOS preview has adaptive colors, motion settings, amount focus, double-submit protection and a Mac test matrix. Shared tests passed locally. The retry compiled the preview and Swift package. Interactive Mac checks and Swift package unit tests remain separate gates.

- Built the direct APK, release bundle and debug app with passing host tests. Installed a 1.14.0 debug build, seeded a synthetic wallet and expense, then upgraded in place. Verified the fee, balance and renewed privacy gate. This was a debug-key upgrade.

- Added a separate direct APK build, Play-only routing for release, a versioned notice and [Console worksheet](PLAY_CHECKLIST.md). Baseline compact UI failures involve scrolling, a clipped guide and landscape width. 1.14.0 debug built from f7c0e3c for upgrade checks.

- Recorded [the baseline audit](AUDIT.md), including APK/AAB sizes, cold starts, frame counts, lint and synthetic device/browser checks. APK alignment and AAB ELF checks passed for all six native libraries.

- Read the project contract, release gates and platform setup. Established a clean branch. Local Angular baseline build and 14 relay tests passed.
- Inspected update routing, permissions and legal boundaries. Started the offline Android build and created a separate QA device using the installed API 36.1 image.

## Next

- Follow [the owner worksheet](PLAY_CHECKLIST.md) and [the release checklist](docs/PLAY_STORE_RELEASE_CHECKLIST.md). Check both decisions privately, verify the Android privacy page after approved publication and run physical-device and signed-upgrade gates before submission.
- Recheck GitHub Actions for the current head. Validate the iOS preview on a Mac and use fictional records. Continue accessibility, localization and carrier coverage from [design notes](DESIGN.md) and [ideas](IDEAS.md).

## Blocked or unknown

- Closed testing remains a production gate. Check the other decision and verify live account and cohort details privately. Launch countries, design screenshots and redacted carrier examples remain unconfirmed.
- No child-agent interface was available. QA was performed directly, including concurrent independent checks. A separate tester still needs to confirm the release on physical hardware.

## Decisions

- Preserve the installed user's emulator. Only the new disposable device may run state-resetting tests.
- Keep application ID, signing configuration and data formats stable. The owner requested Android 1.15.0 and will handle signing and upload. No production changes. Use synthetic examples and existing assets only.
- Local screenshots, logs and QA artifacts stay under ignored `build/review/`. Keep keys and private data out of Git.
