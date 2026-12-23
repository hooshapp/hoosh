import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { AuthScreen } from './AuthScreen';

const mockCancel = jest.fn();
const mockHandle = jest.fn();
const mockOpen = jest.fn();
const mockReplace = jest.fn();
const mockBegin = jest.fn();
const mockPending = { id: 'synthetic-oauth-flow', kind: 'oauth', phase: 'requested' };
jest.mock('expo-router', () => ({
  useRouter: () => ({ replace: mockReplace }),
  Link: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('@/infrastructure/auth/oauth-browser', () => ({ openOAuthBrowser: (...args: unknown[]) => mockOpen(...args) }));
jest.mock('@/infrastructure/auth/social-config', () => ({ socialConfig: { google: true, appleOAuth: true, appleNative: false } }));
jest.mock('./use-public-auth', () => ({
  usePublicAuth: () => ({
    snapshot: { status: 'signed_out' }, links: { pending: null },
    runtime: {
      authForms: { getLinkSnapshot: () => ({ pending: mockPending }), cancelLink: mockCancel },
      authLinks: { beginOAuth: mockBegin, handleCallback: mockHandle, getLastSignOutResult: () => null },
    },
  }),
}));
beforeEach(() => {
  jest.clearAllMocks();
  mockBegin.mockResolvedValue({ url: 'https://example.test/authorize', redirectUrl: 'disconnect-dev://auth/callback?flow=synthetic-oauth-flow', flowId: mockPending.id });
  mockOpen.mockResolvedValue(null);
  mockCancel.mockResolvedValue(undefined);
});

test('browser dismissal preserves the Android callback request until explicit cancellation', async () => {
  await render(<AuthScreen mode="sign-in" />);
  await fireEvent.press(screen.getByRole('checkbox'));
  await fireEvent.press(screen.getByRole('button', { name: 'Continue with Google' }));
  if (Platform.OS === 'android') {
    await screen.findByText('Finish signing in in the browser, or cancel this request and try again.');
    expect(mockCancel).not.toHaveBeenCalled();
  } else {
    await waitFor(() => expect(mockCancel).toHaveBeenCalledTimes(1));
  }
  expect(mockHandle).not.toHaveBeenCalled();
  expect(mockReplace).not.toHaveBeenCalled();
});

test('a successful browser return is validated and follows the session destination', async () => {
  const callback = 'disconnect-dev://auth/callback?flow=synthetic-oauth-flow&code=synthetic-code';
  mockOpen.mockResolvedValue(callback);
  mockHandle.mockResolvedValue('/(tabs)');
  await render(<AuthScreen mode="sign-in" />);
  await fireEvent.press(screen.getByRole('checkbox'));
  await fireEvent.press(screen.getByRole('button', { name: 'Continue with Google' }));
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/(tabs)'));
  expect(mockHandle).toHaveBeenCalledWith(callback);
  expect(mockCancel).not.toHaveBeenCalled();
});

test('new accounts require an affirmative age check before signup or Google', async () => {
  await render(<AuthScreen mode="sign-up" />);
  for (const name of ['Create account', 'Continue with Google']) {
    await fireEvent.press(screen.getByRole('button', { name }));
    expect(screen.getByText('Confirm that you are 18 or older to continue.')).toBeVisible();
    await fireEvent.press(screen.getByRole('checkbox'));
    expect(screen.queryByText('Confirm that you are 18 or older to continue.')).toBeNull();
    await fireEvent.press(screen.getByRole('checkbox'));
  }
  expect(mockBegin).not.toHaveBeenCalled();
});

test('offline legal documents open and close without starting authentication', async () => {
  await render(<AuthScreen mode="sign-up" />);
  for (const name of ['Terms of Use', 'Privacy Policy']) {
    await fireEvent.press(screen.getByRole("link", { name }));
    expect(screen.getByText('Hoosh ' + name)).toBeTruthy();
    expect(screen.getByText(/Effective December/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Done'));
  }
  expect(mockBegin).not.toHaveBeenCalled();
});

test('signup hides Apple when its provider is unavailable and keeps Google available', async () => {
  const { socialConfig } = jest.requireMock('@/infrastructure/auth/social-config');
  const original = socialConfig.appleOAuth;
  try {
    socialConfig.appleOAuth = false;
    await render(<AuthScreen mode="sign-up" />);
    expect(screen.queryByRole('button', { name: 'Continue with Apple' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
  } finally {
    socialConfig.appleOAuth = original;
  }
});
