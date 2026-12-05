# Hoosh launch checklist

Use this with the [team workflow](../team-workflow.md), [Android parity handoff](../integration_notes/android_ios_handoff_2026-11-27.md), and [release integration audit](integration-release-audit.md). Record the build number, commit, device and OS, result, and evidence for each sign-off. Carry any open item forward with an owner and a decision. This checklist records work to complete.

## 1. Close iOS and Android implementation and testing

Suggested owners are Anisha for iOS, Ishmum for Android, and both for shared app and backend behavior.

- [ ] Compare the final branches and agree on what ships on each platform. Preserve Android-specific fixes and bring over the shared features both builds need. Document platform differences in the user-facing experience.
- [ ] Install the final candidate on physical iPhone and Android devices. Test fresh signup, returning sign-in, password recovery, onboarding, target selection, and Settings persistence. Exercise permission denial, revocation, upgrade, offline recovery, and account switching.
- [ ] Verify the entry, resume, expiry, and daily-limit shields. Confirm pause and resume preserve elapsed use and the session count. Test expiry while the target stays open, same-day limit changes, and local midnight.
- [ ] Verify the approved nudge timing and rotation, compact banners, iOS press-and-hold expansion, Android nudge actions, and Skip and Accept behavior. Confirm once-only credits, Dino health and feeding, and quest creation, editing, review, and completion.
- [ ] Check connected calendar and task providers for the platform, revoked permissions, event expiry, completed tasks, and a day with no eligible context. Test AI unavailable and offline fallbacks.
- [ ] Check measured versus estimated time saved, History week and month views, streak coverage, and compact layouts with larger text. Record any coverage still collecting real usage days. Use the [physical-device run record](physical-device/run-record-template.md).
- [ ] Run the release candidate's mobile, native, API, database migration, and contract checks. Link results to the final candidate and confirm both owners agree on the remaining release scope.

## 2. Prepare production after both platforms sign off

- [ ] Deploy the Hoosh API at a stable HTTPS address reachable independently of the development Mac. Configure production Auth, database, backups, and monitoring. Rehearse migrations and recovery in staging, and check authenticated account and cross-account access on the deployed service.
- [ ] Configure production sign-in and calendar OAuth for the shipped bundle IDs, Android signing identity, callback URLs, and approved scopes. Test login, reset links, consent, disconnect, and revoked grants against the production configuration.
- [ ] Compare `gpt-4.1-mini` with `gpt-6-luna` on representative Hoosh nudge and quest prompts. Move off GPT-4.1 mini before its listed January 14, 2027 retirement. Measure quality, latency, fallback rate, and cost per generation. Set the approved model on the shared backend, store the key as a server secret, and set usage alerts. [OpenAI deprecations](https://developers.openai.com/api/docs/deprecations) · [OpenAI pricing](https://developers.openai.com/api/docs/pricing)
- [ ] Verify account deletion end to end, publish the privacy policy and support links, and align store disclosures with account data, usage data, calendar/task context, and AI processing. Review iOS Family Controls distribution entitlements and the Google Play Accessibility disclosure and declaration for the shipped builds. [Apple review guidelines](https://developer.apple.com/app-store/review/guidelines/) · [Play Console release guide](https://support.google.com/googleplay/android-developer/answer/9859348)
- [ ] Produce signed store candidates with the stable API configuration. Test the actual TestFlight and Play testing-track installs against the intended service, including the bundled iOS extensions. Verify upgrade and fresh-install behavior. Keep the candidate version, commit, store build identifiers, and backend deployment together.
- [ ] Finalize app name, icon, screenshots, descriptions, support contact, and reviewer notes. Describe how to reach the protection and nudge flows, and provide review access privately where needed. Agree on who submits each build and who handles review feedback.
- [ ] Agree on launch countries, timing, and what would delay release. Assign a release owner, support owner, and backend incident owner. Prepare recovery steps for sign-in outages, protection failures, duplicate credits, and AI outages.

## 3. Launch and follow up

- [ ] Confirm both storefront versions and backend deployment before announcing availability. Install from the public listings and smoke-test signup, protection, rewards, and the support link on both platforms.
- [ ] Check crashes, auth and API errors, missed or blank nudges, reward sync, and OpenAI spend on launch day and during the first week. Track iOS and Android separately with app version and OS.
- [ ] Recheck History and streaks as real usage coverage accumulates. Track support reports and assign owners to regressions and platform differences.
- [ ] If a critical issue appears, coordinate the store response and backend rollback or fallback. Verify the fix on the affected platform before broadening an update. [Apple phased updates](https://developer.apple.com/help/app-store-connect/update-your-app/release-a-version-update-in-phases) · [Google Play staged updates](https://support.google.com/googleplay/android-developer/answer/6346149)
