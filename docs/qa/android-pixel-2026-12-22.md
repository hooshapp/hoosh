# Pixel release pass · December 22, 2026

All rows use Pixel 8 Pro, Android 16 (API 36), internal arm64 APK from `0a9f31e`, package `com.hoosh.disconnect.dev` 0.0.0 (1), unless specified. Render health returned 200 with revision `9da35d1`. Device times are Eastern. Screenshots and identities stay out of Git.

| Case | Expected | Observed | Result |
| --- | --- | --- | --- |
| 15:33 baseline | Identify old build and preserve local data | Installed Dec 11 APK hash starts 2e0dda06. Usage and Calendar granted, notifications and Hoosh Accessibility off. Timeout 600s. Home showed 0 credits, 0% health, unsynced rewards. | Recorded |
| 15:34 in-place upgrade | Signature accepted, account, grants and selection survive | Install succeeded, first install still Nov 3. Device hash matched f55fe27aa350473d8e3645073d71f6339a89d6b640c3d75696cf6269721f9cbf. Cold launch 533 ms. Same account confirmed privately, Supportive, one app, no saved draft. Calendar and notification states retained. | Pass |
| Home reward sync | Queued evidence should upload or retry | Before and after upgrade a sync warning persisted. New build identifies server upload. No queue cleared. | Open R1 |
| Home vs Figma 22:4 | Dino, wallet, savings, recommendation, streak, navigation | Structure matches. Empty values, disabled Feed and low health art reflect this account. Populated states pending. | Partial |
| History vs Figma 27:153 | Show comparison or honest missing data | Zero receipts, dashes for missing data, Next opened progress screen. Empty Before caption says “when you started” despite rolling comparison. | Open H1 |
| History period | Switching to 28 days should carry through | Progress opened Time reclaimed with Last 28 days, no invented totals. | Pass for navigation |
| Quests 27:155 and 10577:427 | Empty list and unsaved custom form | Empty list had Generate suggestions and custom action. Form matched two main card groups, time pickers, duration and repeat. Blank title kept Save disabled. Android Back returned to list. Populated example pending. | Partial |
| Settings and force-stop | Direct should survive cold launch | Changed Supportive to Direct, tapped Done, force-stopped and relaunched. Settings read Direct. | Pass |
| R1 diagnostic build 16185991 | Identify server response without exposing personal values | Temporary internal build found HTTP 409. 22 events starting at 76, no acknowledged prefix and no discards. Oldest 15 days. Temporary diagnostics removed from source. | Reproduced |

## Fixes under retest

- **R1** Android omitted the reward stream acknowledgement used by the API to resume a stream after a restore. Persist the highest acknowledged sequence with the queue. For old records recover a conservative prefix from the first retained sequence, subtracting all discards. Send it in the existing contract, without fabricating events or changing prices. 135 JVM checks passed, including legacy, discard and stale acknowledgement cases.
- **H1** The fallback comparison caption in the shared History view used the old fixed baseline. Use Previous 7 days or Previous 28 days. This affects both platforms. All 38 focused component cases passed.

## Physical retest · 15:41 onward

Same Pixel and service, local signed build from 0a9f31e with R1 and H1. Installed SHA-256 matched `33e40cc9a528a2ddd0373825573325323abb74daf975c93979eaa9272dcff329`. No diagnostic copy in this build.

