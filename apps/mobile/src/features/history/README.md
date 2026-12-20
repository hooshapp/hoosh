# History — RN09-D02 / RN09C-D01–D02

The existing Figma summary/progress/reclaimed views now consume the real account
History API when mounted inside AccountDataProvider. An absent provider keeps the
honest unavailable presentation. History and Home share one account-scoped query;
source examples remain isolated from production routes.

`history-api.ts` strictly decodes aggregate/native envelopes and server arithmetic,
coverage, own identity, series metadata and date bounds. `use-history.ts` reads
native retained estimates, synchronizes existing quit receipts and uploads only a
matching series. Explicit Start/Restart uses the native disclosure and the reviewed
server revision; ordinary reads never initialize or replace a baseline. Stop clears
only local collection state, including offline, revoked-access and changed-selection
states. It cancels pending History reads before acknowledging the local stop.
Account/session-generation fencing, offline/error masking and foreground/manual
refresh reuse the existing data infrastructure. No authentication implementation,
protection activation or raw app identity upload is added.

**December 20, 2026.** Android Home and History now compare adjacent complete
periods using the same rule as iOS. `rolling-history.ts` sums actual daily
durations from the verified matching device series. Each period ends at the
local day boundary returned by the server. Weekly comparisons require 14
reported days and monthly comparisons require 56. Today is excluded. Neither
the API's legacy fixed baseline nor a partial period supplies missing values.
No raw activity or app identifiers enter the comparison.

`history-projection.ts` shows the exact previous and recent date ranges.
Saved time is previous minus recent. A reported zero is valid, while zero
previous usage leaves percentages unavailable. Circles represent complete
10% reductions before rounding. Only positive savings support the illustrative
one-year projection at the same pace. Turn-offs still come from synced receipts.
An app selection or time zone change requires explicit collection restart.
A failed upload masks the comparison until refreshed.

Read [policy](../../../../../docs/architecture/history-measurement.md),
[acceptance](../../../../../docs/qa/history-measurement.md) and the latest Plan04
notes for exact native/storage/HTTP/UI evidence. Figma `27:153`, `10570:192` and
`10570:193` presentation and original SVG artwork remain the source. Signed/wider
Android acceptance, Anisha-owned iOS/Auth SDK and further user-deferred TalkBack
remain separate gates; this does not complete Plan04 or RN-11.
