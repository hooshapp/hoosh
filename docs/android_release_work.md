# Android release work · December 20, 2026

Follow-up to the [release review](android_release_blockers_review.md). Checked items describe completed work on Ishmum’s local integration branch. Production and phone evidence remain separate.

## Local implementation

- [x] **3a · Integration** — Merge Anisha’s signup verification and log redaction through `afd79a7` into `ishmum/android-release-integration` at `8267c71`.
- [x] **3b · Public staging reads** — Compare OpenAPI and probe unauthenticated routes. See observations below.
- [x] **4a · AI** — Bound generation and per-account requests, recover from temporary failures, retain fallback.
- [x] **4b · Reliability** — Address slow first reads and measure a local concurrent workload.
- [x] **5 · Packaging** — Separate Play and development configuration, build a rehearsal bundle, verify signing and admission checks.
- [x] **6 · Auth and Google** — Prepare verified callbacks and provider switches. Preserve synced Calendar when direct access is off.
- [ ] **7a · Privacy and review** — Prepare public policy, deletion evidence and Play materials.
- [x] **7b · Recovery** — Surface disabled protection after returning to Home and preserve stop/review controls.
- [ ] **8 · Local evidence** — Run automated checks, local database tests, timezone and release artifact checks. No physical or emulator pass.

## Staging observations

On December 20 the first anonymous health read took 22.30 s and returned 200. Follow-up anonymous reads for identity, settings, rewards and nudge copy returned 401 in 0.11–0.31 s. The deletion and signup verification pages returned 200. The privacy route returned 404. The OpenAPI JSON matched the committed contract. One slow sample cannot establish capacity or explain the delay.

The API and mobile environment files name the same Supabase project. Both local connection strings point at that project using verified TLS. Authentication failed before the read-only schema checks could execute. No remote writes, user records, tokens or generated AI calls were involved. These results do not establish the Render SHA, live DB head, mail delivery, actual deletion or signed-in availability.

## External and device evidence still required

- [ ] Verify deployed commit, migration `20261219_0012`, grants, deletion secret and authenticated read/write/receipt behavior on the target deployment.
- [ ] Confirm production identity, origin, mail, OAuth credentials, Play signing fingerprint, budgets, provider approvals and supported countries/audience.
- [ ] Publish public URLs, finish Console forms, reviewer access and video. Confirm production-track eligibility.
- [ ] Run the [joint Android pass](android_release_blockers_review.md#joint-physical-checks-deferred-by-ishmum), including upgrade, reboot, offline recovery, real day changes and battery measurement. Confirm History calculation with Anisha.