| Case | Expected | Observed | Result |
| --- | --- | --- | --- |
| R1 original queue | Upload without losing evidence or duplicating credits | In-place update, warning cleared, 0 → 20 credits. Cold restart stayed at 20. No database edits. | Pass |
| Feed | Charge 10 and restore 20 | One tap gave 20% from 0%, balance 20 → 10. Restart retained 10 and 20%. | Pass |
| H1 | Empty Before uses rolling period | Previous 7 days on physical summary. 28-day label checked in components. | Pass for 7 days |
| Tone | Restore original value | Supportive read back after Done. | Pass |
| Offline cold launch | Reconnect without losing session | Disabled Wi-Fi and cellular briefly, force-stopped and launched. Offline UI dump unavailable. Restored both radios, Home returned automatically with 10 credits and 20% health. | Recovery passed, offline copy unverified |
| 15:43 uninstall and fresh install | Signed-out intro, grants reset | Approved reinstall succeeded. New first-install timestamp, Calendar and notifications both denied. No prior account shown. Cold launch 532 ms. | Pass |
| Scroll and registration entry | Scroll to unlock, Continue, Sign up | Eight rapid upward swipes led to Continue and completion, then Sign up. Visual comparison with 1:2 and 18:2 confirmed dark theme, pixel arrow, mascot and form. | Pass for entry |
| Sign-up layout | Legible provider and account links | Pixel font scale 1.15. Google label wrapped, disabled Apple button appeared and last login link sat partly below the initial viewport. Suggested fix is to hide unavailable Android providers and widen Google at increased text sizes. Preserve age, privacy and legal controls. | Open V1 |

### V1 follow-up

The Android auth form now hides Apple when Apple OAuth is disabled, and gives both primary and Google actions up to the field width at enlarged font scales. No reduction to accessible text size. All 48 focused authentication and History cases passed across Android and iOS. Physical recheck on the next APK is pending.

## Release retest checklist

- [x] Upgrade, clean install, Google signup, manual onboarding and first plan, Settings persistence, offline restart and reconnection.
- [x] Clock selection, essential-app picker exclusions, entry, pause, resume, expiry, cap, quit rewards, healthy rotation, tray delivery, saved quest suppression and synced-provider event review.
- [x] Recovery sign-in, separately authorized email account deletion and automatic device cleanup.
- [ ] Play-signed link delivery.
- [x] Dino threshold via device fixture, outside-hours entry and checkpoint, notification refusal and recovery, essential-app picker, interrupted rewards, double Feed and offline Home.
- [ ] Fresh provider generation evidence and independent original-calendar cleanup readback.
- [x] Reboot, Accessibility loss warning, email verification, owner switch, signup layout and picker grammar.
- [ ] Unplugged battery run, midnight allowance, streak and actual comparable History periods. The summary excludes today by design (services/api/app/repositories/history.py). Zero on the new account is consistent with a first-day test. Recheck two quit receipts tomorrow.
- [ ] Remaining populated and conditional Figma states, single-app plan and revised hours wording on device.

Candidate for V1 retest is .native-dev/pixel-ce9224cd/disconnect-standalone.apk, SHA-256 ce9224cd6ca6432a19c1d1392da354136516571e0b9e174de4f48c7179c5456a. Type checks passed, lint reported 18 warnings and no errors. Signed artifact inspection passed.

### A1 · Google appeared unresponsive

On the fresh-install build 33e40cc9 the tester reported that Google did not work. The Pixel showed an unchecked age box and a validation message below the provider buttons at y=2773, partially outside the usable viewport. The app correctly stopped before OAuth. Moved that error next to the checkbox for both registration methods and retained the adult confirmation. All ten focused auth cases passed including rejection before OAuth and clearing the warning on check. The preceding V1 build passed 785 unit and 1,235 component cases with five platform skips.

Latest signed candidate for A1 and V1 is .native-dev/pixel-3c63320d/disconnect-standalone.apk, SHA-256 3c63320d8d6921a163e79817b641e9a9c5ca89c112346b166d6961e030431857. Mobile types and changed-file lint passed.

### Onboarding · 33e40cc9

