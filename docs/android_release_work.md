# Android release work · December 22, 2026

Follow-up to the [release review](android_release_blockers_review.md). The list below supersedes earlier status notes. The later sections preserve implementation and build history.

## Remaining work in release order

**Current baseline, December 22.** The Pixel fixes and UI audit follow Android baseline `0a9f31e`. The latest internal APK is `717d7876`. See the [device log](qa/android-pixel-2026-12-22.md) for build-specific evidence. Render reports [`9da35d1`](https://github.com/hooshapp/hoosh/commit/9da35d1e9031e66a68fa12220561a81507ca70f4). Health, the Android callback, Digital Asset Links, privacy, iOS verification and the account deletion page all returned HTTP 200. Digital Asset Links currently returns `[]`. No Android signing certificate is associated yet. Supabase redirects and deletion settings are configured. Keep Gmail SMTP in place.

### Completed Android checks

- [x] **AI consent tests** — Reproduced all eight [CI failures](https://github.com/hooshapp/hoosh/actions/runs/50973300537/job/157363665248) locally. The test host omitted the provider and implicitly expected AI to be on. Restoring the production provider and saving the test owner's opt-in made all 22 original cases pass without changing app code. Added a refusal and withdrawal case on each platform. The focused consent and owner suites passed all 26 checks.
- [x] **Automated checks** — [All three GitHub jobs passed on `0a9f31e`](https://github.com/hooshapp/hoosh/actions/runs/50975582572). Mobile passed 785 unit and 1,229 component cases. Five Android-only cases ran on Android and skipped on iOS. Lint reported 18 warnings and zero errors. API passed 728 tests. The isolated PostgreSQL fixture passed 305 tests. Local checks also covered 134 intervention engine cases, 11 packaging cases, types, privacy sync, contracts, design assets, the UI preview and the web export. The preview now exposes Expo’s native view alias. Both Android packagers preserve the direct Google switch and default it off.
- [x] **Production database** — On December 21 a read-only query in the Supabase dashboard for `eaisvwqfbgdkzdfmxkvm` returned one Alembic head, `20261219_0012`. All ten product tables have forced RLS. All 28 policies match the runtime role, expected commands and current-user predicates. All eleven table grants, including migration history, match the [repository checks](../services/api/app/db/migrations.py). There were zero unexpected column grants, zero product-table privileges for the Data API roles and zero readable or writable Auth tables for `disconnect_api`. The runtime role passed the privilege checks with a 10-connection limit. No user records were queried. No migration, password reset or grant change was performed. Both local connection strings failed authentication. The dashboard result establishes database state independently of those credentials and of the deployed API’s login.
- [x] **Signed internal build** — December 22, source `0a9f31e`, clean tracked tree. Local APK and report in `.native-dev/qa-0a9f31e/`. The arm64 release APK uses the local Android debug certificate for internal testing. Signature, 16 KB ZIP alignment, embedded Hermes bundle, protection registration, both service origins and the mapping checksum passed inspection. Google login is enabled. Direct Google Calendar and Tasks are disabled pending review. Device acceptance is pending. APK SHA-256 `f55fe27aa350473d8e3645073d71f6339a89d6b640c3d75696cf6269721f9cbf`.

### 1. Shared release work

- [x] **Backend deployment** — Render's branch `anisha/ai-nudge-copy` advanced by one API-only commit from `0780d5a` to `9da35d1`. No mobile merge, database migration or environment change. The deployed API application matches Android's `0a9f31e`. All 13 live checks passed. The health header matched the full SHA, the deletion page showed the updated wording, and the OpenAPI document matched all 19 paths. Anonymous identity, Settings, rewards, quests and both nudge and quest copy reads correctly returned 401. The previous revision is the rollback point.
- [ ] **Ishmum and Anisha — authenticated checks.** Use a fresh disposable session to verify reads, saves and response times. Hosted database capacity and load testing are deferred by Ishmum during early use. The public checks did not exercise account data.
- [ ] **Ishmum and Anisha — confirm the effective AI budget.** Request limits, generation safeguards, caching and retries are deployed. The defaults below apply per worker and reset on restart. Confirm deployment-wide spending controls separately. Verify live nudge and quest generation, cache reuse and fallback with consent.
- [ ] **Anisha — clear the [two existing mobile lint failures](https://github.com/hooshapp/hoosh/actions/runs/50988451320/job/157413000173)** or incorporate the reviewed Android fixes. The same errors in `ios-usage-comparison.tsx` and `setup-plan-save.tsx` appeared [before this deployment](https://github.com/hooshapp/hoosh/actions/runs/50972849916/job/157362199927). The API job now passes.
- [ ] **Anisha — publish the [Firebase website update](runbooks/hosted-api.md#public-website-handoff-for-anisha).** The homepage, privacy and terms files still differ from the integrated Android copy. The Render privacy page is already live. Confirm who monitors the deletion inbox.

### 2. Joint physical QA in progress

See the [December 22 Pixel log](qa/android-pixel-2026-12-22.md) for per-build results, the rewards upload fix and the remaining checks. The first signed APK from `0a9f31e` reproduced a 409 on upgrade. Use the corrected builds in the log for subsequent tests. Reserve Play-signed link delivery for phase 3.

- [x] **Pixel 8 Pro, Android 16.** Upgrade and clean install, Google and email signup, onboarding, Settings persistence, account isolation, offline reconnection, Clock entry/pause/resume/expiry/cap, healthy nudge rotation, notification delivery, reboot and force-stop warning. Verified reward sync repair, feeding, saved suggestion suppression and device-calendar quest review.
- [ ] **Account and UI.** Password recovery sign-in and authorized deletion with automatic cleanup passed on 18f008a8. Fresh-account onboarding and the single-app plan passed. See the [remaining visual checks](../frontend_edit.md) for one-time prompts and device coverage.
- [x] **Evening Pixel pass.** Outside-hours entry and mid-session timing match iOS. Notification refusal and recovery, essential-app exclusions, offline wallet, interrupted rewards, repeated Feed and diagnostic 25/26 thresholds passed. Installed 599105c6.
- [ ] **Reliability.** Unplugged battery consumption.
- [ ] **AI and rewards.** Render confirms successful endpoint requests. Fresh provider calls vs cached copy remain unverified. Both Calendar fixtures are absent on the Pixel. Original cloud calendar readback remains unverified. Exercise direct Google sources only if enabled.
- [ ] **Elapsed time.** Capture a real midnight reset, streaks on covered and interrupted days, and rolling History savings with sufficient complete 7-day and 28-day comparison periods. Track this alongside the shorter checks.

### 3. Deferred publication work

- [ ] **Google OAuth.** Complete branding and sensitive-scope review before rolling out direct Calendar and Tasks broadly. Keep direct access disabled in the current Play configuration. Synced Android Calendar and Google login are separate.
- [ ] **Ishmum — [Play setup and signing](runbooks/android-play.md).** Enroll, finalize permanent package, version and countries, secure the upload key, build the signed bundle and obtain the Play app signing fingerprints. Publish SHA-256 with the package on Render and use SHA-1 for the Android OAuth client. Check actual signup, recovery and OAuth links on a Play-delivered install.
- [ ] **Play submission.** Finish listing assets, reviewer access, Data safety, age and content declarations, accessibility disclosure and demonstration video. Confirm account-specific production eligibility. For a new personal account created after November 13, 2023, [Google requires at least 12 testers continuously opted in for 14 days](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en) before applying for production access. Allow time for review.

## Local implementation

- [x] **3a · Integration** — Merge Anisha’s signup verification and log redaction through `afd79a7` into `ishmum/android-release-integration` at `8267c71`.
- [x] **3b · Public staging reads** — Compare OpenAPI and probe unauthenticated routes. See observations below.
- [x] **4a · AI** — Bound generation and per-account requests, recover from temporary failures, retain fallback.
- [x] **4b · Reliability** — Address slow first reads and measure a local concurrent workload.
- [x] **5 · Packaging** — Separate Play and development configuration, build a rehearsal bundle, verify signing and admission checks.
- [x] **6 · Auth and Google** — Prepare verified callbacks and provider switches. Preserve synced Calendar when direct access is off.
- [x] **7a · Privacy and review** — Prepare public policy, deletion evidence and Play materials.
- [x] **7b · Recovery** — Surface disabled protection after returning to Home and preserve stop/review controls.
- [x] **8 · Local evidence** — Run automated checks, local database tests, timezone and release artifact checks. No physical or emulator pass.

## Decisions after the initial builds

- [x] **History** — Match iOS. Android now compares the last 7 complete days with the preceding 7 and the last 28 with the preceding 28. The [measurement notes](architecture/history-measurement.md) explain coverage, dates and compatibility. Home, History, Settings and the native disclosure were updated. Existing users with complete matching summaries do not need a reset.
- [x] **Backend confirmation received** — Anisha reports migration `20261219_0012` and `gpt-6-luna` for both nudges and quests. Record the deployment SHA and verify the target service before release.
- [x] **AI budget decision** — Share the existing iOS backend budget. Android uses the same authenticated endpoint. No extra key, project or spending allowance was created. The provisional per-worker safeguards below cannot establish the provider's actual spend cap.
- [x] **Production target** — Use `https://hoosh-api-staging.onrender.com` with `eaisvwqfbgdkzdfmxkvm`. The Play packaging exception requires this exact pair. See [deployment evidence](runbooks/hosted-api.md#shared-production-service).
- [x] **Account cleanup** — Integrated Anisha’s `8510a4c` in `0186640`, preserving the Android History layout and signup age check. Cleanup retries local erasure three times after the first attempt. The device stays locked out of private screens if erasure still fails. The Android bridge must be present. See [cleanup behavior](runbooks/account-deletion.md#execution-and-failure-handling).
- [x] **Consent** — Both platforms require a separate AI opt-in. The integrated privacy text, API copy and static website source reflect this. The Render policy is live.
- [ ] **Website handoff to Anisha** — Ishmum deferred Firebase publication. The [updated site files](https://github.com/hooshapp/hoosh/tree/80fe159/docs/google-verification/site) are on `ishmum/android-release-integration`. The public homepage, privacy and terms still match the earlier `8510a4c` versions. Follow the [site handoff](runbooks/hosted-api.md#public-website-handoff-for-anisha).
- [x] **Auth configuration** — Added the missing Play HTTPS rule and read all five redirects back after reload. The signup and recovery templates use Supabase confirmation URLs. Render has both deletion variables. Anisha reports successful iOS signup verification, recovery and deletion, plus a Render upgrade.
- [x] **Push and deployment** — Pushed Android through `80fe159` and fast-forwarded the shared Render branch from `8510a4c` to `0780d5a` with approval. The [live revision and public reads](runbooks/hosted-api.md#shared-production-service) confirm the callback, association and privacy paths return 200. Android incorporates the deployed commit at `8197741`.
- [ ] **App ownership** — Supply the permanent Play application ID and Play app signing SHA-256. The server returns an empty association until then. Verify delivered links after Play signing.
- [ ] **External account checks** — Confirm mailbox monitoring and delivery capacity. Supabase warns about Gmail for transactional use. Defer Android signup, recovery, verified link delivery and separately approved disposable deletion with a control account to the joint pass.
- [ ] **Final QA** — The signed internal build is ready. See the December 22 physical log for build-specific evidence. Play-signed testing remains open.

### Follow-up verification for `609ce01`

The mobile run passed 780 unit and 1,203 component tests with five skips. A final focused rerun passed 16 History unit and 80 component tests after refining the labels and percentage display. Type checks passed. Mobile lint had 14 warnings and no errors. The combined check found a long HTML line on the deletion page. After wrapping it, API lint, all 728 API tests and both contract checks passed separately. The 305 isolated database tests passed, including the portable mobile client against FastAPI and PostgreSQL. The fixture was stopped. No device runs or hosted changes were made.

## December 20 observations before deployment

On December 20 the first anonymous health read took 22.30 s and returned 200. Follow-up anonymous reads for identity, settings, rewards and nudge copy returned 401 in 0.11–0.31 s. The deletion and signup verification pages returned 200. The privacy route returned 404. The OpenAPI JSON matched the committed contract. One slow sample cannot establish capacity or explain the delay.

The API and mobile environment files name the same Supabase project. Both local connection strings point at that project using verified TLS. Authentication failed before the read-only schema checks could execute. No remote writes, user records, tokens or generated AI calls were involved. These results do not establish the Render SHA, live DB head, mail delivery, actual deletion or signed-in availability.

## External and device evidence still required

- [x] Confirm production migration `20261219_0012` and permissions in the [live metadata check](#completed-android-checks).
- [ ] Exercise authenticated reads and writes on the final deployment.
- [ ] Confirm permanent Play identity, signing and upload certificates, version, OAuth client, provider approvals, email capacity, budget enforcement and supported countries.
- [ ] Publish public URLs, finish Console forms, reviewer access and video. Confirm production-track eligibility.
- [ ] Run the [joint Android pass](android_release_blockers_review.md#joint-physical-checks-deferred-by-ishmum), including upgrade, reboot, offline recovery, real day changes and battery measurement.

## Original audit crosswalk

Use the [Play runbook](runbooks/android-play.md) for build inputs, public checks, reviewer instructions, the accessibility recording script and the Data safety worksheet. The numbers below refer to the [original audit](android_release_blockers.md). The implementation checklist above tracks the order of work.

| # | What is complete locally | Remaining decision or evidence |
| --- | --- | --- |
| 1 | Essential-app filters and runtime exclusions from step 1. Consent now explains the all-day pause, cap and synced signals. | Test stale rules, role changes and essential surfaces on the phone. |
| 2 | Opt-in Play package, version, HTTPS-only manifest, signing and artifact inspection. Rehearsal passed. | Permanent identity, upload key, Play signing, actual upload and delivered install. |
| 3 | Privacy and disclosure drafts cover the 18+ audience. | Approve publisher and retention wording, publish matching pages, record the video and submit Console answers. |
| 4 | Both server variables are present. The request page is live. Cleanup retries only local work. | Confirm mailbox coverage and Android deletion. Test lost response separately from interrupted cleanup. |
| 5 | Android includes `0780d5a`. Production head and permissions verified. | Review remaining shared changes and retest rolling comparisons with real coverage. |
| 6 | Longer first read after staging inactivity and an isolated concurrency test. | Measure production latency and budget connections across workers. The local result does not justify a larger pool or prove hosted capacity. |
| 7 | Play defaults direct Calendar and Tasks off. Hiding their controls also prevents automatic restore. Synced Android Calendar remains available. Google login has its own switch. | Cloud owner verifies OAuth clients, scopes and redirects. Test whichever features ship and check external mail delivery. |
| 8 | Shared Render model is `gpt-6-luna`. Android retains local suggestions with AI off. | Review budget enforcement and live generation on the final build. |
| 9 | Reviewed. Battery impact is unmeasured. Preserved timing-sensitive service behavior. | Compare idle, protected and screen-off consumption on hardware before changing the timer. |
| 10 | Home shows a recovery action for an enabled plan on this device after lost access or native failure. Android schedule status explains all-day entry. | Revoke access, reboot, force-stop then relaunch and test OEM recovery. |
| 11 | HTTPS-only Play filter, strict flow checks, callback endpoint in source and saved Supabase redirect. | Publish the signing association, then exercise sent links and recovery. |
| 12 | Verified 2027 local day lengths against system and packaged time zones. Kept the current dependency bound. | Confirm deployed zone data, future updates, real day rollover and final Play QA. |

## Implementation decisions and limits as of December 20

- **API** — `04505af`. Per worker, 30 authenticated copy requests per account per fixed minute, three provider calls at once, and 300 paid attempts per fixed 86,400-second interval by default. Limits count attempts, including failures. A restart resets counters and workers do not share them. Configure `NUDGE_REQUESTS_PER_MINUTE` and `NUDGE_GENERATION_LIMIT` with the service owner. Zero generation budget stops new calls. The 1,536-entry success cache keys by UTC date and bounded choices. Provider failures wait five minutes before another attempt for that choice. Busy or capped requests return the existing nullable response. These provisional settings need hosted workload and budget review.
- **Mobile and packaging** — `1ff4d6b`. First GETs to the exact staging origin get 45 seconds after startup or 15 minutes without a response. Explicit deadlines and writes are unchanged. The normal deadline remains 15 seconds. Production links and direct Google gates are build inputs. Play defaults social sign-in off until explicitly enabled. No Play identity or production project was assigned.
- **Hosting** — the matching project's public Auth settings returned 200 with email, Google and Apple enabled, signup allowed and email auto-confirm off. This says nothing about SMTP or real provider grants. No signed-in dashboard session was available. The [deployment checker](../scripts/check-public-release.py) passed all ten checks on a local API fixture and correctly failed the revision check on a simulated mismatch. Staging still needs the new public pages and deployment metadata verified after deployment.

## Local verification and builds

Both builds used clean tracked source `89e823a3442f2bb12189a617b41b41da69814ab5` on December 20. Both target the staging API. The APK continues the existing internal app identity. The rehearsal bundle uses a separate test identity and is unsuitable for upload. No phone, emulator or Play installation was used.

| Evidence | Result |
| --- | --- |
| `npm run check` | Passed. TypeScript, assets, privacy sync, 10 packaging checks, 768 unit tests, 1,203 component tests across 158 suites, 728 API tests, OpenAPI and generated types. Five component skips and 14 lint warnings. The 15 account API cases also passed separately after editing the deletion page. |
| Isolated PostgreSQL | 305 passed. Disposable DB stopped and removed. Two-owner deletion used a simulated provider and actual local SQL cascades. The Home workload measured p95 35 ms for four transactions per burst, 24 bursts across eight readers with a pool of two. |
| Zone data | 2027 New York and London 23/25-hour transitions and UTC/Dhaka 24-hour controls passed with both normal zone resolution and packaged data alone. |
| Internal APK | `com.hoosh.disconnect.dev` 0.0.0 (1), arm64-v8a, min 24, target 36. Signature, Hermes, assets, protection registration and 16 KB alignment passed. Google sign-in on, Apple and optional staging verification page off. |
| Rehearsal AAB | `com.hoosh.rehearsal` 1.0.0 (1), temporary signer discarded. Signature and signer, merged and packaged routing, Hermes configuration and 108 native libraries across four ABIs checked. Both 64-bit ABIs passed ELF load alignment. Play-delivered APK alignment remains open. |

Artifacts live under `apps/mobile/android/app/build/outputs/` and are excluded from Git. The digests below were rechecked against both files. Both artifacts predate the History follow-up and are retained as packaging evidence.

| Artifact | SHA-256 |
| --- | --- |
| `standalone/disconnect-standalone.apk` | `f9e2ac37042a555c802e4a41bb45bdbec684f299db48733af48053b05739589f` |
| Internal certificate | `2c06b3a610c58075a4c46c166b16fa872f938610e5797d2f9b65559ea0c1f0d5` |
| `play-rehearsal/rehearsal-only.aab` | `66ecf6e7baf48a5237a2cff4ee56cff66e8ba35d5f1cb7913d628bbac5e14576` |
| Disposable certificate | `47c89bbb843668a0848884e23df2d9580993b959304549d58a5a5ed57324494a` |

The follow-up CI change `37a24c7` adds the packaging configuration tests, policy drift check and release script lint to the existing workflow. The workflow parsed and its new commands passed locally. GitHub Actions has not run on these local commits.
