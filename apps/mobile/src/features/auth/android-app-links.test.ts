import { afterEach, expect, it, vi } from 'vitest';
import { callbackBase, parsePendingLink, validateCallback, type PendingLink } from './link-flow';

afterEach(() => vi.unstubAllEnvs());

it('accepts only the current HTTPS handoff for a Play flow and retains PKCE flow matching', () => {
  const origin = 'https://api.hoosh.invalid';
  vi.stubEnv('EXPO_PUBLIC_API_BASE_URL', origin);
  vi.stubEnv('EXPO_PUBLIC_HOOSH_ANDROID_CALLBACK', origin + '/auth/callback');
  const flow = '12345678901234567890';
  const pending: PendingLink = {
    id: flow, kind: 'signup', phase: 'requested', createdAt: Date.now(), lastSentAt: Date.now(),
    email: 'fixture@example.test', redirectUrl: callbackBase() + '?flow=' + flow,
  };
  const valid = pending.redirectUrl + '&code=demo';
  expect(parsePendingLink(JSON.stringify(pending))).toEqual(pending);
  expect(validateCallback(valid, pending)).toBe('demo');
  for (const value of [valid.replace(origin, 'https://other.invalid'), valid.replace(flow, flow + '2'),
    valid.replace(origin + '/auth', 'disconnect-dev://auth'), valid + '&code=again']) {
    expect(() => validateCallback(value, pending)).toThrow();
  }
  vi.stubEnv('EXPO_PUBLIC_HOOSH_ANDROID_CALLBACK', 'https://other.invalid/auth/callback');
  expect(() => callbackBase()).toThrow();
});