- Google sign-in after the tester confirmed age opened step 1 of 7. Verified on Pixel. This does not cover email signup or recovery.
- Compared with 27:113. Avatar grid, progress and primary action matched. The current flow requires a choice, unlike the optional Figma copy and Skip action. Selected Other and age 25 for this disposable test profile.
- Step 3 Choose apps opened Android Usage access with no previous grant, as expected.
- OS usage access verified as allowed. Search for Clock returned two results. Chose only Clock, confirmed one selection. Fixed “1 apps” in the shared questionnaire source, 30 questionnaire checks passed. Device recheck pending.
- Reading and Music appeared in the suggested plan. Switched to manual, Mon–Fri 09:00–22:00, one session of five minutes. Save reached Preferences reviewed, Usage allowed, one app saved. With protection off the review displayed the disclosure before sending the tester to Accessibility.

### First plan and session · 33e40cc9

| Case | Expected | Observed | Result |
| --- | --- | --- | --- |
| Apply without separate timezone edit | Local zone and first plan accepted | Manual review showed America/New_York, 1 × 5 minutes Mon–Fri, one app. Apply confirmed seven periods, active. Finish setup reached congratulations and Home. | Pass |
| Home initial | No prior wallet leak | New account 0 credits, 50% health. AI switch initially off. Notification permission allowed in system prompt, app On. AI enabled after approval and checked true. | Pass |
| Entry shield vs 10967:327 | Pause Clock with goal and choices | First UI automation capture interrupted overlay. Reopened without accessibility-based inspection. Clock paused, Reading, 0/1, Quit Now +5, Open anyway. Matched frame hierarchy. | Pass on re-entry |
| Quit | Home and one credit award | Launcher foreground, wallet 0 → 5, no session used. | Pass |
| Pause | Release Settings and retain active minutes | Clock opened 15:56:35, left at 15:56:45. System Settings accessible. Returned at 15:56:54. Resume showed 4:50 and 1/1. | Pass |
| Active minute 1 | At 60 seconds show first nudge and tray entry | Resumed 15:57:14. Overlay 15:58:05 after ~10s used before pause. NotificationRecord present, 4 min left. “Set your book or reading material within easy reach.” is absent from local templates. Skip cleared overlay and tray. | Pass |
| Nudge visual 10967:573 | Top card with Dino, credits, words and actions | Header, artwork, +30, Skip and Accept present. Android uses text actions without the Figma action icons and omits the lock promise. No false lock claim should be added. | Partial |
| Active minute 3 | Distinct card and notification | 16:00:05, 2 min left, “Choose a clear stopping point…” and +30. System timeout notification also visible. After Skip, resume screen showed 1:54 left. Resumed at 16:01:10. Cause of extra pause unconfirmed. | Timing passed, interruption needs retest |
| Active minute 4 | 1 min left, third distinct message, no Dino at healthy level | 16:02:05, tray and overlay with quest wording and +30. Skip 16:02:19 returned to Clock. Three different prompts, including a local quest template. No Dino-specific prompt at 50% initial health. | Pass for healthy rotation, low-health branch pending |
| Expiry and cap | Shield at five active minutes, no further access | Overlay monitor detected 16:03:05 exactly 60s after third checkpoint. On inspection after dismissing system shade, Clock showed daily limit reached, 1/1 and only Quit Now. Quit returned to launcher, re-entry blocked again. Home 25 credits (5 + 20), health 45%. | Pass |
| Generated quest vs 27:155 | Rotate ideas and exclude accepted titles | Read one page (Reading) → Listen to one song (Music), with activity labels matching the AI path. Saved one-time Music quest with no protection. Returning showed both saved and suggested copies. Regenerating gave Read a few pages with local fallback label. Additional requests did not resuggest the saved title. Matches warm badge cards and bottom nav, generated review action replaces template actions. | Q1 stale card |
| Calendar sync | Disclosure and opt-in before use | Accepted disclosure, Android permission granted and Settings connected. Generated cards showed checked against connected timed events. Private 17:00 Google event absent from device provider even after Calendar Refresh. Connector delete returned 404 and subsequent bounded search found no event. | Sync unverified |

### Signed retest · 18f008a8

