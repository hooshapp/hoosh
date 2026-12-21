import { render, screen, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Index from '@/app/index';

const mockRouter = { replace: jest.fn() };
const mockAuth = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => mockRouter }));
jest.mock('@/features/auth/use-public-auth', () => ({ usePublicAuth: () => mockAuth() }));
jest.mock('@/app/(auth)/confirm-email', () => () => null);
jest.mock('@/features/auth/EmailFlows', () => ({}));
jest.mock('@/features/auth/CallbackScreens', () => ({}));
jest.mock('@/features/auth/AuthScreen', () => ({ AuthScreen: () => require('react').createElement(require('react-native').Text, null, 'Sign in') }));
jest.mock('./IntroSurface', () => ({ IntroSurface: require('react-native').View }));
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true, default: { getItem: jest.fn() },
}));

function signedOut(remoteRevocation = 'confirmed', notice: string | null = null) {
  mockAuth.mockReturnValue({
    links: {}, snapshot: { status: 'signed_out' },
    runtime: {
      authLinks: { getLastSignOutResult: () => ({ remoteRevocation }), canResetPassword: () => false },
      accountDeletion: { getDeletionNotice: () => notice },
    },
  });
  return render(<Index />);
}

it('shows an unseen introduction after normal sign-out', async () => {
  jest.mocked(AsyncStorage.getItem).mockResolvedValue(null);
  await signedOut();
  await screen.findByText('scroll rapidly to unlock app');
  expect(mockRouter.replace).not.toHaveBeenCalled();
});

it('sends returning users to sign-in after normal sign-out', async () => {
  jest.mocked(AsyncStorage.getItem).mockResolvedValue('seen');
  await signedOut();
  await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith('/(auth)/sign-in'));
});

it.each([['unconfirmed', null], ['confirmed', 'deleted']] as const)('preserves sign-in notices for %s %s', async (result, notice) => {
  await signedOut(result, notice);
  expect(screen.getByText('Sign in')).toBeOnTheScreen();
  expect(AsyncStorage.getItem).not.toHaveBeenCalled();
});
