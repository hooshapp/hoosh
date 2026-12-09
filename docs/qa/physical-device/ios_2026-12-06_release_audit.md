# iOS release walkthrough · December 6, 2026

**Status: staging sign-in recovered. iOS release sign-off remains open.**

- Source: `anisha/ai-nudge-copy` at `fdaf5f518b395e912ca2c98481ec1fae8cc320aa`, confirmed on GitHub and deployed on [Render staging](https://dashboard.render.com/web/srv-dc8he3c9v7es7397cl0g/deploys/dep-dca82i49v7es73fhpsmg).
- Device: iPhone 16 Pro, iOS 26.6.1, Hoosh 1.0.1 (6). Physical smoke used the signed staging build and an existing session.
- Scope: no account reset, permission change, or production-like wallet mutation.

| Check | Result and evidence |
| --- | --- |
| Live Render and Auth gate | `/healthz` returned 200 after a 32.3-second first request. Warm unauthenticated account, settings, quests, rewards, History and nudge-copy requests returned 401 in 0.12–0.27 seconds. |
| Hosted database and returning sign-in | The physical device showed “Hoosh couldn’t verify your saved setup,” and Render logged authenticated `GET /v1/settings` responses of 500. Supabase was at `20261205_0010`, one revision behind the deployed API. Applied the checked-in additive `20261205_0011` migration in a guarded transaction, creating the nullable JSONB column. Verified the revision and column, then relaunched the same session. Saved Settings appeared. Render returned 200 for signed-in `/v1/me`, `/v1/settings`, `/v1/profile` and `/v1/quests`. |
| Signed iOS packaging | A clean Xcode Release configuration build passed strict signing checks for the app and all five extensions. Verified embedded JS and the staging API origin. Installed the clean staging build in place and observed saved Settings again. App Store distribution and physical extension behavior are separate checks. |
| iPhone UI | Settings displayed existing preferences. Quests and the History summary opened on the device. Fresh sign-up, Apple/Google consent, timed shield/notification transitions, both History periods and repeat-navigation latency still need a full physical release run. |
| AI provider | A live call using the local server credential and `gpt-6-luna` returned a valid reading nudge pack. This independently verifies the model and key used for that probe. Confirm the hosted AI response contents during signed-in staging device QA. |
| TypeScript and iOS adapter | Workspace typecheck and 720 mobile unit tests passed. Native selection, session and reward-journal checks and SDK simulator schedule/mutation-gate checks passed. |
| iOS component tests | 550 passed, 6 failed, 2 skipped. Failures are in the plan/onboarding integration tests, calendar source-choice tests, and the Settings plan-summary test. Review current checkpoints and native selection fixtures before clearing the gate. |
| Local API tests | 700 passed, one failed. The expected OpenAPI route list omits the implemented nudge-copy endpoint. The exported OpenAPI and generated TypeScript contracts match. |
| Isolated PostgreSQL 17.11 | Fresh database migrated to `20261205_0011`, with verified forced RLS and restricted runtime grants. 298 database-dependent cases passed, including real HTTP persistence suites for Settings, Quests, History and recommendations. The rewards HTTP suite failed on balances written for the old 20-credit Feed cost. Current code charges 10. Reconcile the acceptance fixture and rerun before using it for sign-off. |
| Asset integrity | The asset audit stopped on the reviewed checksum for the Quest editor interest icon. Validate the intended Figma source before updating its checksum. |

## Release gates still open

Verify the App Store distribution candidate, reconcile the failing checks, and close the full physical-device journey using the [launch checklist](../launch-checklist.md). Before public release, address the observed first-request delay on Render and verify its production configuration. Complete the Privacy Policy, account-deletion and store requirements tracked in the checklist.

## Automated follow-up

The previously failing automated checks now pass. The onboarding fixtures account for questionnaire checkpoints, the Settings tests wait for fetched values, and the Calendar tests return a native selection snapshot. The API route inventory includes nudge copy, the rewards HTTP tests retain their retry and ownership assertions at the current 10-credit price, and the asset manifest matches the four updated Quest editor icons.

- Mobile typecheck passed. 720 unit tests and 1,119 component tests passed, with two existing skips.
- 701 API tests and 299 isolated PostgreSQL tests passed.
- Design asset integrity passed.

The open physical release checks above still apply.