Same Pixel, package and version. In-place installation and installed SHA-256 matched `18f008a88c30b3568d4fc300038e74262c5126c06482a0a6afbcbddc99fdfe68`. Home kept 25 credits and 45% health. Includes R1, H1, V1, A1, onboarding grammar and Q1.

- **Q1 fixed on device.** The shared Quests tab stayed mounted while the editor saved. It now compares the pending title with the refreshed saved list using the generation filter’s normalization. Cancellation keeps an unsaved suggestion. All 16 generator cases passed. On Pixel, reviewed Read one page, saved, backed out and saw only the two accepted records and the unrelated template. No repeated review card.
- **Calendar cleanup correction.** The current connector identity differs from the original organizer. Its empty search cannot verify removal. Querying the original calendar failed. Asked tester to check the original account. No unrelated events changed.

- Regeneration after save produced Practice one passage slowly, then Clap a rhythm from a favorite song, neither saved title. These showed the local suggestion label. Generated copy and local variants both appeared during the pass. No new provider-log or model attribution.
- Tester also could not see the cloud event. With no match on the device, inserted the approved private no-guest event into the matching Android Google calendar for 17:00–17:15. The card said “Prepare for ‘Hoosh Calendar QA Dec22’” and Review offered 16:17–16:27. Discarded the draft and deleted only the matching row by ID, calendar, title and time. Android returned deleted=1. Device provider passed, cloud propagation unconfirmed.
- Picker control search returned Clock. Exact Phone, Settings, Pixel Launcher and Hoosh entries absent. Cancelled without saving. Calendar disconnected, session notifications Off, AI switch false. READ_CALENDAR and POST_NOTIFICATIONS both verified denied.
- After revoking permissions, force-stop and relaunch retained 25 credits / 45%. Accessibility was no longer enabled. Home warned “Your weekly plan is paused” and offered Review app protection. Clock opened unrestricted. Correct warning, no silent restoration. Cannot attribute loss to force-stop alone in this combined run.
- Automated checks on Q1: 786 unit, 1,235 component passes, five skipped. Typecheck passed. Lint 18 warnings, zero errors.

### Reboot checkpoint

At 16:16 after the tester re-enabled protection, Clock showed the enforced 1/1 daily limit before reboot. Reboot issued with permission. The check required opening Clock before Hoosh after first unlock. Charging during this pass prevents a meaningful battery discharge result. Temporary AI, notifications and Calendar were off before reboot. Plan cleanup is recorded below.

**Pass at 16:18.** Uptime 72s, unlocked on launcher, service enabled. Opened Clock before Hoosh. Immediate daily-limit shield showed 1/1, Quit Now only, generic “what matters to you” fallback instead of Reading. First Home read during reconnect showed unavailable, not a fabricated zero. Settings → App usage access → Stop weekly plan confirmed Protection inactive and retained allowance history. Clock opened normally. AI false, notifications Off and Android calendar sync disconnected. A second force-stop with no permission changes removed Hoosh from enabled Accessibility services. Cold launch retained 25 credits and 45% health. No other service changed.

**V1 and A1 passed at 16:20.** Signed out after stopping the plan. Login → Sign up → Continue with Google with the box unchecked kept the form open and showed the warning directly under the checkbox. At 1.15 font scale Google fits one line, unavailable Apple absent and login link fully visible. No password or email entered during this check.

### Second account · 18f008a8

- Tester confirmed email verification on the Pixel and the app showed onboarding step 1 of 7. This covers the internal build only. No emailed URL inspected.
- At step 3 the app required Confirm device account and explicitly stopped prior rules. Picker began with 0 selected. Chose Calculator. “1 app selected to target on this device” confirmed the questionnaire grammar fix.
- Selected Walking. The suggested plan showed “all 1 selected apps” (O2). Corrected the single-app plan title, usage basis and budget description in source. Skipped plan. Home showed 0 credits and 50%, Quests showed Walking and no saved entries, notifications Off. No first account wallet, Clock selection or saved quest appeared.
- Signed out and opened Forgot password. Tester handles reset and new credentials.

