# Signup and recovery redirects

The [shared project](https://supabase.com/dashboard/project/eaisvwqfbgdkzdfmxkvm/auth/url-configuration) uses `https://hoosh-app.web.app/` as its Site URL. On December 21 the Android Play rule was added and all five entries were read back after reloading.

| Client | Redirect allowlist entry |
| --- | --- |
| Play signup, recovery and OAuth | `https://hoosh-api-staging.onrender.com/auth/callback?flow=*` |
| iOS signup verification page | `https://hoosh-api-staging.onrender.com/auth/verified?flow=*` |
| Native development scheme and current iOS handoff | `disconnect-dev://auth/callback?flow=*` |
| Local web | `http://localhost:8081/auth/callback?flow=*` |
| Local web | `http://localhost:8090/auth/callback?flow=*` |

Keep the wildcard limited to the generated flow value. The app requires the matching pending flow and PKCE verifier. Google’s web client returns to Supabase at `https://eaisvwqfbgdkzdfmxkvm.supabase.co/auth/v1/callback`. That is a separate hop. Both email templates use `{{ .ConfirmationURL }}`. Custom SMTP is enabled. Supabase flags the Gmail provider for deliverability risk. No messages were sent during this configuration review.

## Existing iOS and development handoff

The following applies to the browser verification page only. Play must keep `EXPO_PUBLIC_HOOSH_VERIFICATION_PAGE=false` and use its own verified HTTPS callback.
Check https://hoosh-api-staging.onrender.com/auth/verified without parameters.
It must show “Check your email”. Verify that request logging omits query strings
at the proxy and application server. Disable raw access logs if needed.

Retain the existing redirect for this page in Supabase Authentication → URL Configuration.

    https://hoosh-api-staging.onrender.com/auth/verified?flow=*

Keep the confirmation email template linked to {{ .ConfirmationURL }}.
Leave the global Site URL alone because other auth flows share it.
Enable EXPO_PUBLIC_HOOSH_VERIFICATION_PAGE=true only for builds using the development scheme. Rebuild the affected client. Existing builds
and already-sent emails retain their old destinations.

Test a fresh signup on each platform. Open the email on the same phone
and use Open Hoosh. Verify the app completes PKCE and displays legal review.
Repeat with another test address on desktop. Return to the phone, choose
Return to log in and sign in. Check an already-used link and an expired link.
Test resend, password reset and Google login separately.

The page conveys Supabase's redirect result only. A code in a URL is not proof
of identity. The app still validates the pending flow and exchanges the code
with its original device verifier. No redirects to arbitrary destinations.
To roll back, omit the flag on subsequent builds. Keep the HTTPS route and
allow-list entry for outstanding links and builds using this handoff.
