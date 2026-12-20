import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { SettingsPatch, SettingsView } from '@disconnect/contracts';
import { AcceptedPlanUnavailable } from './activate-accepted-plan';
import { SetupPlanSave } from './setup-plan-save';
import type { OnboardingProgress } from './progress-repository';
const mockSubmit = jest.fn(), mockRefetch = jest.fn(), mockActivate = jest.fn();
jest.mock('./activate-accepted-plan', () => ({ ...jest.requireActual('./activate-accepted-plan'), activateAcceptedPlan: (...args: unknown[]) => mockActivate(...args) }));
jest.mock('@/features/protection/native-owner-boundary', () => ({ useIOSSelectionDevice: () => mockIOS, useNativeOwner: () => ({ owner: 'qa:00000000-0000-4000-8000-000000000001' }) }));
jest.mock('@/features/plans/account-weekly-plan', () => ({ weeklyPort: () => ({}) }));
let mockIOS: { readStatus: jest.Mock; readSelection: jest.Mock } | null = null;
let mockSuccess: (response: { settings: SettingsView }, patch: SettingsPatch) => void;
let mockError: () => void;
const mockScope = { canRun: () => true, isCurrent: () => true, assertCurrent: () => undefined };
jest.mock('@/infrastructure/query/account-data-provider', () => ({ useAccountData: () => ({ scope: mockScope, availability: 'ready' }) }));
jest.mock('@/features/settings/settings-query', () => ({
  useSettingsQuery: () => ({ data: { settings: null }, refetch: mockRefetch }),
  useSettingsMutation: (options: { onSuccess: typeof mockSuccess; onError: typeof mockError }) => {
    mockSuccess = options.onSuccess; mockError = options.onError;
    return { submit: mockSubmit };
  },
}));
const plan = { weekdays: [0], hours: { start_local: '09:00', end_local: '22:00', next_day: false }, timezone_id: 'UTC', session_count: 2, session_minutes: 15 };
const progress: OnboardingProgress = { version: 1, step: 'review', questionsCompleted: true, selectionRevision: 3,
  activities: { selected_activity_ids: ['reading'], custom_text: null }, planDraft: plan };
const saved = { user_id: 'a', revision: 1, activities: progress.activities, plan_draft: plan, onboarding_stage: 'complete' } as SettingsView;
beforeEach(() => { jest.clearAllMocks(); mockIOS = null; mockActivate.mockResolvedValue(undefined); mockRefetch.mockResolvedValue({ data: { settings: null } }); });
it('saves the chosen plan once and advances directly to completion checkpoint after acknowledgment', async () => {
  const record = jest.fn(async (_next: OnboardingProgress, _attempt?: SettingsPatch) => true);
  await render(<SetupPlanSave progress={progress} busy={false} record={record} onEdit={jest.fn()} />);
  await waitFor(() => expect(mockSubmit).toHaveBeenCalledTimes(1));
  const patch = mockSubmit.mock.calls[0][0];
  await act(async () => mockSuccess({ settings: saved }, patch));
  expect(record).toHaveBeenLastCalledWith(expect.objectContaining({ step: 'complete', settingsRevision: 1, settingsAttempt: undefined }), patch);
  expect(screen.queryByText('Check latest settings')).toBeNull();
  expect(screen.queryByText('Latest account settings')).toBeNull();
});
it('readback of an uncertain committed save completes without repeating its write or asking comparison questions', async () => {
  mockRefetch.mockResolvedValue({ data: { settings: saved } });
  const attempt = { expected_revision: 0, activities: progress.activities, plan_draft: plan, onboarding_stage: 'complete' as const };
  const record = jest.fn(async (_next: OnboardingProgress, _attempt?: SettingsPatch) => true);
  await render(<SetupPlanSave progress={{ ...progress, settingsAttempt: attempt }} busy={false} record={record} onEdit={jest.fn()} />);
  await waitFor(() => expect(record).toHaveBeenCalledWith(expect.objectContaining({ step: 'complete' }), attempt));
  expect(mockSubmit).not.toHaveBeenCalled();
});
it('a rejected save stays on the existing suggestion and never claims completion', async () => {
  const record = jest.fn(async (_next: OnboardingProgress, _attempt?: SettingsPatch) => true);
  await render(<SetupPlanSave progress={progress} busy={false} record={record} onEdit={jest.fn()} />);
  await waitFor(() => expect(mockSubmit).toHaveBeenCalledTimes(1));
  await act(async () => mockError());
  expect(screen.getByRole('button', { name: 'Go with suggestion' })).toBeTruthy();
  expect(screen.queryByText('Check latest settings')).toBeNull();
  expect(record.mock.calls.some(([value]) => value.step === 'complete' || value.step === 'permission')).toBe(false);
  await fireEvent.press(screen.getByRole('button', { name: 'Go with suggestion' }));
  await waitFor(() => expect(mockSubmit).toHaveBeenCalledTimes(2));
});

