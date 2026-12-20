import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import type { NativeOwner } from '@/features/protection/native-owner-boundary';
import { isRecord } from '../api/errors';
import type { AccountScope } from '@/infrastructure/query/account-scope';

export const androidGoogleSources = ['calendar', 'tasks'] as const;
export type AndroidGoogleSource = typeof androidGoogleSources[number];
export type AndroidGoogleStatus = 'off' | 'connected' | 'permission' | 'unavailable';
type GoogleAction = 'status' | 'connect' | 'restore' | 'disconnect';

const keychain = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
const operations = new Map<string, Promise<AndroidGoogleStatus>>();

export async function androidGoogleConnection(
  native: NativeOwner,
  scope: AccountScope,
  source: AndroidGoogleSource,
  action: GoogleAction,
): Promise<AndroidGoogleStatus> {
  const method = native.port.androidGoogleSource;
  if (!method) return 'off';
  const owner = native.owner;
  const keyHash = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, owner);
  const key = `hoosh.android.google.${keyHash}.${source}`;
  const previous = operations.get(key);
  if (previous && action === 'status') return previous;
  const run = async (): Promise<AndroidGoogleStatus> => {
    scope.assertCurrent();
    const binding = action === 'restore' ? await SecureStore.getItemAsync(key, keychain) : null;
    // Older bindings predate the disclosure. Never reconnect those in the background.
    const saved = binding?.startsWith('v2:') ? binding.slice(3) : null;
    if (binding && !saved) await SecureStore.deleteItemAsync(key, keychain);
    if (action === 'restore' && !saved) return 'off';
    scope.assertCurrent();
    if (action === 'disconnect') await SecureStore.deleteItemAsync(key, keychain);
    scope.assertCurrent();
    const token = await native.port.interventionOpen(owner);
    if (typeof token !== 'string') return 'unavailable';
    try {
      scope.assertCurrent();
      const result = await method(owner, token, source, action, saved);
      scope.assertCurrent();
      if (!isRecord(result)) return 'unavailable';
      switch (result.status) {
        case 'connected':
          if (action === 'connect' && typeof result.account === 'string' && result.account.length > 0) {
            try {
              await SecureStore.setItemAsync(key, `v2:${result.account}`, keychain);
            } catch {
              await method(owner, token, source, 'disconnect', null);
              return 'unavailable';
            }
          }
          return 'connected';
        case 'off': return 'off';
        case 'permission':
        case 'unavailable':
          return result.status;
        default: return 'unavailable';
      }
    } finally {
      await native.port.interventionRelease(owner, token);
    }
  };
  const operation = previous ? previous.catch(() => undefined).then(run) : run();
  operations.set(key, operation);
  try {
    return await operation;
  } finally {
    if (operations.get(key) === operation) operations.delete(key);
  }
}

/** Wait for any last account-selection write before removing the two device bindings. */
export async function eraseGoogleBindings(owner: string) {
  const keyHash = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, owner);
  for (const source of androidGoogleSources) {
    const key = `hoosh.android.google.${keyHash}.${source}`;
    await operations.get(key)?.catch(() => undefined);
    await SecureStore.deleteItemAsync(key, keychain);
  }
}
