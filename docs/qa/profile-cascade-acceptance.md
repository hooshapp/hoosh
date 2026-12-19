# Coordinated development-account deletion acceptance

**December 18, 2026** — The [deletion flow](../runbooks/account-deletion.md)
passes local API and ten-table PostgreSQL cascade tests with simulated Auth.
Hosted acceptance remains pending. Use a dedicated disposable C for each
platform/provider test. Keep accounts A and B intact. Supabase MCP database access is not an Auth-admin API. This test
must use the supported Auth lifecycle flow, with Anisha coordinating Auth ownership.

The local guarded PostgreSQL suite already checks the profile foreign key,
storage-only cascade, other-owner preservation, post-deletion reads/writes and
isolation. Those fixture checks do not establish managed Supabase lifecycle behavior.

When resuming, follow this sequence:

1. Identify a newly created, explicitly disposable **C** in the development project
   `eaisvwqfbgdkzdfmxkvm`. Verify its UUID differs from A and B without putting any
   UUID/email/password/token in evidence. Do not repurpose A or B.
2. Obtain a current C session through the ordinary Auth flow. Store credentials
   only in an ignored private file. The current interactive login helper accepts
   A/B only: extend it to a dedicated C slot, with preservation tests, before using
   it for C. Do not overwrite either existing slot. Never obtain a service/admin
   secret merely to embed it in the mobile application or evidence.
3. Save C's profile through the real app/API, retain its short-lived access token
   privately, and prove read-back. Record redacted pass/fail checks for A/B too.
   Establish a baseline that detects changes to either control account.
4. Confirm C has no independently valuable data or Storage-owned objects. Resolve
   provider deletion prerequisites through supported provider administration;
   do not delete unrelated data or weaken foreign keys to force the test to pass.
5. From Settings → Account, cancel the confirmation and verify C still works.
   Verify an offline attempt preserves C. Reconnect and confirm permanent deletion
   of **only C** through the app. Check Apple cancellation and token revocation
   with a separate Apple test account. Record completion without private payloads.
   Do not substitute a Dashboard deletion or direct SQL for app acceptance.
6. Verify all ten product tables lost C’s rows using an authorized read-only
   database check. Verify both A/B remain intact with unchanged profile values.
7. Before C's retained JWT expires, observe the documented split: local JWT
   verification may still accept an already-issued token for `/v1/me`; profile
   GET must return `profile: null`, and a first-create PATCH must fail safely
   with 403 because the real owner foreign key no longer exists. A 401 caused
   solely by token expiry does not prove this behavior. No write may recreate C
   or C's Auth identity. The old session must not refresh. Password sign-in with the old credentials must fail. A later social sign-in may create a new identity and must never restore the deleted data.
8. Exercise actual Auth-owner session teardown and the mobile private subtree:
   C's cache, drafts, History, schedules, selected apps, calendar bindings and
   notifications disappear on the requesting device. Interrupt local cleanup
   and relaunch to verify recovery. Check late reads/saves cannot reach another account.
   Provider JWT expiry/revocation behavior and the application Auth contract must
   be reported separately; do not promise instant JWT revocation from the cascade.
9. Record sanitized evidence, exact environment, commands and remaining limits in
   Plan 03/API-10 and Plan 04/RN-07 notes/ledgers. Destroy private C credentials.
   Do not mark full application M1/M2 accepted until real Auth/root journeys pass.

Do not execute these destructive steps while this acceptance remains deferred.
Provider lifecycle and Storage prerequisites were checked against the official
[Supabase user-management guide](https://supabase.com/docs/guides/auth/managing-user-data)
on 2026-11-02. Repository behavior and local fixture evidence remain separate.
