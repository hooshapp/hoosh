(() => {
  const params = new URLSearchParams(location.search);
  const fragment = new URLSearchParams(location.hash.slice(1));
  history.replaceState(null, '', location.pathname);
  const title = document.querySelector('h1');
  const copy = document.querySelector('#copy');
  const button = document.querySelector('#open');
  const tip = document.querySelector('#tip');
  const flow = params.get('flow');
  const code = params.get('code');
  const failed = [params, fragment].some(p =>
    ['error', 'error_code', 'error_description'].some(k => p.has(k)));
  const valid = !failed && params.getAll('code').length === 1 &&
    params.getAll('flow').length === 1 && /^[a-zA-Z0-9-]{16,64}$/.test(flow) &&
    /^[A-Za-z0-9._~-]{1,2048}$/.test(code) && !fragment.size;
  if (valid) {
    document.body.className = 'success';
    title.textContent = 'Your email is verified!';
    copy.textContent = 'You’re all set. Finish setting up your account in Hoosh.';
    const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (!mobile) {
      copy.textContent = 'Open Hoosh on your phone and sign in with your email to finish setting up your account.';
      tip.textContent = 'You can close this tab.';
      tip.hidden = false;
    } else {
      button.href = 'disconnect-dev://auth/callback?' + new URLSearchParams({flow, code});
      button.hidden = false;
      tip.textContent = 'If the app doesn’t open, launch Hoosh and sign in with your email.';
      tip.hidden = false;
    }
  } else if (failed || params.size || fragment.size) {
    document.body.className = 'expired';
    title.textContent = 'This link is no longer active';
    copy.textContent = 'Already verified? Sign in to Hoosh on your phone. Otherwise, request a new email from the confirmation screen.';
  }
  document.title = title.textContent + ' · Hoosh';
})();