### Latest standalone · 577123c0

O2 measured plan fixed for one app. The two-app case retains its shared-budget copy. 16 focused component checks passed. Full rerun 786 unit and 1,237 component passes, five skips, typecheck and lint exit 0 with 18 warnings. Internal APK SHA-256 `577123c04454d6e46612c3d8915477207c2f843afba66cebd367125032538f91`. Signature and packaging checks passed. Kept 18f008a8 installed during password recovery.

### Recovery and deletion · 18f008a8

Tester reported a successful password change and login. ADB subsequently showed the reset request form, not Home. Returned to login and requested a fresh sign-in before any destructive action. No credentials, links or email addresses stored.

- **Recovery sign-in passed.** Tester signed back in with the new password. Physical Home showed 0 credits / 50% and Quests showed Walking with no saved records. Settings confirmed Walking and the only checked app was Calculator. Link handling itself was tester-observed.
- **Deletion and cleanup passed on device.** Explicit approval was limited to this new email account. Verified the above markers and the confirmation dialog, then permanently deleted it via Settings. “Your Hoosh account has been deleted” appeared on Login. Force-stop and relaunch stayed signed out with no manual retry or prior data visible. No separate database audit or Google identity deletion.
- **Calendar follow-up.** A later device query showed both the original cloud event (provider sync ID matched the connector ID exactly) and the reappearing device fixture. Removed both using only the two known IDs, matching calendar, exact title, start and end. Both returned deleted=1. Requested Google Calendar refresh.

### End state

- Installed 577123c0 in place after deletion. Device APK SHA-256 matched the full build hash above. Login visible, no prior session. The final wording change was verified by component tests, not by repeating onboarding on 577123c0.
- Temporary protection stopped. Hoosh Accessibility off, notification and calendar permissions denied, user-set flags cleared, AI and synced calendar toggles off. No second-account protection was installed. Google QA account retained its two unprotected saved suggestions and test wallet. Only the new email QA account was deleted.
- Both Calendar rows remained marked deleted with pending sync (dirty=1) after refresh. Do not count cloud deletion as verified until the original calendar confirms it. No credentials or account addresses included.

### Evening follow-up · 577123c0

Pixel 8 Pro Android 16, existing installed SHA-256 reverified at 21:12 Eastern. Started signed out. Hoosh Accessibility and notification permission off, Wi-Fi and mobile data on. No Figma pass in this round.

