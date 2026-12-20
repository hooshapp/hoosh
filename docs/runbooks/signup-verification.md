# Staging signup verification

After design approval, deploy services/api with app/verification included.
Check https://hoosh-api-staging.onrender.com/auth/verified without parameters.
It must show “Check your email”. Verify that request logging omits query strings
at the proxy and application server. Disable raw access logs if needed.

In Supabase Authentication → URL Configuration, add the following redirect
to the existing allow list, retaining the mobile and development entries.

    https://hoosh-api-staging.onrender.com/auth/verified?flow=*

Keep the confirmation email template linked to {{ .ConfirmationURL }}.
Leave the global Site URL alone because other auth flows share it.
Enable EXPO_PUBLIC_HOOSH_VERIFICATION_PAGE=true only for staging mobile
builds targeting this project. Rebuild iOS and Android. Existing builds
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
