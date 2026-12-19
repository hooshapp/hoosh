import { fireEvent, render, screen } from '@testing-library/react-native';
import { QuickNudgeQuest } from './quick-nudge-quest';
import type { QuestDraft } from './quest-draft';

jest.mock('./managed-quest-editor', () => {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  const { questDuration } = jest.requireActual<typeof import('./quest-draft')>('./quest-draft');
  return {
    ManagedQuestEditor: ({ initialDraft }: { initialDraft: QuestDraft }) => (
      <Text>{`${initialDraft.title} · ${questDuration(initialDraft)} minutes to schedule`}</Text>
    ),
  };
});

const title = 'Make a rough sketch of something nearby';

it('starts the exact activity and clears it on Done', async () => {
  const onStart = jest.fn(async () => Date.now());
  const onDismiss = jest.fn(async () => {});
  await render(<QuickNudgeQuest title={title} encounter="sample" onStart={onStart} onDismiss={onDismiss} />);
  expect(screen.getByText(title)).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: 'Start now' }));
  await screen.findByRole('timer');
  expect(onStart).toHaveBeenCalledWith('sample');
  expect(screen.getByText(title)).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
  expect(onDismiss).toHaveBeenCalledTimes(1);
});

it('opens the scheduler with the same five-minute activity only on request', async () => {
  const onStart = jest.fn();
  await render(<QuickNudgeQuest title={title} encounter="sample" onStart={onStart} onDismiss={async () => {}} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Schedule for later' }));
  expect(screen.getByText(`${title} · 5 minutes to schedule`)).toBeVisible();
  expect(onStart).not.toHaveBeenCalled();
});

it('restores a finished timer after returning to the app', async () => {
  await render(<QuickNudgeQuest title={title} encounter="sample" initialStart={Date.now() - 301_000} onDismiss={async () => {}} />);
  expect(screen.getByText('Timer finished')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Start now' })).toBeNull();
});

it('keeps the bonus locked until the timer ends and requires confirmation', async () => {
  const onComplete = jest.fn(async () => {});
  const onDismiss = jest.fn(async () => {});
  const props = { title, encounter: 'sample', onComplete, onDismiss };
  const view = await render(<QuickNudgeQuest {...props} initialStart={Date.now()} />);
  expect(screen.getByRole('button', { name: 'Done · +35 credits' })).toBeDisabled();
  await view.unmount();
  await render(<QuickNudgeQuest {...props} initialStart={Date.now() - 301000} />);
  expect(onComplete).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', { name: 'Done · +35 credits' }));
  expect(onComplete).toHaveBeenCalledTimes(1);
  expect(onDismiss).toHaveBeenCalledTimes(1);
});
