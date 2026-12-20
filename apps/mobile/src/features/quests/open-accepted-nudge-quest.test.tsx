import { act, screen } from '@testing-library/react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import { AppState, Text } from 'react-native';
import { useIOSSelectionDevice, useNativeOwner } from '@/features/protection/native-owner-boundary';
import { useOptionalAccountData } from '@/infrastructure/query/account-data-provider';
import { OpenAcceptedNudgeQuest } from './open-accepted-nudge-quest';
import type { PendingNudgeQuest } from '@/infrastructure/native/ios-selection-device';

jest.mock('@/features/protection/native-owner-boundary', () => ({ useNativeOwner: jest.fn(), useIOSSelectionDevice: jest.fn() }));
jest.mock('@/infrastructure/query/account-data-provider', () => ({ useOptionalAccountData: jest.fn() }));

const pending = {
  id: '3e827bd6-2faa-588d-8318-4bbe4d56e0e0',
  encounter: '00000000-0000-4000-8000-000000000002',
};
const originalAppState = AppState.currentState;

afterEach(() => { AppState.currentState = originalAppState; });

async function mount(initial: PendingNudgeQuest | null, android = false) {
  AppState.currentState = 'active';
  const setQueryData = jest.fn();
  const scope = { isCurrent: () => true, key: (...parts: string[]) => parts, client: { setQueryData } };
  const read = jest.fn<Promise<PendingNudgeQuest | null>, []>().mockResolvedValue(initial);
  let notify = () => {};
  jest.mocked(useOptionalAccountData).mockReturnValue({ scope } as unknown as ReturnType<typeof useOptionalAccountData>);
  jest.mocked(useNativeOwner).mockReturnValue(android ? {
    owner: 'android-owner', port: { pendingNudgeQuest: read },
  } as unknown as ReturnType<typeof useNativeOwner> : null);
  jest.mocked(useIOSSelectionDevice).mockReturnValue(android ? null : {
    pendingNudgeQuest: read,
    subscribe(listener: () => void) { notify = listener; return () => {}; },
  } as unknown as ReturnType<typeof useIOSSelectionDevice>);
  function Root() {
    return <><Stack /><OpenAcceptedNudgeQuest /></>;
  }
  function Quest() {
    const { id, nudge } = useLocalSearchParams();
    return <Text>{`${id} / ${nudge}`}</Text>;
  }
  await renderRouter({ _layout: Root, index: () => <Text>Home</Text>, 'quest/[id]': Quest });
  return { read, notify: () => notify(), setQueryData };
}

it('opens the saved quest when the native acceptance predates React startup', async () => {
  await mount(pending);
  await screen.findByText(`${pending.id} / ${pending.encounter}`);
});

it('opens a warm acceptance once even if multiple status events report the same choice', async () => {
  const app = await mount(null);
  await screen.findByText('Home');
  app.read.mockResolvedValue(pending);
  await act(async () => { app.notify(); app.notify(); });
  await screen.findByText(`${pending.id} / ${pending.encounter}`);
  await act(async () => router.back());
  await screen.findByText('Home');
});

it('keeps the exact notification activity in the account cache while routing by ID', async () => {
  const activity = { ...pending, title: 'Get ready for “Portfolio review”' };
  const app = await mount(activity);
  await screen.findByText(`${pending.id} / ${pending.encounter}`);
  expect(app.setQueryData).toHaveBeenCalledWith(['nudge-quest-handoff', pending.id, pending.encounter], activity);
  expect(screen).toHavePathname(`/quest/${pending.id}`);
});

it('opens an Android acceptance through the signed-in owner and keeps the title out of the URL', async () => {
  const activity = { ...pending, title: 'Study for the final' };
  const app = await mount(activity, true);
  await screen.findByText(`${pending.id} / ${pending.encounter}`);
  expect(app.read).toHaveBeenCalledWith('android-owner');
  expect(app.setQueryData).toHaveBeenCalledWith(['nudge-quest-handoff', pending.id, pending.encounter], activity);
});