| Case | Expected | Observed | Result |
| --- | --- | --- | --- |
| Native controller checks | Production engine and leases work under Android ART | Ran 135 cases on JVM then built DEX with Android SDK D8, ran the same 135 on the Pixel via app_process, removed test archive. Includes before-hours, unselected day, health rotation, permission exclusions, reward acknowledgement and owner isolation. Synthetic engine state, no UI. | Pass for controllers |
| 25/26 health flag | Home sends true at 0 and 25, false at 26 and 100 | Added controlled wallet cases to rewards-home.test.tsx. All 20 focused Android/iOS component checks passed. ART controller also checked low → Dino and healthy → Goal with stable slots. | Pass in separate layers |
| Reward replay | Same feed or event must not pay twice | Local disposable PostgreSQL reward suite passed all 33, including feed replay and native batch retries. Test containers stopped. | Pass for DB |
| Render correlation | Confirm AI path and distinguish fresh from cached | 24-hour Render service logs: Dec 22 Reading Supportive nudge 15:51:43, Reading 15-minute quest variant 0 15:55:07, Music variant 0 16:04:57, variants 1 and 2 subsequently. HTTP 200. No matching api.openai.com or gpt-6-luna logs. Route can also return null with 200. | Requests confirmed, fresh provider generation unverified |
| Picker exclusions | Essential apps cannot be selected | Disposable Google account started onboarding. No exact Phone entry, no Settings, Pixel Launcher, Personal Safety, Emergency, Permission Controller or Package Installer search results. Verified each query. Resolved default handler packages without placing calls. Chose Clock only. | Pass for picker |
| Notification refusal | Permission denied, Settings Off | Initial 0 credits / 50% health. Denied Android POST_NOTIFICATIONS via OS prompt. User-set denied flag and “Off · tap to enable” verified. | Pass |
| After-hours entry | All-day entry pause on active plan | Applied Mon–Fri 09:00–17:21 New York, 2 × 5 min, Tuesday evening ~21:22. Clock showed 0/2 with Quit and Open anyway despite notification denial. | Pass |
| After-hours checkpoint | Compare with onboarding promise of active hours only | Opened Clock 21:22:51. 21:23:54 Reading nudge, four minutes left, +30, no system notification. All-day entry works. Mid-session overlay contradicts the manual editor text. | Reproduced |
| Offline acceptance | Queue and pay once | Verified no active network before Accept. Returned to Hoosh quest review, restored both radios, Back to Home 30 credits / 45% (one five-minute session). | Pass |
| Permission recovery | Retry after refusal | Tapped enable again, Android offered Allow. Granted, OS true and app On. Disabled app option again. | Pass |
| Double Feed | Charge only one in-flight action | Two consecutive input taps on Feed at 30 / 45%. Balance 20 / 50%, unchanged on background/foreground. Feed amount equals configured session minutes per rewards.py. | Pass |
| Offline Home | No fabricated balance or Feed | No default network. Unavailable wallet, disabled Feed and “Connect to verify credits and Dino health.” Reconnected Wi-Fi and mobile data. 20 / 50% returned. | Pass |

### Dino boundary and iOS parity · evening result

- **Physical diagnostic passed.** Temporary signed APK SHA-256 `32f986b1931b7156d03d3a1085764bb771ecc716712e2c5e0899b99d0d0ff70c`. At 21:29:57 the Pixel ran controlled health inputs through the Home eligibility expression, actual bridge, lease and native session rotation with a fixed seed and future warning time. Both 0 and 25 returned GOAL / QUEST / DINO. Both 26 and 100 returned GOAL / QUEST / GOAL. These are device logic checks, not four timed UI sessions or a server wallet mutation. Restored original sources, compared both files byte for byte and reinstalled 577123c0.
- **Outside hours matched iOS.** Fetched origin/anisha/ai-nudge-copy at 9da35d1. ProtectionRuntimePlanner.swift creates daily entry reasons. ProtectionSessions.swift and ProtectionNativeDriver.swift use the entry end and register session thresholds. ProtectionNativeEngine.usage checks a live grant and elapsed usage, without a second hours gate. Ishmum requested parity. Kept Android timing, corrected Android-only Active Hours and protection review copy. The iOS manual editor retains its conflicting sentence for Anisha to review. No shared contract or backend change.
- **Cleanup.** Stopped weekly plan, rechecked Protection inactive and opened Clock normally. Verified no tray entry. Hoosh Accessibility off, Calendar and notifications denied, Wi-Fi and mobile data enabled, timeout unchanged. Both event rows now absent on Android. Original cloud calendar could not be queried independently. New disposable account remains signed in with Clock, Reading, a stopped schedule, 20 credits and 50% health.
- **Final signed build.** Installed SHA-256 `599105c6db329c9b51bbea0663a254a93c4b53e160bb31af89f22a0aa5c03394` matched disk. Cold launch returned to Home with the same wallet. Onboarding text checked in components, not revisited on this already-onboarded account. Full checks passed with 786 unit and 1,245 component tests, five skips. Typecheck and lint exit 0, 18 warnings. The behavioral runs above used 577123c0 except where noted.

