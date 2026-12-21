# Hoosh Android Play release

Use this with the [local tracker](../android_release_work.md), [hosted API notes](hosted-api.md) and [deletion runbook](account-deletion.md). The rehearsal never creates a Play listing, permanent signing identity, cloud configuration or account.

## Pick the right artifact

| Purpose | Command from repository root | Output under `apps/mobile/android/app/build/outputs/` |
| --- | --- | --- |
| Internal arm64 QA on staging | `npm run mobile:android:standalone` with the existing QA environment | `standalone/disconnect-standalone.apk`, local debug signer |
| Exercise the store pipeline | `npm run mobile:android:play -- --rehearsal` | `play-rehearsal/rehearsal-only.aab`, disposable signer. Never upload this. |
| Play candidate after approvals | `npm run mobile:android:play -- --env-file /absolute/path/public.env` | `play-upload/hoosh-upload.aab` and `report.json` |

Use the checked-in native project with JDK 17, Android SDK, Node with `util.parseEnv`, Python 3 and installed workspaces. Set `JAVA_HOME` and `ANDROID_HOME`. Rehearsal takes the public Auth details from the ignored mobile environment, pins the staging API and turns optional providers off. Keep the Play identity and verified callback out of the internal build. Run the two builds sequentially because they share Gradle output. Keep the report with each artifact. A failed build can leave a previous output in place, so check the exit status, source and digest.

## Configure the release

