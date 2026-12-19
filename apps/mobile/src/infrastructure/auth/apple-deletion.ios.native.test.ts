import * as Apple from 'expo-apple-authentication';
import { appleDeletionCode } from './apple-deletion.ios';

jest.mock('expo-apple-authentication', () => ({ isAvailableAsync: async () => true, signInAsync: jest.fn() }));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'state' }));

it('uses a new Apple grant for deletion without requesting profile data', async () => {
  jest.mocked(Apple.signInAsync).mockResolvedValue({
    state: 'state', authorizationCode: 'grant',
  } as Apple.AppleAuthenticationCredential);
  await expect(appleDeletionCode()).resolves.toBe('grant');
  expect(Apple.signInAsync).toHaveBeenCalledWith({ state: 'state', requestedScopes: [] });
});

it('rejects a different Apple request and respects cancellation', async () => {
  jest.mocked(Apple.signInAsync).mockResolvedValueOnce({
    state: 'other', authorizationCode: 'grant',
  } as Apple.AppleAuthenticationCredential).mockRejectedValueOnce({ code: 'ERR_REQUEST_CANCELED' });
  await expect(appleDeletionCode()).rejects.toMatchObject({ reason: 'not_ready' });
  await expect(appleDeletionCode()).rejects.toMatchObject({ name: 'AuthCancelledError' });
});
