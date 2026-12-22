# Hosted Hoosh API

## Shared production service

Ishmum chose the existing service and Supabase project for Android on December 21, 2026. The historical hostname contains `staging`. Treat this service as shared production when making changes.

| Evidence | Observed December 21 |
| --- | --- |
| [Previous deployment](https://dashboard.render.com/web/srv-dc8he3c9v7es7397cl0g/deploys/dep-dck8fuu1egvs73ds0n10) | `afd79a70d0c06c64418d58871b99018f57040b21` from `anisha/ai-nudge-copy`. The newer iOS checkpoint `8510a4c` has the same `services/api` tree. |
| Origin | `https://hoosh-api-staging.onrender.com`, also used by the iOS signup handoff. |
| Render | `APP_ENV=production`, `SUPABASE_PROJECT_URL=https://eaisvwqfbgdkzdfmxkvm.supabase.co`, `OPENAI_NUDGE_MODEL=gpt-6-luna`. The OpenAI key, Supabase deletion secret, support email and both Apple settings are present. No secret values were read. |
| Supabase | [Five saved redirect rules](signup-verification.md), including the new Android rule. The existing site URL was preserved. |
| Anonymous reads on `afd79a7` | `/healthz`, `/auth/verified` and `/delete-account` returned 200. `/auth/callback`, `/.well-known/assetlinks.json` and `/privacy` returned 404. |

After the approved fast-forward of `anisha/ai-nudge-copy`, [Render health](https://hoosh-api-staging.onrender.com/healthz) returned `X-Hoosh-Revision: 0780d5a61ca8aaf95772a57ee84f6dac66963bcd`. All six routes above returned 200 without redirects. The callback returned the browser fallback with no-store and no-referrer headers. The policy contained all 106 in-app privacy blocks. The association was an empty JSON array pending Play signing.

[Hoosh's public website](https://hoosh-app.web.app/) is a separate Firebase Hosting site, `hoosh-app` in project `disconnectapp-72a72`. It serves the iOS review links for `/privacy.html` and `/terms.html`. The Render service continues to run FastAPI, including its own `/privacy` and `/delete-account` routes. Supabase continues to provide Auth and PostgreSQL.

The project matches the iOS integration records and local Android Auth configuration. A compiled iOS archive was not inspected. The owner reports the Render upgrade, migration through `20261219_0012` and successful iOS account flows. Configuration evidence alone cannot establish delivery, paid generation or deletion against the final Android build.

## Android App Links

The focused commit `0780d5a` on `ishmum/android-app-links-render` is based on `8510a4c`. It adds the public routes, two optional settings, privacy content, a revision header and route test coverage. It does not require a database migration, new credentials, AI changes, or an Auth provider change.

1. The focused change is live. Preserve it on future API deploys and check the active revision. Keep callback queries out of access logs.
2. Expect a safe browser fallback at `/auth/callback`, public HTML at `/privacy` and a JSON array at `/.well-known/assetlinks.json`, all over HTTPS without redirects. An empty array means ownership is still unconfigured.
3. In the service environment set `ANDROID_APP_LINK_PACKAGE` to the permanent Play application ID and `ANDROID_APP_LINK_SHA256` to the colon-separated Play **app signing** SHA-256. Keep both unset until the identity is known. Never use a debug certificate, upload certificate or OAuth SHA-1.
4. After the environment deploy, compare the association with Play Console using the [release checker](android-play.md#read-only-deployment-check). Complete device checks in the deferred Android pass. Preserve iOS `/auth/verified` and the existing redirect entries.
5. To withdraw the association, remove both Android settings and redeploy. If the API regresses, use the last known good service deploy and pause Android distribution.

## Public website handoff for Anisha

On December 21 the five public files matched the original `8510a4c` site. Ishmum deferred publication to Anisha. The Android release branch contains the updated homepage, terms and privacy policy, including the Android all-day pause and optional AI disclosures. The logo and ownership file are unchanged. Deploying Render does not update Firebase.

1. Use the [Android release website source](https://github.com/hooshapp/hoosh/tree/80fe159/docs/google-verification) with the matching [legal copy](https://github.com/hooshapp/hoosh/blob/80fe159/apps/mobile/src/features/legal/copy.json). Review any newer changes before publishing. Building from the earlier iOS checkout alone would restore the older wording.
2. Run `python3 docs/google-verification/build.py` from the repo root and review the generated site. In `docs/google-verification`, confirm `firebase.json` targets only site `hoosh-app` and public directory `site`.
3. When approved, use a Firebase account with access and run `firebase deploy --only hosting --project disconnectapp-72a72` from that directory. No API, Auth or database deployment is needed.
4. Check [Home](https://hoosh-app.web.app/), [Privacy](https://hoosh-app.web.app/privacy.html) and [Terms](https://hoosh-app.web.app/terms.html) against the reviewed files. Preserve the existing public URLs.

## Original Render setup

| Setting | Value |
| --- | --- |
| Service | Web Service, Python |
| Repository | `hooshapp/hoosh` |
| Initial branch | `anisha/ai-nudge-copy` at `296e294` was the latest pushed API candidate at setup. Set the branch to the reviewed shared branch once it contains both platforms' changes. |
| Root directory | `services/api` |
| Build command | `uv sync --frozen --no-dev` |
| Start command | `uv run --no-sync uvicorn app.main:app --host 0.0.0.0 --port "$PORT"` |
| Health check path | `/healthz` |

The API targets Python 3.12. Render can read the existing `services/api/.python-version` at the service root. Confirm Python 3.12 in the first build log. Use the free instance for an initial deployment check if acceptable. For shared testing without cold starts, confirm the owner approves the always-on tier before provisioning paid compute. [Render FastAPI setup](https://render.com/docs/deploy-fastapi) · [Render Python versions](https://render.com/docs/python-version) · [Render free tier](https://render.com/docs/free)

## Connect the staging backend

- Set `APP_ENV=production` for hosted runtime validation. Supply all four Supabase trust variables from the selected staging Auth project and use that same project in both mobile builds. Set `CORS_ALLOWED_ORIGINS` to the exact browser clients that need it.
- Confirm the hosted database target and current migration revision with Ishmum before any schema write. Use the existing [Supabase bootstrap procedure](../../services/api/db/bootstrap/README.md) and keep administrator migration credentials separate from the service.
- Configure `DATABASE_URL` with the restricted `disconnect_api` role for the matching Supabase project, `sslmode=verify-full`, and the project CA uploaded as a Render secret file. For the session pooler, use the exact host from Supabase Connect and an absolute CA path such as `/etc/secrets/supabase-ca.crt`. Keep test fixtures and current phone data on their existing backends while staging is being verified. [Render secret files](https://render.com/docs/configure-environment-variables)
- Add `OPENAI_API_KEY` and the approved `OPENAI_NUDGE_MODEL` in the host's environment when AI testing is ready. The mobile builds receive the public API origin through `EXPO_PUBLIC_API_BASE_URL`.

## Verify before handing the address to testers

- [ ] From outside the development Mac, check `/healthz` for 200 and anonymous `/v1/me` and `/v1/settings` for 401. These checks cover transport and the unauthenticated gate.
- [ ] With a disposable signed-in staging account, verify `/v1/me`, Settings save and readback after a service restart, and quest and reward reads. If AI is enabled, check generation and fallback. Record the deployment commit against the tested origin.
- [ ] Build both mobile apps with the new origin and run sign-in, dashboard and Settings checks on physical devices. Keep the previous development origin available during the transition.

## Initial staging deployment

On December 3, 2026, Render deployed commit `296e294` on free compute. The [deployment](https://dashboard.render.com/web/srv-dc8he3c9v7es7397cl0g/deploys/dep-dc8he3s9v7es7397cmh0) exposes [Hoosh staging health](https://hoosh-api-staging.onrender.com/healthz). External checks returned 200 for health and 401 for anonymous account and settings requests. Hosted `DATABASE_URL`, its CA file, and authenticated persistence are still outstanding. Mobile builds still use the previous testing origin.

## December 5 staging handoff

The initial-deployment notes above describe December 3. On December 5, the shared staging origin returned 200 for `/healthz` and 401 for unauthenticated requests to `/v1/me`, `/v1/settings`, and `/v1/recommendations/nudge-copy`. The latest pushed iOS reference is `fdaf5f5` and its API expects schema `20261205_0011`. Verify the deployed revision and database schema before promoting that commit. Use the [Android handoff](../integration_notes/android_render_ai_handoff.md) to verify authenticated access and the live GPT-6 Luna configuration. The public checks establish availability and the auth gate only.


## December 6 staging recovery

Render had deployed `fdaf5f5` while the connected schema still reported `20261205_0010`. The iPhone could not load saved setup and signed-in Settings requests returned 500. An atomic SQL transaction applied the checked-in additive revision `20261205_0011` and verified the nullable `scroll_reflection` column. Signed-in identity, Settings, profile, and quests returned 200 after the change. Apply and verify compatible additive migrations before promoting a backend revision that reads the new schema. See the [iOS release walkthrough](../qa/physical-device/ios_2026-12-06_release_audit.md).
