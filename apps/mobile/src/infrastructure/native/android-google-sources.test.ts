import { beforeEach, expect, it, vi } from 'vitest';
import type { NativeOwner } from '@/features/protection/native-owner-boundary';
import type { AccountScope } from '@/infrastructure/query/account-scope';
import { androidGoogleConnection, eraseGoogleBindings } from './android-google-sources';

const storage = vi.hoisted(() => new Map<string, string>());
vi.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'sha256' },
  digestStringAsync: async (_algorithm: string, value: string) => value,
}));
vi.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'device',
  getItemAsync: async (key: string) => storage.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => { storage.set(key, value); },
  deleteItemAsync: async (key: string) => { storage.delete(key); },
}));

function fixture(owner = 'fixture.a') {
  const command = vi.fn(async () => ({ status: 'connected', account: 'qa@example.test' }));
  const release = vi.fn(async () => undefined);
  const assertCurrent = vi.fn();
  const native = { owner, port: {
    androidGoogleSource: command,
    interventionOpen: vi.fn(async () => 'lease'),
    interventionRelease: release,
  } } as unknown as NativeOwner;
  const scope = { assertCurrent } as unknown as AccountScope;
  return { native, scope, command, release, assertCurrent };
}

beforeEach(() => storage.clear());

it('persists each read-only source under its own owner and restores the selected account', async () => {
  const a = fixture();
  const b = fixture('fixture.b');
  await expect(androidGoogleConnection(a.native, a.scope, 'calendar', 'connect')).resolves.toBe('connected');
  await expect(androidGoogleConnection(a.native, a.scope, 'tasks', 'restore')).resolves.toBe('off');
  await expect(androidGoogleConnection(b.native, b.scope, 'calendar', 'restore')).resolves.toBe('off');
  await androidGoogleConnection(a.native, a.scope, 'tasks', 'connect');
  await androidGoogleConnection(a.native, a.scope, 'calendar', 'restore');
  expect(a.command).toHaveBeenLastCalledWith(a.native.owner, 'lease', 'calendar', 'restore', 'qa@example.test');
  expect(b.command).not.toHaveBeenCalled();
  expect(a.release).toHaveBeenCalledTimes(3);
});

it('clears one source without disconnecting the other', async () => {
  const a = fixture();
  await androidGoogleConnection(a.native, a.scope, 'calendar', 'connect');
  await androidGoogleConnection(a.native, a.scope, 'tasks', 'connect');
  a.command.mockResolvedValueOnce({ status: 'off', account: '' });
  await expect(androidGoogleConnection(a.native, a.scope, 'calendar', 'disconnect')).resolves.toBe('off');
  await expect(androidGoogleConnection(a.native, a.scope, 'calendar', 'restore')).resolves.toBe('off');
  await expect(androidGoogleConnection(a.native, a.scope, 'tasks', 'restore')).resolves.toBe('connected');
});

it('discards consent that returns after the Hoosh account changes', async () => {
  const a = fixture();
  a.command.mockImplementationOnce(async () => {
    a.assertCurrent.mockImplementation(() => { throw new Error('retired owner'); });
    return { status: 'connected', account: 'qa@example.test' };
  });
  await expect(androidGoogleConnection(a.native, a.scope, 'tasks', 'connect')).rejects.toThrow('retired owner');
  expect(storage.size).toBe(0);
  expect(a.release).toHaveBeenCalledWith(a.native.owner, 'lease');
});

it('removes both Google bindings only for the deleted account', async () => {
  const a = fixture(), b = fixture('fixture.b');
  for (const f of [a, b]) {
    await androidGoogleConnection(f.native, f.scope, 'calendar', 'connect');
    await androidGoogleConnection(f.native, f.scope, 'tasks', 'connect');
  }
  await eraseGoogleBindings(a.native.owner);
  expect([...storage.keys()]).toEqual(['hoosh.android.google.fixture.b.calendar', 'hoosh.android.google.fixture.b.tasks']);
});

it('does not restore a pre-disclosure Google account until the user connects again', async () => {
  const a = fixture();
  storage.set('hoosh.android.google.fixture.a.calendar', 'old@example.test');
  await expect(androidGoogleConnection(a.native, a.scope, 'calendar', 'restore')).resolves.toBe('off');
  expect(a.command).not.toHaveBeenCalled();
  expect(storage.size).toBe(0);
});
