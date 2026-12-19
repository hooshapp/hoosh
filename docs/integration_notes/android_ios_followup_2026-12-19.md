# Hoosh iOS changes to review before Android integration

December 19, 2026 · iOS build 38 · Documentation only

Android transfer is on hold pending testing. Compare the Android branch and shared code first. The checklist combines observed iOS behavior and requested outcomes still needing verification. No Android passes are implied. Keep platform permission, blocking, background execution and notification code native to each platform.

## Screen Time and History

Verified in iOS source under apps/mobile, from src/features/history/ios-usage-comparison.tsx through modules/hoosh-screen-time/ios/UsageBaselineReport.swift to ios/Disconnect/TotalActivityReport.swift.

- Home uses the weekly comparison. History opens on weekly and retains the chosen period across its three pages. Use the signed-in owner's current saved app list for both windows. A selection change can alter historical comparisons. Refresh after saves, account changes, foregrounding and local midnight. Never turn an empty selection or permission failure into whole-device usage.
- Sum the selected apps' activity in seconds across the full local day, including outside scheduled blocking hours. Exclude unrelated apps, standalone website activity and duplicate records. Keep raw usage local. Do not substitute session timers, credits or turn-offs.
- Compare the last 7 complete local calendar days with the preceding 7, or 28 with the preceding 28. Exclude today. Use calendar boundaries across daylight saving changes. Reject incomplete or invalid days. A reported zero is valid. Missing data is unknown.
- Time saved equals previous seconds minus recent seconds. For two complete periods with positive previous usage, fill one of ten circles per full 10% saved, capped at ten. Use unrounded seconds. Increased, unchanged and under 10% reductions fill none. A 9% drop can still represent time saved. Project positive savings as seconds saved divided by period days times 365, labeled illustrative.
- Keep ten neutral circles during loading and unavailable comparisons. Suppress the numeric legend and projection when unknown. Never store that state as a measured zero. Keep retry available on slow loads and ignore stale responses after navigation. Preserve the smaller weekly-only fallback.
- On Dec 19 the iPhone returned 28 recent days and only one earlier day before filtering, with the oldest day 29 days back. Weekly data covered both weeks. This does not establish a universal retention limit. Keep 28 vs 28. Measure Android availability independently.

### Required device tests

1. Select A only. Compare a known completed day with independent foreground usage for A and an unrelated app B. Verify B contributes nothing. Add B and verify both periods use A+B, then remove B. Check empty selection, permission revocation and account switch.
2. With a 100-minute baseline, test recent totals of 110, 100, 91, 90, 81, 80 and 0 minutes. Expect 0, 0, 0, 1, 1, 2 and 10 filled. Test zero baseline and 28 vs 1 separately. Confirm no fabricated percentage. Test midnight rollover, DST, rapid tab switching, slow reads and retry.
3. Record build, device, period, aggregate day counts before and after filtering, and expected versus observed circles. Avoid logging app identities, event titles or account details.

## Other changes and regression tests before porting

- Settings and protection. Show saved apps in the styled picker. Apply the saved plan through Settings without a second routine setup screen. Verify actual blocking from the launcher during scheduled hours. Recheck permission and ownership on sign-in. Never expose another account's choices or silently reset protection. Show actionable errors without routine success banners.
- Sessions. Count selected-app use only. Leave a five-minute session after four minutes and resume the remaining minute. Require the branded session-ended blocker at expiry while still in the app, before any next session or nudge. Repeat with an uninterrupted session, a +30 pause, process restart and other durations. A pause retains remaining time. Cancel stale notifications and prevent double rewards.
- Nudges. Verify timing for every supported duration against the tested iOS schedule. Rotate useful, complete prompts without consecutive repeats. Example — “Ready to work out? Put your shoes on now.” Check collapsed banners at large text sizes, countdown, credit action and expanded quest action. No nudges during unrelated app use.
- Connected sources. Verify explicit Google account authorization and refresh, independent of phone defaults. Check active and upcoming timed events against reminder and activity suggestions. Test edits, deletion, completion, rescheduling, disconnect, expired access and account changes. Refresh queued content and exclude stale items. Use supported Android equivalents for Apple-only sources.
- Quests. Save from an expanded nudge and return to Home only on success. Preserve edits on failure. Stress repeated generation beyond ten attempts, duplicate responses, offline recovery and service limits. Verify completion credits once.
- Dino and streaks. Deduct health once per qualifying session across exit, resume and retry. Verify balances and Feed against the authoritative wallet. Avoid repetitive health and feeding messages. Test covered day close, missing coverage, exhaustion, duplicate events and delayed reward sync against services/api/tests/db/test_rewards.py. A gap must not invent a streak or reset a valid one. Verify account isolation and offline replay.

## Reopening after inactivity (iOS source after build 38)

Test slow identity and settings reads after backgrounding. Keep a visible loading indicator during verification and active credential recovery. The iOS change permits up to four attempts on timeouts for those two read queries only. Test two timeouts followed by success, exhausted retries, deliberate recovery for paused authentication, offline launch and switching accounts mid-request. Never show another user's data, bypass setup verification or replay writes. Simulated timeout recovery passed on iOS. A real idle-server launch still needs verification. Android behavior remains unchanged.

## Build 39 candidate – nudge quest follow-up

Hold Android integration and phone rollout until migration 20261219_0012 and the matching API are deployed and tested. Preserve the 30-credit accepted pause. The five-minute quick quest uses the original encounter ID for start and completion receipts. Only explicit confirmation after the timer earns another 35, once. Regular confirmed quest occurrences retain 50. Scheduling, dismissing and viewing a reminder give no completion credit. Test duplicate confirmations, another account, sync failures, and server time checks.

On iOS, saving from the nudge editor schedules the next occurrence locally. At selected-app checkpoints, dated priority items go first, then a due saved quest once per session, then the regular shuffle. Test 15 minutes before start, during, missed within 24 hours of end, edit, delete, and completion. The expired shield offers Start next session only if budget remains. Test accepting with one minute left, resuming, and exhausting the last minute.
