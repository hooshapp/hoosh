# History measurement — RN09-D02 / RN09C-D01–D02

## Current rule · December 20, 2026

Ishmum approved matching the [iOS comparison](../integration_notes/android_ios_followup_2026-12-19.md#screen-time-and-history)
for Android Home and History. This supersedes the original fixed starting
baseline for display. The version 1 service keeps its existing storage and
response semantics for older clients. No database rewrite is required.

An explicit **Start History** native disclosure permits a bounded read of Android's
retained usage for the currently saved global selection and upload of aggregate
daily duration/date/count/coverage only. It does not change protection, permissions,
app selection or Auth. Usage access must already be allowed, or the user can open
its separate Settings page. Cancellation creates no measurement series. Restarting
requires the disclosure again and compare-and-swap against the reviewed server
revision; it replaces this account's baseline and summaries, never another account.
**Stop History collection** erases this owner's local collection state and stops
subsequent queries; existing server summaries remain until replacement/account
deletion. Native account erasure also removes the owner's local History file.

At start the collector checks up to seven retained closed days. It then
collects prospectively and retains at most 56 daily summaries per device owner.
Android compares the most recent seven complete local dates against the seven
before them. The 28-day report compares two adjacent 28-day periods. Today never
counts. Both periods must be fully reported in the matching series and zone.
A missing, interrupted or capped day suppresses that comparison. A reported
zero is valid. The current week can be ready before the 28-day comparison.

The server validates daily bounds and supplies the local end date and turn-off
counts. After a successful matching upload, the client sums measured milliseconds
without rescaling daylight-saving days. It ignores the legacy normalized totals.
Saved time is previous minus recent. A zero previous total leaves percentage and
circle counts unknown. Otherwise, each full 10% reduction fills one circle.
Increased or unchanged usage fills none. Positive savings support an illustrative
projection of saved hours divided by period days times 365. This makes no
claim about lifetime outcomes or causation.

## Android measurement and limitations

[UsageStatsManager](https://developer.android.com/reference/android/app/usage/UsageStatsManager)
retains detailed events for only a few days, may return null while locked, and
may expand queryUsageStats requests to whole interval boundaries. We therefore do
not relabel aggregate system buckets as exact arbitrary date-range totals.

HistoryCollector uses queryEvents with a24hour lookback and a following boundary
witness, bounded25000raw events per daily query. It reconstructs the union of
selected resumed activities, clipped to the requested closed local day and
screen-interactive/unlocked intervals. Overlapping selected activities are counted
once. Only temporary package/class keys identify matching activity events; they
never persist or cross the bridge. Screen-off, keyguard, unmatched selected pause,
unknown initial state, unsorted/capped/empty/missing endpoints and runtime shutdown/
startup ambiguity produce conservative unknown/interrupted coverage. ACTIVITY_STOPPED
is not a second pause; type17/18 are keyguard, not foreground services19/20, verified
against the installed SDK constants.

The source is explicitly **Android selected-app foreground estimate**, policy1,
`android_usage_events_v1`. Reported means the reducer had retained boundary/state
witnesses, not cryptographically attested or guaranteed lossless OS telemetry.
Android/OEM bugs, event omission, repeated indistinguishable same-class activity
instances and overlay/resumed-activity semantics limit accuracy. These are not
usage totals for all installed apps, attention measurements, or causal savings.
The pure reducer and OS boundary are tested separately. No historical event stream
is synthesized when Android cannot provide it.

When an already enabled app protection service is running, it best-effort captures
closed-day summaries every30minutes to preserve data before OS expiry. History also
captures/refetches on foreground/manual checks. No new Accessibility access is
required solely for History and collection never enables protection automatically.
If the service/app is stopped or OS retention expires, those days remain missing.
A History failure is caught independently and cannot disable native protection.
Native service force-stop/reboot limitations remain those documented under RN-08.

Selection fingerprint and opaque random series ID are owner-private/no-backup.
Changing selected apps, uninstalling a chosen app, device or saved time zone does
not mix saved series. The UI asks for an explicit restart.
Raw package/class identities, selection fingerprints and events are excluded from
HTTP payloads and logs. Optional native methods preserve unsupported-build/iOS
unavailability rather than success stubs.

## Account protocol and consistency

`GET /v1/history` is nonmutating, verified own-account History with policy/source,
baseline dates/progress, week/month coverage, signed comparisons and nudge counts.
Absent measurement state returns nulls, not a zero-duration baseline. It can still
show actual synced quit-receipt counts without claiming complete device coverage.

`PUT /v1/history/series` accepts strict expected revision, UUID series, saved IANA
zone, selected count/start day/fixed source and up to56 ordered closed daily records.
Only reported days have a bounded nonnegative duration; unknown days require null.
The server validates local day length, past/closed range and source/shape. It locks
the existing owner row and uses insert-on-conflict for first creation. Same-series
uploads/retries merge safely without a new baseline. Reported evidence is immutable;
unknown may repair to reported. Selection/zone/start fields cannot mutate under an
existing series. A replacement uses explicit revision CAS; HISTORY_CONFLICT409
requires review, never automatic replacement of a newer series.

Alembic0006 adds one forced-RLS owner table through the existing administrator-only
history. Runtime grants are SELECT/INSERT/UPDATE only; mobile/public roles have no
CRUD. Existing profiles/settings/quests/rewards remain unchanged. Managed Auth
UUID deletion cascades own History; no Auth administration is part of this feature.

TanStack account scopes isolate cache, session generation, late work and mutations.
Home and History use the same query/projection and refresh window. Sync checks owner
and generation after native/API awaits; no prior account's native data is uploaded.
Pending setup responses are checked by read, not automatically replaced. UI errors,
offline state, unsupported adapters, revoked access and selection mismatch mask
current comparison claims. Query retries can deliver only matching-series evidence;
they do not initialize/reset a series or install protection.

Turn-offs come from existing immutable accepted native quit receipts, deduplicated
by installation/encounter and attributed by event time in the History saved zone.
Opening/session-end/mid-session counts include genuine cooldown-no-credit quits.
Generic app closes, timer expiry and shield presentation never count. Missing or
unsynced receipts are not proof of no activity; counts explicitly say synced receipts.
