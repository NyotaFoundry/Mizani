# Google Play policy audit

**Audit date:** 7 December 2026
**Status:** No-go until the external Play Console and release-owner gates below are completed.

This is an engineering and release-readiness audit, not legal advice or a guarantee of Google Play
approval. Google Play's current policy pages and the final signed artifact control the result.

## Scope reviewed

- [Developer Policy Center](https://play.google/developer-content-policy/)
- [Financial Services](https://support.google.com/googleplay/android-developer/answer/9876821)
- [User Data](https://support.google.com/googleplay/android-developer/answer/10144311)
- [Permissions and APIs that Access Sensitive Information](https://support.google.com/googleplay/android-developer/answer/16558241)
- [Policy announcement: October 29, 2026](https://support.google.com/googleplay/android-developer/answer/18100766)
- [Target API Level Policy](https://support.google.com/googleplay/android-developer/answer/16561298)
- [SDK Requirements](https://support.google.com/googleplay/android-developer/answer/13323374)
- [Metadata](https://support.google.com/googleplay/android-developer/answer/9898842)
- [Content Ratings](https://support.google.com/googleplay/android-developer/answer/9898843)
- [Functionality, Content, and User Experience](https://support.google.com/googleplay/android-developer/answer/9898783)
- [Intellectual Property](https://support.google.com/googleplay/android-developer/answer/9888072)
- [Export compliance](https://support.google.com/googleplay/android-developer/answer/113770?hl=en)
- [Advance notice to App Review](https://support.google.com/googleplay/android-developer/answer/6320428)
- [Testing requirements for new personal developer accounts](https://support.google.com/googleplay/android-developer/answer/14151465)

## October 29, 2026 policy announcement review

The announcement gives developers at least 30 days from 29 October 2026 to update affected
apps. The repository and manifest were reviewed against each announced change. Mizani currently
does not use the affected restricted permissions or APIs, so no new permission, declaration, or
runtime flow is required in this source revision.

| Announced area | Mizani impact | Required handling |
| --- | --- | --- |
| Local Network permission | Not declared or used. The optional report transfer uses HTTPS to a website relay, not local-network discovery or LAN transfer. | Do not add the permission as future desktop-sync preparation. Re-audit the transport and complete the Play declaration before introducing local-network functionality. |
| Manage Contacts permission | Not declared or used. | Keep contact selection out of the product unless a core use case is approved; prefer scoped platform pickers if a future feature needs contact data. |
| AppFunctions API | Not used. | No action. If added later, review agent-safety, deception, security-boundary, and cross-app behavior before release. |
| Subscription eligibility discounts | No subscriptions, trials, or eligibility-based discounts. | No action. Revisit pricing copy and eligibility verification before adding any paid recurring offer. |
| Location, All Files Access, Accessibility, SMS/call logs | None of these permissions or APIs are used. User-initiated imports and exports use scoped sharing/document-picker flows. | Preserve the current least-privilege design; do not replace the document picker with broad storage access or add background SMS/call-log access. |
| Play Age Signals API | No child/family-targeted experience is currently in scope. | Do not integrate it speculatively. Reassess if the target audience or family features change. |
| Trader status and Japan authorization | External Play Console/account obligations, not source behavior. | The release owner must complete trader-status steps where applicable, and Japan authorization by 1 December 2026 if the app is sold into or out of Japan. |
| February 2027 technical quality requirements | Release/build gate; source review alone cannot establish compliance. | Review the linked Play quality requirements and the final signed artifact before the affected deadline. |

### Source-level conclusion

The merged debug manifest contains `INTERNET`, `USE_BIOMETRIC`, `POST_NOTIFICATIONS`, and Google
Play Services Code Scanner module metadata; it does not request `CAMERA`. The app uses scoped
Android document pickers for file exports and backups, encrypted local storage as its source of
truth, and has no account, cloud ledger sync, ads, analytics, contacts, location, SMS, call logs,
accessibility service, or AppFunctions integration. The optional QR transfer sends a minimized
export only after PIN and separate user confirmation, encrypted to the paired browser over HTTPS.
This is a user-initiated data transfer and must be reflected in Play Data Safety and app-access
review. Runtime legal documents were updated to version 2026-12-07-1. Public policy, Data Safety,
and production-provider configuration still require release-owner verification.

The installed debug artifact reports `targetSdk=37`; this exceeds Google Play's current API 36
minimum for new apps and updates from 31 August 2026. Recheck the final signed artifact and current
Play Console status when submitting.

The currently deployed website still lacks the QR connection section in its analysis page, and a
GET to `/api/transfers` returns the website shell instead of the relay API. The repository source
changes have not been deployed, so the source-level transfer design must not be described as live.
The relay source checks browser `Origin` against a fixed production HTTPS origin plus explicit
`TRANSFER_ALLOWED_ORIGINS` entries; forwarded host/protocol headers are not used to establish trust.

## Repository evidence

| Area | Evidence | Assessment |
| --- | --- | --- |
| Target API | `app/build.gradle.kts` targets and compiles with API 37 | Meets the current source-level target requirement; re-check before each release because Google changes the required API level. |
| Permissions | Manifest contains `INTERNET`, `USE_BIOMETRIC`, and `POST_NOTIFICATIONS`; email-app visibility is a targeted `<queries>` entry | No SMS, contacts, location, storage, camera, microphone, accessibility, or broad package visibility permission is declared. Verify the merged release manifest before upload. |
| Financial features | Local budgeting, transaction records, and manual investment snapshots; no bank connection, lending, payments, brokerage, trading, or advice | Financial features declaration is mandatory even when an app has no financial features. Declare the actual manual budgeting/investment-record behavior accurately; do not describe it as banking, lending, trading, or advice. |
| User data | SQLCipher/Keystore local storage, no account or cloud ledger sync; local-data deletion is available. Optional QR transfer sends minimized financial data encrypted to the paired browser through a temporary relay. | In-app and website notices describe the flow. Verify the public policy URL, Vercel/Upstash setup, and Data Safety answers before release. |
| Network and SDKs | HTTPS exchange-rate requests send currency codes only; GitHub metadata is used for sideload checks; Play App Update and Code Scanner use Play services; QR export uses the same-origin Vercel API and Upstash relay. | The relay receives ciphertext and request/session metadata. Play Console disclosures must describe data leaving the device and resolved SDK behavior. |
| Feedback | User explicitly chooses the email app and reviews the message before sending; no automatic background email service | This is a user-initiated transfer. The selected email provider controls its own processing and retention. |
| Intellectual property | Storyset attribution and asset evidence are recorded in `docs/ASSET_CREDITS.md`; dependency notices are in `docs/THIRD_PARTY_NOTICES.md` | Retain original license/download evidence and confirm the intended distribution is covered. Advance-review notice is only relevant if one of Google's listed special scenarios applies. |
| Functionality | Unit, emulator, debug build, release lint, and local release bundle checks have passed | Play internal testing, pre-launch report, and physical-device coverage remain required. |
| Encryption/export | SQLCipher, Android Keystore, AES-GCM backups, and biometric/PIN controls are included | Complete Play Console export-compliance questions with the owner's legal/export assessment. Do not infer an exemption solely from the code audit. |

## Required owner actions before submission

1. Push the current Privacy Notice to the public repository and verify the exact URL in an
   incognito browser: `https://github.com/NyotaFoundry/Mizani/blob/main/docs/PRIVACY_NOTICE.md`.
2. Complete the Financial features declaration for every track, including testing tracks. Explain
   that Mizani is an on-device budgeting and manual record-keeping app and does not move money,
   lend, trade, connect to brokers, or provide financial advice.
3. Complete Data Safety from the final signed artifact and every included SDK. Reconcile the form
   with the Privacy Notice, including user-initiated QR transfer of minimized financial data,
   Vercel/Upstash hosting and relay metadata, user-selected feedback email, currency-code requests,
   GitHub sideload checks, Google Play update metadata, and Code Scanner behavior. Encryption or
   ephemeral processing does not remove the need to disclose applicable data collection/sharing.
4. Complete the export-compliance questionnaire because the app uses encryption. Obtain legal or
   export counsel confirmation for the selected answer if required.
5. Complete the content-rating questionnaire and repeat it if the app's content or features change.
6. Complete store metadata honestly: title, developer identity, category, description, screenshots,
   icon, support email, privacy URL, target audience, ads declaration, and financial-feature claims.
   Do not use ranking claims, misleading keywords, or unlicensed logos/artwork.
7. Configure the protected release signing inputs, build and verify the signed AAB, and confirm the
   application ID, signing lineage, and monotonically higher version code can update the same Play
   listing.
8. If this is a personal account created after 13 November 2023, run a closed test with at least
   12 testers continuously opted in for 14 days and apply for production access. Summarize tester
   engagement, feedback, and resulting changes in Play Console as required by the linked policy.
9. Run a signed internal-test release on supported Android devices. Verify onboarding, offline
   behavior, encrypted backup/restore, app lock, data deletion, feedback handoff, QR transfer using
   an isolated Preview service, Play in-app updates, and the Play pre-launch report using disposable data.
10. Review local-law, privacy, financial-record, and export obligations for every country selected
   in Play Console. Source inspection cannot establish those legal requirements.
11. Complete the policy-announcement checks in the release checklist: trader status where
    applicable, Japan authorization where applicable, and the February 2027 technical-quality
    review before the next affected release.
12. Before a QR-enabled release, configure only trusted HTTPS entries in `TRANSFER_ALLOWED_ORIGINS`
    for isolated Preview domains, then verify real create, encrypted upload, browser decrypt/import,
    and atomic consume against a dedicated Preview Redis database.

## Release decision

This is a source-level audit, not approval. The app is **not ready to claim Play compliance** until
the owner completes external declarations, public-policy verification, relay hosting/privacy
configuration, signed-artifact checks, and account-specific testing gates. No production
publication or Play review was performed during this audit.
