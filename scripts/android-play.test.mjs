import { test } from 'node:test';
import assert from 'node:assert/strict';
import { playConfig } from './android-play.mjs';
const config = {
  HOOSH_PLAY_PACKAGE: 'com.hoosh.fixture',
  HOOSH_PLAY_VERSION_CODE: '12', HOOSH_PLAY_VERSION_NAME: '1.1.0',
  HOOSH_APPROVED_AUTH_PROJECT: 'fixture',
  EXPO_PUBLIC_API_BASE_URL: 'https://api.hooshfixture.org',
  EXPO_PUBLIC_SUPABASE_URL: 'https://fixture.supabase.co',
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fixture',
};
test('Play routing comes from a single origin and Google scopes default off', () => {
  const result = playConfig({ ...config, OPENAI_API_KEY: 'unrelated' });
  assert.equal(result.EXPO_PUBLIC_HOOSH_ANDROID_CALLBACK, 'https://api.hooshfixture.org/auth/callback');
  assert.equal(result.EXPO_PUBLIC_HOOSH_DIRECT_GOOGLE, 'false');
  assert.equal(result.OPENAI_API_KEY, undefined);
});
test('Play configuration rejects development values, auth mismatches and malformed versions', () => {
  for (const patch of [
    { HOOSH_PLAY_PACKAGE: 'com.hoosh.disconnect.dev' }, { HOOSH_PLAY_PACKAGE: 'com.hoosh.rehearsal' },
    { HOOSH_PLAY_VERSION_NAME: '0.0.0' }, { HOOSH_PLAY_VERSION_CODE: '0' },
    { HOOSH_APPROVED_AUTH_PROJECT: 'other' }, { EXPO_PUBLIC_API_BASE_URL: 'http://localhost:8000' },
    { EXPO_PUBLIC_API_BASE_URL: 'https://api.hoosh.invalid' },
    { EXPO_PUBLIC_API_BASE_URL: 'https://hoosh-api-staging.onrender.com' },
    { EXPO_PUBLIC_HOOSH_VERIFICATION_PAGE: 'true' }, { EXPO_PUBLIC_HOOSH_DIRECT_GOOGLE: 'yes' },
  ]) assert.throws(() => playConfig({ ...config, ...patch }));
});

test('only the approved shared Render and Auth pairing gets the staging hostname exception', () => {
  const shared = {
    ...config,
    EXPO_PUBLIC_API_BASE_URL: 'https://hoosh-api-staging.onrender.com',
    HOOSH_APPROVED_AUTH_PROJECT: 'eaisvwqfbgdkzdfmxkvm',
    EXPO_PUBLIC_SUPABASE_URL: 'https://eaisvwqfbgdkzdfmxkvm.supabase.co',
  };
  assert.equal(playConfig(shared).EXPO_PUBLIC_HOOSH_ANDROID_CALLBACK,
    'https://hoosh-api-staging.onrender.com/auth/callback');
  for (const patch of [
    { EXPO_PUBLIC_SUPABASE_URL: config.EXPO_PUBLIC_SUPABASE_URL },
    { EXPO_PUBLIC_API_BASE_URL: 'https://other-staging.onrender.com' },
    { EXPO_PUBLIC_API_BASE_URL: 'https://hoosh-api-staging.onrender.com.example.org' },
    { HOOSH_PLAY_PACKAGE: 'com.hoosh.rehearsal' },
    { HOOSH_PLAY_PACKAGE: 'com.hoosh.disconnect.dev' },
  ]) assert.throws(() => playConfig({ ...shared, ...patch }));
});
