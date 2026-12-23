# Android Play Store Release Blockers

[December 22 implementation checklist and outstanding release evidence](android_release_work.md)

**Date:** 2026-12-19

**Scope:** Android / Google Play Store release readiness (baseline: `ishmum/android-shield-qa` at `775bbc7` + uncommitted working tree; compared against `origin/anisha/ai-nudge-copy` at `04e6159`). iOS-only work and non-blocking cleanup are excluded.

---

## Implementation progress

Follow the [verified release review](android_release_blockers_review.md#implementation-tracker--local-integration-branch) for the working order and test evidence. Original issue numbers below remain unchanged.

- [x] Implemented locally · review step 1 — essential phone access and accurate disclosures
- [x] Implemented locally · review step 2 — rewards, Dino Feed and streaks
- [x] Implemented locally · review steps 3–8 — [release work, issue-by-issue outcomes and builds](android_release_work.md#original-audit-crosswalk)
- [x] Prepared [packaging, service checks and Play review materials](runbooks/android-play.md)
- [x] Merged iOS automatic device cleanup through `8510a4c` and retained Android owner erasure.
- [x] Matched the Render and Supabase production targets, confirmed the deletion variables, and saved the Play redirect in Supabase.
- [x] Pushed the Android work and deployed the [isolated public routes](runbooks/hosted-api.md#android-app-links) to Render at `0780d5a`. All three missing paths returned 200.
- [ ] Publish the permanent Play application ID and app signing SHA-256 after Play enrollment. The empty association currently grants no app access.
- [x] Fixed the eight consent-related tests, passed all three CI jobs, verified production grants and migration head, and signed the [internal Android APK](android_release_work.md#completed-android-checks) from `0a9f31e`.
- [ ] Joint physical QA, shared deployment checks and Play sign-off remain open.

## P0 — Hard Google Play Submission, Approval & User-Safety Blockers

*These will either block uploading to Play Console, cause Play Review rejection, or lock users out of critical phone functions.*

1. **Users can block Phone/Emergency Dialer, Android Settings, and their Home Launcher**
   - [LauncherAppCatalog.kt](../apps/mobile/modules/hoosh-usage/android/src/main/java/expo/modules/hooshusage/LauncherAppCatalog.kt#L39-L55) allows selecting *any* launcher-resolvable app except Hoosh itself, and [InterventionAccessibilityService.kt](../apps/mobile/modules/hoosh-usage/android/src/main/java/expo/modules/hooshusage/InterventionAccessibilityService.kt#L67-L100) only exempts `com.android.systemui` and Hoosh’s `MainActivity`.
   - **Three critical failure modes** once daily sessions hit the cap (where the shield offers *only* **Quit Now**):
     - **Phone / Dialer**: Full-screen `TYPE_ACCESSIBILITY_OVERLAY` can block placing calls (including emergency dialing via the dialer app)—both a real safety hazard and an instant Play policy rejection.
     - **System Settings (`com.android.settings`)**: Users can lock themselves out of Android Settings and be unable to disable Hoosh’s Accessibility service.
     - **Home Launchers**: Many launchers (Nova, Niagara, Lawnchair, Microsoft Launcher) expose a `CATEGORY_LAUNCHER` icon; selecting one causes an **infinite shield loop** because tapping *Quit Now* sends the user straight back to the blocked launcher.
   - **Fix**: Exclude `com.android.settings`, default/system dialer & telecom packages (`Intent.ACTION_DIAL` / `TelecomManager.defaultDialerPackage`), and all `CATEGORY_HOME` launcher packages in both `LauncherAppCatalog` and `InterventionAccessibilityService`.

2. **Dev-only package ID, custom URL scheme, version `0.0.0`, and no Play AAB / upload-keystore build**
   - `applicationId` is still `com.hoosh.disconnect.dev` (`versionCode 1`, `versionName "0.0.0"`) across [app.config.ts](../apps/mobile/app.config.ts#L6-L18), [build.gradle](../apps/mobile/android/app/build.gradle#L90-L101), and [android-standalone.mjs](../scripts/android-standalone.mjs#L32). Google Play locks `applicationId` permanently on first upload.
   - Auth callbacks are hardcoded to `disconnect-dev://auth/callback` in [app.config.ts](../apps/mobile/app.config.ts#L10), [AndroidManifest.xml](../apps/mobile/android/app/src/main/AndroidManifest.xml#L32), [auth/config.ts](../apps/mobile/src/infrastructure/auth/config.ts#L25), and [link-flow.ts](../apps/mobile/src/features/auth/link-flow.ts#L31).
   - Google Play rejects APKs and debug certificates for new apps. Currently [build.gradle](../apps/mobile/android/app/build.gradle#L121) has `release.signingConfig null` and [android-standalone.mjs](../scripts/android-standalone.mjs#L254-L287) builds an APK signed with `~/.android/debug.keystore`. You need a `:app:bundleRelease` (`.aab`) build signed with a production upload keystore and Play App Signing enabled.

3. **Missing in-app Privacy Policy link + Play Console `AccessibilityService` review requirements**
   - There is **no Privacy Policy link anywhere in the app** (Auth, Onboarding, Settings, or permission disclosures). Google Play requires a live Privacy Policy link **both inside the app and on the store listing**, especially when declaring `BIND_ACCESSIBILITY_SERVICE`, `PACKAGE_USAGE_STATS`, `READ_CALENDAR`, and user accounts (covering Supabase, Render, OpenAI, usage data, and Google Calendar/Tasks).
   - Your pre-Settings dialog in [InterventionRuntime.kt](../apps/mobile/modules/hoosh-usage/android/src/main/java/expo/modules/hooshusage/InterventionRuntime.kt#L112-L115) and `android:isAccessibilityTool="false"` ([hoosh_intervention_accessibility.xml](../apps/mobile/modules/hoosh-usage/android/src/main/res/xml/hoosh_intervention_accessibility.xml#L7)) are well structured, **but**:
     - Change `"Android Accessibility access"` to explicitly name the **"Android AccessibilityService API"** (checked verbatim by Play reviewers).
     - Record the mandatory **Play Console Accessibility declaration video** demonstrating the in-app prominent disclosure appearing *before* Android Settings opens and showing the pause overlay in action.

4. **Deploy Account Deletion + Live Public Web Deletion URL (`GET /delete-account`)**
   - `DELETE /v1/account` and `GET /delete-account` ([account.py](../services/api/app/api/v1/account.py)) are still uncommitted and undeployed, and `SUPABASE_DELETION_SECRET` + `DELETION_SUPPORT_EMAIL` (backed by a real monitored inbox) are not configured on the hosted API.
   - Play Console Data Safety **requires** a live, publicly accessible HTTPS deletion request URL for any app with account creation, and reviewers test both the web link and in-app deletion. Verify one live disposable-account deletion end-to-end against Supabase (`apikey: sb_secret_...` on `DELETE /auth/v1/admin/users/{id}`) once deployed.

---

## P1 — Critical Production & External-User Blockers

*The app could build, but real Play Store users will hit broken features, failed sign-ins, or `503` errors.*

5. **Reconcile branch & schema split (`ishmum/android-shield-qa` vs. `origin/anisha/ai-nudge-copy` `04e6159`)**
   - The hosted database is at Alembic head `20261205_0011` (`04e6159`), while your Android branch + working tree is at `20261124_0009` (`775bbc7` + uncommitted deletion & Dec 8–11 UI fixes), with **33+ overlapping files** across API, contracts, Android Kotlin, onboarding, quests, settings, and app icons.
   - Deploying your branch as-is breaks hosted `user_settings` (`0010`/`0011` missing); deploying `04e6159` as-is drops `DELETE /v1/account`, `GET /delete-account`, and your quest-variant API changes, while leaving Android without `onboarding_stage` checkpoint sync and the updated launcher icons.

6. **Backend will timeout and `503` under real users (Render spin-down + hard-capped DB pool of 2–5)**
   - **Cold starts vs. mobile timeout**: Render free tier spins down after 15 minutes idle and takes **30–60s** to wake, while the mobile client aborts after **`15_000` ms (15s)** ([api/config.ts](../apps/mobile/src/infrastructure/api/config.ts#L3)). Production requires always-on paid compute.
   - **DB connection pool ceiling**: [services/api/app/core/config.py](../services/api/app/core/config.py#L65-L66) defaults `db_pool_size = 2` (and **forbids `> 5` via `le=5`**) with `max_overflow = 0` and a `2s` pool timeout ([engine.py](../services/api/app/db/engine.py#L36-L38)). Because opening Hoosh fires multiple authenticated reads in parallel (`/v1/settings`, `/v1/rewards`, `/v1/recommendations/current`, `/v1/quests`, `/v1/history`), **2–3 simultaneous users** can exhaust the pool and trigger `503 DEPENDENCY_UNAVAILABLE`. Raise the validator cap and size the pool/workers to match your production Supabase pooler tier.

7. **Google Cloud OAuth verification & Play App Signing SHA-1s (Direct Calendar/Tasks + Sign-In)**
   - **Play App Signing SHA-1 mismatch**: [DirectGoogleConnections.kt](../apps/mobile/modules/hoosh-usage/android/src/main/java/expo/modules/hooshusage/DirectGoogleConnections.kt#L78-L92) uses `Identity.getAuthorizationClient`, which binds consent to `(applicationId, signing SHA-1)`. Google Play re-signs your AAB with Google’s **Play App Signing key** (different from your upload key and debug key). You must register Android OAuth clients in Google Cloud for the **production package ID + Play App Signing SHA-1** (and upload key SHA-1), or Direct Calendar & Tasks will silently resolve `"unavailable"` for every Play Store install.
   - **Google Sensitive OAuth Scope verification**: `calendar.events.readonly` (and `tasks.readonly`) are **Sensitive Scopes**. Until Google Trust & Safety verifies your OAuth consent screen (requires verified domain, live Privacy Policy, and demo video—typically 1–3 weeks), external users hit either a hard test-user block or Google’s *"Google hasn't verified this app"* screen + 100-user cap. **If verification won’t finish before launch**, hide/gate Direct Google Calendar & Tasks for v1 and ship with the on-device Android Calendar Provider (`READ_CALENDAR`) path first.
   - Also add the production redirect URLs to **Supabase Auth** for email confirmation, password recovery, Google Sign-In, and (if enabled on Android) Apple web OAuth.

8. **Harden `/v1/recommendations/nudge-copy` before public traffic**
   - When merging [ai_nudges.py](../services/api/app/domain/ai_nudges.py) with `04e6159`:
     - Fix `04e6159`’s bug where `_quest_pack` and `_holiday_pack` catch transient OpenAI failures inside `@lru_cache` and **cache `None` for the rest of the UTC day**.
     - Add **per-user rate limiting** on `GET /v1/recommendations/nudge-copy` (and avoid passing arbitrary free-text `holiday` query strings straight to OpenAI), and raise `_daily_pack(maxsize=128)` so the >384 `(activity, tone, quest_minutes, quest_variant)` combinations don’t thrash the cache.
     - Confirm `OPENAI_NUDGE_MODEL=gpt-6-luna` (already validated on staging) and OpenAI spend caps/alerts on the production deployment well ahead of `gpt-4.1-mini`’s Jan 14, 2027 retirement.

---

## P2 — High-Priority Android Device Health, Battery & Release Sign-Off

*Won't block Play submission, but directly impacts daily reliability, battery reputation, security, and user retention.*

9. **Stop the 24/7 1-second polling loop in `InterventionAccessibilityService` (Battery drain & OEM kills)**
   - [InterventionAccessibilityService.kt](../apps/mobile/modules/hoosh-usage/android/src/main/java/expo/modules/hooshusage/InterventionAccessibilityService.kt#L55-L66) runs `pulse` every **1,000 ms non-stop**—even when the screen is off, the user is on the home screen/non-target apps, or no plan is active—making multiple Binder IPCs (`AccessibilityManager`, `UserManager`, `KeyguardManager`, `Settings.Global.BOOT_COUNT`) and executor dispatches 86,400 times/day whenever the CPU is awake.
   - This degrades battery life, hurts Play Console **Android Vitals** wakeup scores, and triggers Samsung/Xiaomi *"Hoosh is using battery in the background — Restrict?"* prompts (which kill your protection service).
   - **Fix**: Pause `pulse` on `ACTION_SCREEN_OFF` and whenever `foreground` is not a monitored target app; run the 1 Hz tick only while a selected app or active checkpoint/shield is actually in the foreground.

10. **OEM background-restriction / force-stop recovery UX**
    - Samsung (One UI), Xiaomi (HyperOS), and OnePlus aggressively kill/force-stop background apps under default battery settings, which unbinds `InterventionAccessibilityService` without automatic recovery.
    - When `consented() == true` and an active plan exists on disk while the service is unbound/disabled, surface a prominent recovery prompt on Home (plus brief OEM "Unrestricted battery" guidance during setup) so users know protection stopped and how to re-enable it.

11. **Use verified Android App Links for Auth callbacks & remove release loopback cleartext**
    - Custom schemes (`hoosh://auth/callback`) can be registered by other apps on a user’s device to intercept OAuth authorization codes. Add a verified **Android App Link** (`https://<your-domain>/auth/callback` with `android:autoVerify="true"` and `/.well-known/assetlinks.json` using your Play App Signing SHA-256).
    - Move `@xml/hoosh_development_network_security` out of `src/main` ([AndroidManifest.xml](../apps/mobile/android/app/src/main/AndroidManifest.xml#L15)) into `src/debug` only so production builds enforce `cleartextTrafficPermitted="false"` with zero loopback HTTP exceptions.

12. **Unblock `tzdata<2027` & run final Play-signed physical Android QA**
    - Relax `tzdata>=2025.2,<2027` in [pyproject.toml](../services/api/pyproject.toml#L13) before January 2027 timezone updates arrive.
    - On the **merged, Play-signed Closed/Internal Testing track install** against the production backend, run final physical sign-off for:
      - Post-fix Dec 11 UI changes (Findings 25–27: full-screen generated quest review + Back, bottom-anchored Settings detail Save buttons) and compact shield/auth layouts (`<360 dp` / font scale `>1.3`).
      - Android system-tray nudge notifications (new Hoosh Dino icon + `Skip`/`Accept` actions, and confirm copy matches Android’s `Accept` behavior vs. iOS’s `QuickNudgeQuest`).
      - Live signup, email confirmation, password recovery, Google/Apple OAuth, and full **Delete account** flow on the production package ID.
      - At least one **non-Pixel OEM phone** (especially Samsung One UI) alongside the ongoing multi-day History/streak soak.