## Focused Figma pass · 21:43–21:58 Eastern

Pixel 8 Pro, Android 16, 1.15 font scale, three-button navigation. Same signed internal package and working tree based on `0a9f31e`. Compared 16 signed-in screen states to the primary designs. See [frontend findings 33–41 and 31 follow-up](../../frontend_edit.md). Temporary screenshots stay outside source control.

| Build (SHA-256 prefix) | Expected | Observed | Result |
| --- | --- | --- | --- |
| 599105c6 | Review primary routes before edits | Home had no path from the savings card, streak showed a dash, History arrows floated, Reading lost its label, untouched proposals asked to discard, native chooser used generic gray controls. | Findings recorded |
| a1260ac0 | History can open with no data. An untouched template closes freely and an edit needs confirmation. | Arrow opened summary and Next opened progress. Both Next centers were at y=2440. Reading badge visible. Back returned to list. After a temporary title edit, Keep editing returned to editor and Discard exited without saving. | Pass |
| 253fa983 | Explain unavailable streak and how to enable collection | Home showed the waiting message. History displayed the Settings path with empty measurements. | Pass |
| be313211 | Native search, zero results and cancellation retain saved selection | Keyboard open, Clock returned two matches and one check. Unchecking changed count to zero. A nonsense suffix showed No matches. Cancel returned to one selected app. Primary action and both secondary controls stayed visible. | Pass |
| be313211 | Confirm final app, navigation, destination and proposal state | Verified Settings exposes History settings. Home still showed 20 credits and 50% health. Savings opened History, Next opened progress. Reading label and clean Back reconfirmed. Returned to Home. | Pass |

Installed file and local internal APK matched SHA-256 `be3132115f15bfcbd459e09dc1763f56e3b292e54670d104488eec55250069f7`. The standalone build passed packaging and signature checks. The final native picker change compiled after the JS run. The first test run misplaced a mock in a neighboring test. Corrected the fixture and reran all workspaces. 786 unit and 1,249 component tests passed with 5 skipped. Typecheck passed, lint returned 18 warnings and no errors, 11 standalone checks passed, and git diff whitespace validation passed.

No plan restart, account switch, permission grant, or saved app change during this audit. Live overlay marks, TalkBack, compact and maximum-text layouts, populated multiweek states and a fresh onboarding replay remain unverified on this build. Shared React Native visual changes still need an iPhone smoke test.

## Remaining visual checks · December 22, 22:03–22:30 Eastern

Same Pixel 8 Pro, Android 16, internal signed arm64 builds from the working tree at 0a9f31e. This was a fresh account on an existing installation. No app data reset. Build prefixes identify which version actually ran each case.

