# Hoosh • iOS 1.1.0 (53)

[App Store Connect draft](https://appstoreconnect.apple.com/apps/6783597301/distribution/ios/version/inflight) · [Privacy](https://hoosh-app.web.app/privacy.html) · [Terms](https://hoosh-app.web.app/terms.html) · [Support](https://hoosh-app.web.app/)

## December 20 upload status

Xcode confirmed Apple began processing 1.1.0 (53). No submission was made. Missing debug symbols for some dependencies may limit crash reporting. Confirm processing completes before selecting the build.

The empty reviewer account has a confirmed email. Password sign-in passed without another email challenge, and the account, profile and settings endpoints each returned HTTP 200. Enter credentials privately in App Review Information. Keep them out of these notes.

## Review notes

Hoosh is the new name for DisconnectApp. On a physical iPhone, swipe up through the introduction and sign in using the dedicated reviewer email and password supplied in App Review Information. Review the Terms and Privacy Policy. The separate OpenAI choice starts unchecked. Leave it off for built-in suggestions. You can change this choice in Settings under Optional AI wording.

Grant Screen Time access, select an installed app and choose active hours that include the current time. Choose five-minute sessions. Open that app and start a session. Enable notifications to see nudges. Pause and return to the same app. Resume the remaining time and let it expire to see the Hoosh shield. History comparisons require usage over time. Google Calendar, Google Tasks and Apple Reminders are optional. To delete an account, open Settings and choose Account, then Delete account. Please test deletion last because it is permanent.

## Before adding for review

- Use a verified, adult demo account with no personal events or real user data. Check Sign-in required and provide credentials privately in the review fields. Confirm access without another email challenge. Keep the account available during review.
- Replace inherited screenshots with actual current iPhone and iPad screens. Suggested order is Home and Dino, Quests, then History. Use demo data, hide personal details and avoid invented progress.
- Confirm the copyright holder, age questionnaire and adult age override, distribution countries, and export compliance. If mainland China is selected, resolve the security assessment and AIGC notices in App Compliance.
- Test the distributed build on a clean device. Decline optional AI, generate a quest and confirm no wording request. Enable AI in Settings, generate a quest, then turn AI off and repeat after relaunch. Verify the choice stays off on a different account. Confirm that a resumed session ends at its original allowance and that History loads.
- Select the processed App Store Connect build for 1.1.0. Check release timing before submission. Automatic release was selected on the inherited version draft.

## App Privacy worksheet

The existing “Data Not Collected” declaration needs replacement. Cross-check the following against the final binary and provider settings before publishing. Use [Apple’s definitions](https://developer.apple.com/app-store/app-privacy-details/).

| Candidate data type | Examples | Purpose and linkage |
|---|---|---|
| Name and email address | Display name, sign-in address | Account functionality, linked |
| User ID | Supabase account ID | Account functionality, linked |
| Other user content | Custom activities, quest text, reflections | Functionality and personalization, linked |
| Product interaction | Session and nudge actions, quest completion, virtual credits | Functionality and personalization, linked |
| Other usage data | Aggregate duration and selection counts | History and progress, linked |
| Other data types | Age, avatar preferences, schedules, legal acceptance | Eligibility, personalization and functionality, linked |
| Customer support and diagnostics | Support requests and service logs | Check retention, linkage and Apple’s optional disclosure exceptions |

Review whether feedback is used for analytics. Check provider logging for device identifiers and diagnostics. Review all integrated SDK privacy manifests. No advertising or cross-app tracking is intended. Calendar and task titles used only on device must be distinguished from optional holiday labels sent for AI wording. Compare against the release data flow before certifying any answers.

## Consent and rollout

The choice is local to the signed-in user and device. The updated client gates requests for activity, holiday and quest wording. A previously generated message may remain cached. Older installed clients have no new gate. The server endpoint alone does not establish a grant. Keep the companion Android release on hold until its owner checks the shared consent UI and native integrations.
