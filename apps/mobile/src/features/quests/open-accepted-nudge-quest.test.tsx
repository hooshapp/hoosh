import { act, screen } from '@testing-library/react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import { AppState, Text } from 'react-native';
import { useIOSSelectionDevice } from '@/features/protection/native-owner-boundary';
import { useOptionalAccountData } from '@/infrastructure/query/account-data-provider';
import { OpenAcceptedNudgeQuest } from './open-accepted-nudge-quest';

jest.mock('@/features/protection/native-owner-boundary', () => ({ useIOSSelectionDevice: jest.fn() }));
jest.mock('@/infrastructure/query/account-data-provider', () => ({ useOptionalAccountData: jest.fn() }));

const pending = {
  id: '3e827bd6-2faa-588d-8318-4bbe4d56e0e0',
  encounter: '00000000-0000-4000-8000-000000000002',
};
const originalAppState = AppState.currentState;

afterEach(() => { AppState.currentState = originalAppState; });

async function mount(initial: typeof pending | null) {
  AppState.currentState = 'active';
  const scope = { isCurrent: jest.fn(() => true) };
  const read = jest.fn<Promise<typeof pending | null>, []>().mockResolvedValue(initial);
  let notify = () => {};
  jest.mocked(useOptionalAccountData).mockReturnValue({ scope } as unknown as ReturnType<typeof useOptionalAccountData>);
  jest.mocked(useIOSSelectionDevice).mockReturnValue({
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
  return { read, notify: () => notify() };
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
