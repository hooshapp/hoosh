# Hoosh account deletion

On December 21 the [shared Render service](hosted-api.md#shared-production-service) had both deletion variables and both Apple variables configured. Its public request page returned 200. Anisha reported a successful iOS deletion. Android device cleanup and delivery to the support inbox remain separate checks. No secret values are included here.

## What the user sees

Open **Settings → Account → Delete account**. The confirmation identifies the signed-in account when an email is available, lists what will be lost, and defaults focus to **Keep my account**. Only **Permanently delete account** sends the request. Closing the dialog cancels before submission. During submission both controls are disabled. The signed-out screen confirms completion. Ordinary sign-out and restarting questionnaires remain separate actions.

The public **GET /delete-account** page offers a copyable support address and a prefilled email link. It works without a Hoosh session or app installation. Loading it never deletes anything. The mailbox is a manual request channel. This page does not send email or create a ticket automatically.

## Configure the server

Keep all four values below on the FastAPI host. Do not add them to mobile builds, logs, screenshots or source control. Local development reads the ignored `services/api/.env`. Render needs its own environment values.

| Variable | Purpose |
| --- | --- |
| `SUPABASE_DELETION_SECRET` | A dedicated, rotatable `sb_secret_…` API key for the exact Supabase project in `SUPABASE_PROJECT_URL`. It grants broad project access. Limit access to this secret and use it only for the Auth calls in the deletion handler. Never use the JWT signing secret, database password or a personal management token. |
| `DELETION_SUPPORT_EMAIL` | Monitored address approved for public display. Verify delivery, replies and coverage before submitting the Play link. |
| `APPLE_CLIENT_ID` | The Apple client ID matching the native authorization code, normally the signed iOS bundle ID. |
| `APPLE_CLIENT_SECRET` | Matching Apple client secret JWT. Schedule rotation before expiry and retest revocation. The Apple signing key does not go into the app. |

Keep the existing four Supabase trust settings. No runtime DELETE grants, SQL admin credentials or new migrations are needed. Missing deletion credentials yield a safe 503. The public page separately requires a mailbox and returns 503 without it. Verify the actual production HTTPS URL before entering it into Play Console. Never submit an internal staging address as the production deletion link.

## Execution and failure handling

1. The mobile client checks the current account against `GET /v1/me` and captures its session generation. An Apple-linked account on iOS requests a fresh authorization code without changing the Supabase session. Canceling the Apple sheet cancels deletion.
2. The client sends [DELETE /v1/account](../../packages/contracts/HTTP_API.md#delete-v1account) once. The API verifies the JWT, checks the same user with Supabase Auth online and derives the only target UUID from the verified identity. It rejects a selector in the body or query. The Supabase secret is sent only to the configured Auth origin. No redirects are followed.
3. With an Apple code, the server exchanges the grant, verifies Apple's signature, issuer, audience and linked subject, then revokes the refresh token before deleting the Hoosh identity. An error stops the operation. Revocation and Supabase deletion are separate calls, so a failed deletion may require a new Apple grant. When a fresh Apple grant is unavailable, including on Android, the completion screen instructs the user to remove Hoosh under **Sign in with Apple**. Verify native, browser and relay-email cases before enabling those providers.
4. Supabase Auth performs a hard deletion. Existing foreign keys remove `profiles`, `user_settings`, `user_quests`, `quest_schedule_versions`, `quest_occurrence_outcomes`, `reward_wallets`, `reward_entries`, `reward_streams`, `history_records` and `recommendation_decisions`. The two quest children cascade through their parent tables. Add every new owner table to the [two-owner database test](../../services/api/tests/db/test_account_deletion.py). Do not bypass managed Auth using raw SQL on hosted data.
5. Only a confirmed response starts device erasure. The app detaches the private tree, records a project-scoped cleanup marker, signs out locally, removes signup and onboarding drafts and erases that owner's native records. Android clears installed and archived rules, selected apps, History, nudge preferences, temporary AI copy, notifications and Calendar/Tasks bindings. iOS removes the owner record, stops only that owner's installed protection and clears its nudge notifications. After local sign-out the controller retries session checks and owner erasure after 250, 750 and 1,500 ms. It clears the AI permission for the deleted user and requires the Android native cleanup bridge. If cleanup still fails, the durable marker keeps private access locked. Restart resumes local cleanup automatically. **Retry device cleanup** remains available for persistent failures. The retry loop never submits another account deletion.
6. A lost response or process exit before the marker is durable can leave the server result unknown and local data present. Verify the account with Auth before any manual recovery. An expired session or network failure alone never authorizes erasure. Other installations can retain local data and restrictions. Stop protection there before deletion where possible, then remove local app data. Device-wide permissions, external Google/Apple accounts, Google events and Tasks are unchanged. Existing offline JWTs may remain valid until expiry. Database ownership constraints prevent recreating deleted rows.

## Handle a web request

A mailbox operator verifies control of the registered account through a trusted channel, including an alternative identity check if the address is inaccessible. A sender address alone is insufficient. Never ask for credentials, tokens or sign-in codes. Confirm the target, explain the expected completion time and local-device limits, check for owned Storage objects, and coordinate provider revocation. Use managed Auth's permanent-delete operation for the verified user. Verify disappearance of that user's product data, send completion confirmation, and dispose of request information under the published retention policy. Escalate any partial failure. Never delete another account to resolve it.

## Release checklist

- Merge the shared changes with Anisha's current Settings, session controller, iOS Screen Time bridge, API configuration and contracts. Regenerate OpenAPI and TypeScript from the merged API. Preserve her newer nudge and quest fields. Ship a matching native iOS build, since the erase bridge is new.
- Run `npm run check` and the isolated `npm run api:db:up`, `npm run api:db:test`, `npm run api:db:down`. Verify managed Auth and each signed client using the [disposable-account protocol](../qa/profile-cascade-acceptance.md). Record build, OS, device, deployment SHA, expected and observed results. Keep both control accounts intact.
- From a signed-out browser, load the production page and test its mail link and monitored inbox. Fill in Play Console’s Data safety deletion answers and production URL. Ensure privacy and store disclosures match actual provider logs, backups, support-mail retention and any third-party deletion obligations. Review Apple server-to-server account change notifications separately.
- Read the [Apple deletion guideline](https://developer.apple.com/support/offering-account-deletion-in-your-app/), [Apple token revocation guidance](https://developer.apple.com/documentation/technotes/tn3194-handling-account-deletions-and-revoking-tokens-for-sign-in-with-apple), [Google Play requirements](https://support.google.com/googleplay/android-developer/answer/13327111?hl=en), [Supabase user management](https://supabase.com/docs/guides/auth/managing-user-data) and [Supabase key handling](https://supabase.com/docs/guides/api/api-keys).

## Local verification on December 18, 2026

| Check | Expected and observed |
| --- | --- |
| Full workspace | `npm run check` passed on rerun with 725 unit tests, 1,126 component tests, 709 API tests and generated contract checks. Four component cases were skipped and nine unrelated lint warnings remain. A navigation test timed out on the first pass and passed in both the focused and full reruns. |
| PostgreSQL | All 293 guarded database tests passed. The deletion case seeded ten tables for each of two synthetic owners, called the signed HTTP route against simulated Auth, then verified zero rows for the deleted owner and unchanged counts for the other owner in each table. The local fixture was stopped with its volume retained. |
| Android | 130 JVM intervention checks passed. The internal arm64 APK on working base `775bbc7` built and passed signature, Hermes and alignment checks. SHA-256 `fa15005753d097abed3bbb050fecbfa4c3b19e9ba907831910cea0a6301d7a60`. The bundle contains the shared staging HTTPS origin, deletion controls and endpoint. No connected device was available. |
| iOS | Compiled and ran Swift StoreChecks on macOS. The installed owner survived another owner's deletion, a stale lease was rejected, failed Stop retained state and retry erased the correct owner exactly once. The Expo bridge passed Swift syntax parsing. Full Xcode signing, native SDK compilation, Apple revocation and device enforcement are unverified. |
| Live systems | No hosted identity was deleted. Supabase Auth and Apple responses were simulated. No deployment, store form submission, support email or production mailbox test was performed. |
