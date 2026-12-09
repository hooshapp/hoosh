# Android release follow-up

## Ownership and integration

The Android changes build on `ishmum/android-shield-qa` at `618c3f3`. Anisha's branch still pointed to `fdaf5f518b395e912ca2c98481ec1fae8cc320aa` at the December 8 push check. Their common base is `30e7a722bc2262a76c1f7fa26823b2f490579aa0`.

The committed-head dry merge reports conflicts in three Android native files (HooshUsageModule, InterventionAccessibilityService, NudgeToneStore), the iOS History comparison and activation/onboarding code and tests, and API migration verification. The working tree also overlaps Anisha's Android Calendar and intervention changes, shared Settings and native owner binding, quest generation and UI, AI endpoint and tests, and OpenAPI and generated HTTP types. Review the shared pieces with Anisha before merging and repeat the smoke test on both platforms. [Team workflow](../team-workflow.md)

For review, carry Anisha's iOS onboarding and History behavior forward with the Android save-and-activate regression checks. Compare both quest generators before resolving the shared files. The signed Android candidate uses its own synced and direct Google sources, the shared event/goal planner, and Render's existing AI routes. Keep one HTTP contract after merging, regenerate its artifacts, and rerun both Settings and Quest journeys on the integrated builds.

Ishmum confirmed that the all-day entry pause stays in the release while the weekly plan is enabled. The latest iOS behavior retains it. Treat the previous outside-hours report as an expected entry pause for this release. [Product decision](../Context%20%28AGENT%29/PM_QUESTIONS.md#q05--behavior-outside-active-days-and-hours)

## Android changes

- The inline weekly Settings flow uses the Android device's IANA time zone when the plan lacks one. An explicit Save repairs an older otherwise-complete draft. Existing saved time zones take precedence. Android can save incomplete fields as a draft and applies protection once the plan is complete. The standalone draft editor still supports its explicit time-zone controls.
- Direct Google Calendar and Google Tasks use separate read-only authorizations through Android Google Identity Services. Android keeps the selected Google account in SecureStore under the verified Hoosh owner. It obtains short-lived access tokens through Play services and reads the provider on the device. It does not request server-side or offline refresh tokens. Direct events supplement the existing synced path. Google titles and busy windows stay on the device during suggestion generation. Explicitly saving a named quest uses the ordinary Hoosh quest save.
- A new Android Settings row opts into system-tray session nudges. The Android notification permission and channel still apply. The current shield and notification use the same checkpoint text and action. Android cancels the notification after an action, on departure or expiration, or at owner loss. Notifications with personal context are hidden on the lock screen.

Direct access requires an Android OAuth client for `com.hoosh.disconnect.dev` and certificate SHA-1 `28:26:0B:D8:E2:45:E1:CC:A9:A0:8B:C8:4C:3C:E4:34:48:5C:A2:B1` in Anisha's Google Cloud project. Enable both Calendar and Tasks APIs, and make `calendar.events.readonly` and `tasks.readonly` available to the test user. Use the Play signing certificate for a Play-distributed build. [Google Android authorization setup](https://developer.android.com/identity/authorization)

The signed internal staging APK used for the Calendar quest had SHA-256 `715cba09af37c988a603957335383091aad6dc9f1ce68d6564305f061f58e794`. The deletion retest build has SHA-256 `ad8c92c4c2ef1a539e0020e16ecf71212b33bd0e8962f8648826bb990b4672a4`. Both use the existing Render and Supabase staging configuration. Embedded Hermes, native registration, signature and alignment checks passed. [Signed deletion retest APK](../../apps/mobile/android/app/build/outputs/qa-artifacts/android-release-followup-quest/disconnect-standalone.apk)

## Physical QA

| Case | Expected behavior | Result |
| --- | --- | --- |
| First weekly plan | Saving the final inline field activates protection using the Android time zone, with a selected app and Accessibility already granted. Existing saved time zones remain effective. | Automated regression passed. Signed Pixel run pending. |
| Outside-hours entry | The selected target shows the entry pause outside configured days/hours while the weekly plan is installed. | Prior Pixel observation matches the confirmed release rule. Recheck after integration. |
| Named Calendar quest | A named event in Android's Google Calendar Provider gives a reviewable preparation quest ending before the event. | Passed on Pixel 8 Pro, Android 16, on staging. See below. |
| Direct Calendar and Tasks | Separate consent, timed events with sync off, tasks due today/overdue/undated, completed tasks removed on refresh, independent disconnect. | Requires Google Cloud setup confirmation and Pixel consent. |
| Notification | On a real checkpoint, tray and shield use the same copy. Skip advances once. Accept returns to the launcher and awards once. Denial and revocation leave the shield usable. | Pixel run pending. |
| History and rollover | Capture a real new local day, persisted History baseline and eligible later comparison, plus actual qualifying streak coverage. | Requires real elapsed data. Start by reading the existing Calculator-only series on the original QA account. |
| Integrated build | Signed Android build and iOS counterpart pass smoke tests after shared review and conflict resolution. | Shared review and integration pending. |

### Named-event quest and cleanup

The initial private event appeared in the Google Calendar app, but the Android synced provider exposed no matching occurrence during the observed window. After its window elapsed, Google Calendar returned 404 when attempting to move it, and the bounded title lookup found no match. For the retry, a dedicated synthetic 7:24–7:34 p.m. Eastern event was inserted into the Pixel's visible synced Google calendar. Hoosh connected through Android sync and suggested “Prepare for ‘Hoosh Event Quest Pixel QA’” for 6:49–6:59 p.m., with the connected-times label. Review displayed those times. Explicit Save succeeded and the quest remained in Accepted after reopening. Render staging at `fdaf5f5` logged the quest PUT returning 200 at 6:44:10 p.m. No AI request was logged for the event suggestion.

The first deletion attempt was blocked by the device-ownership check because the signed-in account did not own the Pixel's active installation slot. The mobile quest adapter now preserves Android's explicit other-owner response so the shared delete flow can continue when the signed-in account cannot have active local rules. Unconfirmed device reads and stops still block deletion. The signed retest removed the quest without changing device ownership. Render logged DELETE 200 at 6:48:01 p.m., and the Pixel showed “No saved quests yet.” The exact synthetic provider row was removed and the matching Calendar lookup returned no live event. The second disposable Hoosh account's Calendar connection was restored to off.

### Automated checks

- Mobile typecheck, changed-file ESLint, and Git whitespace checks passed.
- All 716 mobile unit tests passed. The latest run includes a regression for Android's explicit other-owner response during quest deletion.
- The full mobile component suite passed 1,104 cases with four skips before the deletion fix. The affected normal-app and managed-quest suites passed 130 cases after that fix. An additional targeted run passed both Android plan-time-zone cases in both component projects.
- All 130 Android intervention JVM checks and eight standalone packaging checks passed. The device tests for Android's system-tray actions still require the Accessibility service and an active disposable plan.

The Pixel retained the signed deletion retest APK, verified by its on-device hash. The second disposable account was still signed in, Hoosh Accessibility was off, and the phone was restored to its one-minute screen timeout. Resume the Clock pass with the first disposable account that already has Clock selected.

### December 8 branch verification

The Android quest screen already sent `quest_minutes` and `quest_variant` to staging. The branch's local API now accepts those same bounded values and caches quest variants independently of checkpoint copy. The generated OpenAPI and TypeScript contracts match the local API. The Render deployment was used for the signed Pixel test above.

The complete workspace check passed with 716 mobile unit tests, 1,106 component tests with four skips, and 694 API tests. All 130 Android JVM checks, the UI specimen build, and the production web export passed. The persisted local PostgreSQL fixture passed 278 database cases. Six downgrade cases hit the existing personalization preservation guard, and those same six failures reproduced at the previous pushed commit `618c3f3`. The physical and shared-review items in the table remain open for release sign-off.
