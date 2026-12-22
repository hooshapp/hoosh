# Android release work · December 21, 2026

Follow-up to the [release review](android_release_blockers_review.md). Checked items describe completed work on Ishmum’s local integration branch. Production and phone evidence remain separate.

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
- [ ] **Final QA** — Build fresh artifacts for device QA. Earlier evidence predates this merge. Local checks covered the deployment routes. GitHub Actions starts on push. No emulator or physical tests were run for the December 21 changes.

### Follow-up verification for `609ce01`

The mobile run passed 780 unit and 1,203 component tests with five skips. A final focused rerun passed 16 History unit and 80 component tests after refining the labels and percentage display. Type checks passed. Mobile lint had 14 warnings and no errors. The combined check found a long HTML line on the deletion page. After wrapping it, API lint, all 728 API tests and both contract checks passed separately. The 305 isolated database tests passed, including the portable mobile client against FastAPI and PostgreSQL. The fixture was stopped. No device runs or hosted changes were made.

## Staging observations

On December 20 the first anonymous health read took 22.30 s and returned 200. Follow-up anonymous reads for identity, settings, rewards and nudge copy returned 401 in 0.11–0.31 s. The deletion and signup verification pages returned 200. The privacy route returned 404. The OpenAPI JSON matched the committed contract. One slow sample cannot establish capacity or explain the delay.

The API and mobile environment files name the same Supabase project. Both local connection strings point at that project using verified TLS. Authentication failed before the read-only schema checks could execute. No remote writes, user records, tokens or generated AI calls were involved. These results do not establish the Render SHA, live DB head, mail delivery, actual deletion or signed-in availability.

## External and device evidence still required

- [ ] Check migration `20261219_0012`, grants and authenticated behavior. The service owner confirmed the migration. Live database state was not independently inspected.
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
| 5 | Android integrated Anisha through `8510a4c`. No new migration. | Review shared changes, schema and grants. Retest rolling comparisons with real coverage. |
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