1. Confirm the permanent package, version and higher unused Play version code. Use the [shared production target](hosted-api.md#shared-production-service) and its publishable key. Copy this **public-only** template outside Git and fill all blank fields. Copy the approved Auth project reference independently from the dashboard.

```dotenv
HOOSH_PLAY_PACKAGE=
HOOSH_PLAY_VERSION_CODE=
HOOSH_PLAY_VERSION_NAME=
HOOSH_APPROVED_AUTH_PROJECT=eaisvwqfbgdkzdfmxkvm
HOOSH_UPLOAD_CERT_SHA256=
EXPO_PUBLIC_API_BASE_URL=https://hoosh-api-staging.onrender.com
EXPO_PUBLIC_SUPABASE_URL=https://eaisvwqfbgdkzdfmxkvm.supabase.co
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
EXPO_PUBLIC_GOOGLE_ENABLED=true
EXPO_PUBLIC_APPLE_OAUTH_ENABLED=false
EXPO_PUBLIC_APPLE_NATIVE_ENABLED=false
EXPO_PUBLIC_HOOSH_VERIFICATION_PAGE=false
EXPO_PUBLIC_HOOSH_DIRECT_GOOGLE=false
```

2. Use a clean release checkout. Inject the absolute path `HOOSH_UPLOAD_STORE`, alias `HOOSH_UPLOAD_ALIAS`, `HOOSH_UPLOAD_STORE_PASSWORD` and `HOOSH_UPLOAD_KEY_PASSWORD` from private storage into the signing process environment. Keep the keystore outside the checkout. Verify access and backup independently. The script strips these variables before Gradle, compares the upload certificate against the expected SHA-256, signs the AAB, verifies its signature and rechecks the signer. Never put backend, database, OpenAI or signing secrets in mobile config.
3. Configure [Play App Signing](https://developer.android.com/studio/publish/app-signing). Obtain the **app signing** SHA-256 from Play for links and SHA-1 for the Android OAuth client. The upload certificate identifies the uploader. An installed Play build uses the app signing certificate. Register a second OAuth client only if testing a separately signed installation that needs it.
4. Set API `ANDROID_APP_LINK_PACKAGE` and `ANDROID_APP_LINK_SHA256` (32 colon-separated bytes) for the Play identity. Without both, the API returns an empty association. Serve [Digital Asset Links](https://developer.android.com/training/app-links/configure-assetlinks) directly at `/.well-known/assetlinks.json`. The implementation covers one identity and certificate. Revisit the allowlist before any signing-key rotation. The [saved Supabase redirect](signup-verification.md) allows this exact host and path `/auth/callback` with the app-generated `?flow=<id>` query. Check an actual generated URL against the redirect rules. Avoid a host-wide wildcard. The app checks the original flow and PKCE exchange. The fallback page gives recovery steps and never forwards a code. Suppress callback query strings at the proxy too. The internal `/auth/verified` signup page uses the development scheme and stays off for Play.
5. Custom SMTP and both email templates are configured. Assess the Gmail delivery warning before public launch. Verify a fresh non-team address, resend, expired links, cold/warm start, recovery and account switch. Enable only approved providers. Google login through Supabase and direct Android Calendar/Tasks are independent. For direct access verify enabled APIs, consent screen, package, signing SHA-1 and both read-only scopes with the Cloud owner. With direct access off, Android calendar sync remains a separate opt-in. Ensure stored connections cannot reactivate after an upgrade without appropriate consent.
6. Verify the database head and restricted runtime grants, build revision, deletion secrets, support inbox, provider limits and traffic budget on the target. Keep total worker pools within the database role and pooler allocation. Measure representative hosted latency before changing capacity. Ensure the shared API has the intended model and budget. Check one authorized generation with redacted deployment evidence. The app must retain local wording when generation is unavailable.

## Read-only deployment check

From the matching release checkout, supply the public origin, full deployed commit, package and colon-separated **app signing** fingerprint. [Render exposes its Git revision](https://render.com/docs/environment-variables) as `RENDER_GIT_COMMIT`. Hoosh only sends the header for a well-formed revision.

```sh
uv run --project services/api python scripts/check-public-release.py "$EXPO_PUBLIC_API_BASE_URL" \
  --commit "$EXPECTED_RENDER_SHA" --package "$HOOSH_PLAY_PACKAGE" \
  --play-sha256 "$ANDROID_APP_LINK_SHA256"
```

The command uses anonymous GETs, refuses redirects and exits nonzero on missing or mismatched evidence. It checks the revision, contract, privacy and deletion pages, callback fallback, exact link association and four auth gates. It cannot verify actual login, mailbox delivery, managed Auth deletion, generated wording or database access. Record those independently. Keep auth codes, tokens, personal events, connection strings and emails out of reports.

## Play review materials

**Listing draft**

Hoosh helps you pause before opening distracting apps and make time for offline goals. Choose apps, set a daily session allowance, review your progress and try short quests. Optional calendar reminders help you get ready for upcoming events.

Hoosh uses Android’s Accessibility Service to detect when you open a selected app and show a pause screen. Weekly plans pause selected apps every day, including outside scheduled hours. Active quests can also pause them. At your daily limit you can go Home but cannot start another session. App identities stay on the phone. Hoosh syncs protection actions, times, session lengths and coverage for rewards and streaks. It does not read screen contents or what you type. You can decline, stop the plan or turn off Hoosh protection in Android Accessibility settings.

**Reviewer access draft**

Provide a maintained, confirmed adult reviewer account through the [private Play app access fields](https://support.google.com/googleplay/android-developer/answer/15748846?hl=en). Verify reusable email/password access without a personal phone, one-time code or location restriction. Keep separate deletion fixtures. Recheck credentials before each review.

1. Launch Hoosh, sign in with the supplied account and open Settings. Review app protection. Choose a nonessential app installed on the review phone, such as Clock, and save a weekly plan.
2. Review the protection disclosure and choose **I agree — review Settings**. Enable **Hoosh protection** in Android Accessibility. Return to Hoosh and confirm the plan. Open the selected app to see the pause and the available session actions.
3. Return to Hoosh to review History and Quests. Optional Calendar and notifications can be declined. Stop the weekly plan and disable Hoosh protection in Accessibility to reset. Deletion controls are in **Settings → Account → Delete account**. Avoid deleting the shared reviewer account.

**[Accessibility declaration and video](https://support.google.com/googleplay/android-developer/answer/10964491?hl=en)**

Declare the app as a digital wellbeing service. It detects app changes and displays deterministic pauses for user-selected apps. Window content retrieval is disabled. Explain the foreground behavior, local app identities and synced reward signals using the listing above. Record on the Play build in English with synthetic data and hidden credentials. Start at launch, show the feature entry, slowly show the full disclosure, tap **Not now** and show continued access. Re-enter, agree, enable only Hoosh protection, return and demonstrate an actual pause. Show stopping the plan and disabling the service. Verify the reviewer can open the recording.

**[Data safety worksheet](https://support.google.com/googleplay/android-developer/answer/10787469?hl=en)**

| Area | Current behavior and review needed |
| --- | --- |
| Account | Email, user ID, display name, age and preferences support login and personalization. Confirm all enabled social providers, recovery delivery and retention. |
| App activity and user content | Plans, saved quests, decisions, timing, coverage, rewards and usage summaries sync. Review all free-text fields and reflection handling. App selections and raw usage events are intended to stay local. |
| Calendar and Tasks | Optional event or task context can appear in a pause or notification. Saving a named quest can sync its title. Distinguish device reads, direct Google requests and user-saved data. |
| AI | After separate opt-in, wording requests can include activity category, tone, duration, wording options and a public holiday. Personal event or task names stay out of the generation prompt. Verify provider terms, processing purpose and retention. |
| Service operations | Review Auth, hosting, database, mail, Google services and all bundled SDKs for identifiers, logs, diagnostics, backups, encryption, data sharing and deletion. Confirm actual provider settings before answering. |

Publish the approved policy at `/privacy` and support channel at `/delete-account`. The current policy covers adults aged 18 and up. Confirm the publisher, audience, territories, retention and mailbox before public release. Update the in-app legal source first and run `python3 scripts/sync-privacy.py` and `python3 docs/google-verification/build.py` before publishing. Verify the public text and deletion process against the real deployment.

Complete app access, audience, rating, ads, health and financial declarations in Console. Check [production access eligibility](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en). Where the personal-account rule applies, maintain at least 12 continuously opted-in closed testers for 14 days before applying. Record actual Console status and dates. Finish the [joint QA pass](../android_release_blockers_review.md#joint-physical-checks-deferred-by-ishmum) on a Play-delivered build, including delivered APK alignment and actual link routing.
