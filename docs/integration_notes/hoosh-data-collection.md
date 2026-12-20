# Hoosh data collection on iOS and Android

The shared mobile app saves account data through the authenticated API. Use the Supabase account UUID to join account records. Keep platform-specific source and coverage fields when comparing behavior across devices.

| Section | Current record and device scope | Remaining work |
| --- | --- | --- |
| Account and setup | Managed auth, profiles, and revisioned settings on both platforms. Settings store age, avatar choice, activities, nudge tone, plan, and questionnaire stage. | Add persisted questionnaire version, last answered step, and a dedicated completion timestamp. |
| Scrolling habits | Migration 20261205_0011 reserves three optional fields. The app does not prompt for or submit these answers. | Storage only. Existing values are preserved. |
| Protection and sessions | The account keeps the schedule and allowance. Native stores keep the selected apps and enforcement state. Shared rewards sync records reported opens, allowance and day events, and quit actions where emitted. | Add a normalized lifecycle stream covering apply outcome, session start, resume, early quit, and expiry. Verify emits on both devices. |
| Nudges and connections | Native integrations provide calendar and task context. Reward events cover qualifying notification actions where emitted. | Record provider and permission state, sync outcomes, nudge category, tone, scheduling, supported delivery evidence, and model or fallback status. |
| Quests | Shared quest definitions, schedule revisions, occurrence outcomes, and recommendation decisions. | Fill in suggestion origin, generation, dismissal, and edit coverage across entry points. |
| Dino, credits, and streaks | Shared reward wallets and entries hold balances, health, streak state, earning and spending records, and native sequence information for deduplication. | Verify parity of native event sources. |
| History and time saved | Android can sync measured daily summaries with coverage. iOS Screen Time calculations stay within the Apple report extension. | Verify coverage on devices and add a separate measure for unused session time at an early quit. |
| Feedback and research | The original Swift Firestore code had separate feedback and opt-in collections. | Add shared feedback and research consent flows with separate ownership and retention rules. |

## Collection boundaries

Keep Google credentials, Screen Time selection tokens, raw calendar and task titles, reminder text, and raw AI prompts out of analytics. Treat the scrolling reflections as account settings. Use synthetic answers for QA and keep the text out of logs and analytics exports.

## Cross-device checks

1. Complete onboarding on each platform and verify the original questions lead to plan review.
2. Sign in to an existing completed account and verify it goes to Home.
3. Confirm regular onboarding and Settings saves leave any existing scrolling reflection values intact.