| Build | Expected | Observed | Result |
| --- | --- | --- | --- |
| be313211 | Compact display and 2.0 text simulation should keep the system usable | ADB size 960×1800 and font scale 2.0 triggered two Android System UI crashes at 22:03:55 and 22:04:15 in the display rotation path. Black screen persisted after resetting size and scale. Reboot approved and performed. User confirmed screen restored. | Aborted. Do not repeat display overrides on this Pixel. Use a simulator or dedicated small device. |
| be313211 | Restore phone and application state | After reboot, physical 1344×2992 with no override, 480 dpi, font 1.15, brightness 13, timeout 600000 ms, 20 credits and 50% Dino. | Pass for restoration |
| be313211 | Check native nudge hierarchy and actions | After enabling only Hoosh protection, reapplied existing Clock plan. Entry 1/2. Opened at 22:12:21, captured at 22:13:25 with 4 min left, clear × Skip and ✓ Accept. Resumed at 3:35 remaining. Skip dismissed to Clock. Code explicitly sets plain descriptions. UI Automator interrupted the overlay and the window dump showed two buttons but no text. No spoken test by request. | Visual pass, runtime labels unverified |
| be313211 | Clean up plan | Stop confirmed. Accessibility off and list null. Prior QA account 20 credits, 45% health, 2/2 sessions used. No new AI, Calendar or notification opt-ins. | Pass |
| a09b89d3 | New account reaches first question | Login and signup actions fit, user completed signup, first question observed. Other avatar, age 24 looked selected but needed confirmation. | Found 44 |
| 9fe53127 | Return to question and finish preference flow | In-place upgrade resumed age. Tap on highlighted 24 enabled Next. Confirmed device transfer from stopped disposable plan. Selected Clock, Reading and Music. Reviewed real loading and suggested plan, manual days, hours, sessions and app expansion. | Pass with 45–47 |
| 95360945 / 6d1cfd70 | Saved app count singular and system controls clear | Single-app fallback title confirmed. First inset fix exposed top bar overlap while scrolling. Retest on 6d1cfd70 kept both bars clear and Save reachable. | Pass for scroll and title |
| 6d1cfd70 | Finish without granting optional protection | Saved the suggested plan. Usage access allowed, protection disabled, review action disabled. Finish for now showed step 7 with pending setup message. Let’s start reached Home. | Pass with 48 |
| 717d7876 | Final build preserves account and tabs | Confirmed Settings age 24, Other, one app, Reading and Music, 09:00–22:00 and two 15-minute sessions. Quests had no inherited saves. Empty History gave opt-in guidance. Returned to Home with zero credits, protection off. | Pass for final smoke test |

Installed and local SHA-256 `717d7876fff13cb3584b110c74693daf63946d71773a733f180de94af24997fa`. Final workspaces passed 786 unit and 1,257 component tests across Android/iOS projects, 5 skipped. Typecheck and lint exited 0 with 18 warnings. Standalone 11/11. The local visual preview built successfully. See [findings 42–48](../../frontend_edit.md).

**Separate preview evidence.** Chrome rendered 320 and 393 px sample dashboards, seven-day streak, populated History summary, progress and reduction, loading, completion and manual plan panels. Doubled CSS text on Home, Quests, History and Settings. Rechecked the compact tone row after stacking. These are synthetic UI states, not proof of device font scaling, accrual or midnight reset. No Xcode or simctl on this Mac, so iOS coverage is component-only. One-time device claim contrast, loading singular and final review status bar need another fresh-account run to confirm visually. Real History/streak timing, a compact Android device at maximum text and iPhone smoke remain open.

### Shared AI service follow-up

- Android fixes and Pixel evidence pushed as `5982b6f`. Render’s dashboard and the live health response both reported `9da35d1`. The API application source and focused tests matched that deployment. The dashboard showed `OPENAI_NUDGE_MODEL=gpt-6-luna`, no request or generation limit overrides and no linked environment group. No deployment or credential changes were made.
- Both nudge and quest requests use the same authenticated endpoint, model, cache and allowance. Each worker permits 30 requests per account per fixed minute and three simultaneous generations. A cache miss consumes one of 300 attempts per fixed 86,400-second window, including provider failures. The success cache holds up to 1,536 entries keyed by UTC date and bounded options. Provider failures trigger a five-minute cooldown for that choice. Restarts reset these in-memory controls and multiple workers have separate allowances.
- 21 tests passed in `tests/api/test_generation_limits.py` and `tests/api/test_recommendations.py`. An additional local check with a mock provider exercised the default limits, confirmed a cached nudge still worked at the ceiling, a new quest returned null, and generation resumed after rollover. No attempt was made to exhaust the shared service. This bounds call counts per worker. Dollar spending and alerts require separate evidence from the OpenAI project.
- The service logs contained HTTP 200 responses without provider or cache markers. For a live check, use a disposable authenticated session, request the same Reading / Playful nudge twice and repeat with a 20-minute quest, variant 3. Require non-null schema-valid responses and matching pairs. Record duration and revision only. Identical fast repeats support cache reuse. Exact provider billing requires provider-side evidence.
