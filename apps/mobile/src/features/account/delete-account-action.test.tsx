import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { ApiError } from '@/infrastructure/api/errors';
import type { AppRuntime } from '@/infrastructure/auth/runtime';
import { createAccountDataController } from '@/infrastructure/query/account-controller';
import { AccountDataProvider } from '@/infrastructure/query/account-data-provider';
import { AppRuntimeContext } from './app-runtime-context';
import { DeleteAccountAction } from './delete-account-action';

async function mount() {
  const account = { user_id: 'a46e48ad-c742-4e18-b57d-2c9a56544944', sessionGeneration: 1 };
  const request = jest.fn(async () => ({ deleted: true, apple_manual_revocation: false }));
  const finish = jest.fn();
  const runtime = {
    auth: {
      getSnapshot: () => ({ status: 'signed_in', sessionGeneration: 1, credentialStatus: 'ready',
        user: { user_id: account.user_id, email: 'fixture@example.test' } }),
      subscribe: () => () => {},
    },
    api: { configuration: { status: 'ready' }, getRecoveryState: () => 'ready',
      request: (path: string) => path === '/v1/me' ? Promise.resolve({ user_id: account.user_id }) : request() },
    accountDeletion: { hasAppleIdentity: () => false, finishAccountDeletion: finish },
  } as unknown as AppRuntime;
  const controller = createAccountDataController(runtime.auth, runtime.api);
  await render(<AppRuntimeContext.Provider value={runtime}>
    <AccountDataProvider controller={controller}><DeleteAccountAction /></AccountDataProvider>
  </AppRuntimeContext.Provider>);
  await fireEvent.press(await screen.findByRole('button', { name: 'Delete account' }));
  await screen.findByText(/Permanently delete the Hoosh account for fixture@example.test/);
  return { account, request, finish };
}

it('identifies the account and permits cancellation without a request', async () => {
  const { request, finish } = await mount();
  await fireEvent.press(screen.getByRole('button', { name: 'Keep my account' }));
  expect(request).not.toHaveBeenCalled();
  expect(finish).not.toHaveBeenCalled();
  expect(screen.queryByText('Permanently delete account')).toBeNull();
});

it('waits for explicit confirmation and a deletion receipt before clearing the owner', async () => {
  const { account, request, finish } = await mount();
  let resolve!: (receipt: { deleted: boolean; apple_manual_revocation: boolean }) => void;
  request.mockImplementationOnce(() => new Promise(done => { resolve = done; }));
  await fireEvent.press(screen.getByRole('button', { name: 'Permanently delete account' }));
  await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
  expect(finish).not.toHaveBeenCalled();
  expect(screen.getByText('Keep my account')).toBeDisabled();
  await act(async () => resolve({ deleted: true, apple_manual_revocation: false }));
  expect(finish).toHaveBeenCalledWith(account, false);
});

it('keeps the account open when completion is uncertain', async () => {
  const { request, finish } = await mount();
  request.mockRejectedValueOnce(new ApiError('timeout', { requestMayHaveCommitted: true }));
  await fireEvent.press(screen.getByRole('button', { name: 'Permanently delete account' }));
  await screen.findByText(/couldn’t confirm deletion/);
  expect(request).toHaveBeenCalledTimes(1);
  expect(finish).not.toHaveBeenCalled();
});

it('offers support without clearing the account on a server missing the endpoint', async () => {
  const { request, finish } = await mount();
  request.mockRejectedValueOnce(new ApiError('invalid_response', { status: 404 }));
  await fireEvent.press(screen.getByRole('button', { name: 'Permanently delete account' }));
  await screen.findByText(/Account deletion is unavailable on this server/);
  expect(finish).not.toHaveBeenCalled();
});
