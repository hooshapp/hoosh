# Hosted Hoosh API

Start with a shared staging service for iOS and Android testing. Use the normal FastAPI entry point and a hosting-provided HTTPS URL. Promote the reviewed release commit and production configuration separately.

## Render staging service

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
