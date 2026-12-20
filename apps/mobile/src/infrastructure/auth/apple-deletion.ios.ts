import * as Apple from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';

import { AuthCancelledError, AuthUnavailableError } from './errors';

/** One-time authorization code only. Do not replace the active Supabase session. */
export async function appleDeletionCode(): Promise<string | null> {
  if (!await Apple.isAvailableAsync()) return null;
  const state = Crypto.randomUUID();
  try {
    const result = await Apple.signInAsync({ state, requestedScopes: [] });
    if (result.state !== state || !result.authorizationCode) throw new AuthUnavailableError('not_ready');
    return result.authorizationCode;
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ERR_REQUEST_CANCELED')
      throw new AuthCancelledError();
    throw new AuthUnavailableError('not_ready');
  }
}
