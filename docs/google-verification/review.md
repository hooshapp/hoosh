# Hoosh • Google verification preparation

Project Hoosh Auth Dev (rational-oasis-513122-q0, 1048675400241). External, Testing. Hoosh iOS Calendar and Disconnect Supabase Dev are listed. Confirm the Android package and signing certificate with Ishmum and identify its OAuth project before including it. Keep development and production separate where possible. A separate project requires updated client configuration and device testing.

## Reviewer description

Hoosh helps adults limit time spent on selected apps. During a session, an optional reminder can suggest switching to an upcoming event or an unfinished task. Users can use Hoosh without either Google connection. Google sign-in uses openid, email and profile for account identification through Supabase. Calendar and Tasks are authorized separately in Settings.

## Scope justifications

* https://www.googleapis.com/auth/calendar.events.readonly — Show a timely reminder with a current or upcoming event’s title and timing. Free/busy data lacks the title. Read access supports events on selected shared calendars as well as the primary calendar. Hoosh does not edit events.
* https://www.googleapis.com/auth/calendar.calendarlist.readonly — On iOS identify the primary and selected calendar IDs to find relevant events across calendars. Checking only the primary calendar misses events. Hoosh does not change subscriptions.
* https://www.googleapis.com/auth/tasks.readonly — Read task lists and unfinished tasks so the phone can suggest a pending task and stop suggesting completed items after refresh. Calendar events alone do not represent the user's task lists. Hoosh never marks tasks complete in Google.

The phone uses direct Google API requests. iOS stores the refresh credential in secure device storage to refresh without repeated consent. Users can disconnect in Hoosh and revoke access through Google Account connections.

## Demo recording script

Use a clean test account, English UI, synthetic events and tasks. Record an unlisted YouTube video. Show the actual client ID in Cloud Console without secrets. Show the public homepage, privacy link and app name. Show sign-in, Settings, connecting Calendar and the full Google consent flow with permissions expanded. Show an upcoming test event on a selected secondary calendar and its nudge during a protected session. Connect Tasks separately, show consent and an unfinished test task appearing in a nudge. Demonstrate disconnect and show where to revoke access. Keep credentials and private notifications out of frame. Include each submitted client flow.

## Release checks

1. Run python3 build.py from this directory. After approval deploy only site/ to the verified HTTPS host. Check /, /privacy.html and /terms.html anonymously on mobile. Use these URLs in Branding with the Hoosh logo and hoosh.app.ai@gmail.com.
2. Verify domain ownership in Search Console with a project owner/editor. Review Supabase callback domain eligibility and redirect URIs before publishing. Preserve working callbacks. Verify API enablement and scope list in the production project.
3. Review the audience change with the owner. Publish the intended production project and complete Verification Center with the demo link and justifications. Monitor contact email for feedback.
4. Test new authorization, token refresh after an hour and again on day eight, denied access, offline recovery, revocation and reconnection. Confirm existing testers can refresh or reconnect once. Verify Calendar and Tasks separately and recheck Supabase login.

[Google guidance](https://developers.google.com/identity/protocols/oauth2/production-readiness/sensitive-scope-verification)