it('does not show completion until native activation is verified', async () => {
  let confirm!: () => void;
  mockActivate.mockImplementationOnce(() => new Promise<void>(resolve => { confirm = resolve; }));
  const record = jest.fn(async (_next: OnboardingProgress, _attempt?: SettingsPatch) => true);
  await render(<SetupPlanSave progress={progress} busy={false} record={record} onEdit={jest.fn()} />);
  await waitFor(() => expect(mockSubmit).toHaveBeenCalledTimes(1));
  await act(async () => mockSuccess({ settings: saved }, mockSubmit.mock.calls[0][0]));
  expect(mockActivate).toHaveBeenCalledWith(expect.objectContaining({ draft: plan, selectionRevision: 3 }));
  expect(record.mock.calls.some(([value]) => value.step === 'complete' || value.step === 'permission')).toBe(false);
  await act(async () => confirm());
  expect(record.mock.calls.some(([value]) => value.step === 'complete')).toBe(true);
});
it('a native activation failure keeps the existing suggestion and never completes', async () => {
  mockActivate.mockRejectedValueOnce(new Error('Device unavailable'));
  const record = jest.fn(async (_next: OnboardingProgress, _attempt?: SettingsPatch) => true);
  const leave = jest.fn();
  await render(<SetupPlanSave progress={progress} busy={false} record={record} onEdit={jest.fn()} onLeave={leave} />);
  await waitFor(() => expect(mockSubmit).toHaveBeenCalledTimes(1));
  await act(async () => mockSuccess({ settings: saved }, mockSubmit.mock.calls[0][0]));
  expect(screen.getByText('Couldn’t confirm that app protection started. Try applying your saved plan again.')).toBeTruthy();
  expect(record.mock.calls.some(([value]) => value.step === 'complete' || value.step === 'permission')).toBe(false);
  await fireEvent.press(screen.getByRole('button', { name: 'Skip' }));
  expect(leave).toHaveBeenCalledTimes(1);
});

it('returns to the suggestion if iOS never confirms protection', async () => {
  jest.useFakeTimers();
  try {
    mockActivate.mockImplementationOnce(() => new Promise<void>(() => undefined));
    const record = jest.fn(async (_next: OnboardingProgress, _attempt?: SettingsPatch) => true);
    const view = await render(<SetupPlanSave progress={progress} busy={false} record={record} onEdit={jest.fn()} />);
    await waitFor(() => expect(mockSubmit).toHaveBeenCalledTimes(1));
    await act(async () => mockSuccess({ settings: saved }, mockSubmit.mock.calls[0][0]));
    await act(async () => jest.advanceTimersByTime(15000));
    expect(screen.getByText('Couldn’t confirm that app protection started. Try applying your saved plan again.')).toBeTruthy();
    expect(record.mock.calls.some(([value]) => value.step === 'complete' || value.step === 'permission')).toBe(false);
    await view.unmount();
  } finally {
    jest.useRealTimers();
  }
});

it('saves questionnaire answers to the account while preserving the chosen nudge tone', async () => {
  const existing = { ...saved, onboarding_stage: 'ready_for_plan', personalization: { age: null, gender: null, nudge_tone: 'Playful' } };
  mockRefetch.mockResolvedValue({ data: { settings: existing } });
  const answers = { index: 4, age: 23, gender: 'Female' as const, apps: [], nativeTargetCount: 2, hobbies: ['Reading'] };
  await render(<SetupPlanSave progress={{ ...progress, questions: answers }} busy={false} record={jest.fn(async () => true)} onEdit={jest.fn()} />);
  await waitFor(() => expect(mockSubmit).toHaveBeenCalledWith({
    expected_revision: 1, personalization: { age: 23, gender: 'Female', nudge_tone: 'Playful' }, onboarding_stage: 'complete',
  }));
});

it('distinguishes a gated build from a permission failure', async () => {
  mockActivate.mockRejectedValueOnce(new AcceptedPlanUnavailable('build'));
  mockRefetch.mockResolvedValue({ data: { settings: saved } });
  await render(<SetupPlanSave progress={progress} busy={false} record={jest.fn()} onEdit={jest.fn()} />);
  await screen.findByText('This build can save plans. App blocking requires the physical-device test build.');
  expect(screen.queryByRole('button', { name: 'Review Screen Time access' })).toBeNull();
});

it('offers Screen Time recovery without attempting activation when authorization is missing', async () => {
  mockIOS = { readStatus: jest.fn(async () => ({ authorization: 'denied' })), readSelection: jest.fn() };
  mockRefetch.mockResolvedValue({ data: { settings: saved } });
  await render(<SetupPlanSave progress={progress} busy={false} record={jest.fn()} onEdit={jest.fn()} />);
  await screen.findByRole('button', { name: 'Review Screen Time access' });
  expect(mockIOS.readSelection).not.toHaveBeenCalled();
  expect(mockActivate).not.toHaveBeenCalled();
  expect(screen.getByText('Allow Screen Time access to apply your saved plan.')).toBeTruthy();
});
