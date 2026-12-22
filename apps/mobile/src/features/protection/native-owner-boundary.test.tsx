import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { QueryClient } from '@tanstack/react-query';
import { Text } from 'react-native';
import { AIConsentProvider, AISettings } from '@/features/legal/AIConsent';
import { saveAIChoice } from '@/features/legal/ai-choice';
import { AppRuntimeContext } from '@/features/account/app-runtime-context';
import type { AppRuntime } from '@/infrastructure/auth/runtime';
import { NativeOwnerBoundary, useNativeOwner } from './native-owner-boundary';
const A = '00000000-0000-4000-8000-000000000001', B = '00000000-0000-4000-8000-000000000002';
let mockIdentity: { user_id: string; email: null } | undefined;
let mockScope = { id: 1, account: { user_id: A, sessionGeneration: 1 } };
let mockLifecycleEnabled = false;
let mockGlobalPortEnabled = true;
let mockAndroidCopyPort: object | undefined;
let mockNudgeTone = 'Direct';
const mockDevice = jest.fn();
const mockBeginSession = jest.fn(), mockEndSession = jest.fn(async (_token: string) => undefined);
jest.mock('@/infrastructure/native/native-owner-session', () => ({
  get nativeOwnerSession() { return mockLifecycleEnabled ? { begin: mockBeginSession, end: mockEndSession, device: mockDevice } : null; },
}));
const mockEnd = jest.fn(async (..._args: unknown[]) => undefined), mockSelectionEnd = jest.fn(async (..._args: unknown[]) => undefined);
const mockProductPort = {
  interventionEndOwner: (...args: unknown[]) => mockEnd(...args),
  selectionEndOwner: (...args: unknown[]) => mockSelectionEnd(...args),
};
jest.mock('@/infrastructure/native/product-ports', () => ({
  get productNativePort() { return mockGlobalPortEnabled ? mockAndroidCopyPort ?? mockProductPort : null; },
}));
jest.mock('@/infrastructure/query/account-data-provider', () => ({
  useAccountData: () => ({ scope: mockScope }),
  useAccountQuery: ([name]: [string]) => ({
    data: name === 'profile' ? { profile: { display_name: 'Private name' } } : { settings: {
      activities: { selected_activity_ids: ['reading'], custom_text: 'Private goal' },
      personalization: { nudge_tone: mockNudgeTone },
    } },
  }),
}));
jest.mock('@/features/account/identity-query', () => ({ useIdentityQuery: () => ({ data: mockIdentity }) }));
function Consumer() { const binding = useNativeOwner(); return <Text>{binding?.owner ?? 'No verified device owner'}</Text>; }
function Host() {
  return <AppRuntimeContext.Provider value={{ nativeNamespace: 'fixture' } as AppRuntime}><NativeOwnerBoundary><Consumer /></NativeOwnerBoundary></AppRuntimeContext.Provider>;
}
beforeEach(() => { mockGlobalPortEnabled = true; mockAndroidCopyPort = undefined; mockNudgeTone = 'Direct'; mockDevice.mockReturnValue(null); mockLifecycleEnabled = false; mockIdentity = undefined; mockScope = { id: 1, account: { user_id: A, sessionGeneration: 1 } }; });
it('never binds native state from SDK subject alone or a mismatched API identity', async () => {
  const view = await render(<Host />);
  expect(screen.getByText('No verified device owner')).toBeTruthy();
  mockIdentity = { user_id: B, email: null }; await view.rerender(<Host />);
  expect(screen.getByText('No verified device owner')).toBeTruthy();
  mockIdentity = { user_id: A, email: null }; await view.rerender(<Host />);
  expect(screen.getByText(`fixture:${A}`)).toBeTruthy();
});
it('retires only old account handles/drafts without erasing installed restrictions', async () => {
  mockIdentity = { user_id: A, email: null };
  const view = await render(<Host />);
  mockScope = { id: 2, account: { user_id: B, sessionGeneration: 2 } };
  await view.rerender(<Host />);
  expect(screen.getByText('No verified device owner')).toBeTruthy();
  await act(async () => {});
  expect(mockEnd).toHaveBeenCalledWith(`fixture:${A}`, false);
  expect(mockSelectionEnd).toHaveBeenCalledWith(`fixture:${A}`, false);
  expect(mockEnd).not.toHaveBeenCalledWith(`fixture:${B}`, true);
});
it('preserves the local binding on routine same-account query updates', async () => {
  mockIdentity = { user_id: A, email: null };
  const view = await render(<Host />);
  mockIdentity = { user_id: A, email: null };
  await view.rerender(<Host />);
  expect(mockEnd).not.toHaveBeenCalled();
  expect(screen.getByText(`fixture:${A}`)).toBeTruthy();
});
it('fences same-account session replacement and retires on unmount', async () => {
  mockIdentity = { user_id: A, email: null };
  const view = await render(<Host />);
  mockScope = { id: 2, account: { user_id: A, sessionGeneration: 2 } };
  await view.rerender(<Host />);
  expect(mockEnd).toHaveBeenCalledWith(`fixture:${A}`, false);
  await view.unmount();
  expect(mockEnd).toHaveBeenCalledTimes(2);
});

it('begins iOS lifecycle only after verified identity and ends the exact lease', async () => {
  mockLifecycleEnabled = true;
  mockBeginSession.mockResolvedValue('lease-a');
  const view = await render(<Host />);
  expect(mockBeginSession).not.toHaveBeenCalled();
  mockIdentity = { user_id: A, email: null };
  await view.rerender(<Host />);
  await act(async () => {});
  expect(mockBeginSession).toHaveBeenCalledWith('fixture', A);
  await view.unmount();
  expect(mockEndSession).toHaveBeenCalledWith('lease-a');
});
it('retires a lease that resolves after its account boundary unmounts', async () => {
  mockLifecycleEnabled = true;
  mockIdentity = { user_id: A, email: null };
  let resolve!: (token: string) => void;
  mockBeginSession.mockImplementation(() => new Promise<string>(done => { resolve = done; }));
  const view = await render(<Host />);
  await view.unmount();
  await act(async () => { resolve('late-lease'); });
  expect(mockEndSession).toHaveBeenCalledWith('late-lease');
});

it('binds the scoped iOS C04 port only after the existing verified lease resolves', async () => {
  mockGlobalPortEnabled = false; mockLifecycleEnabled = true;
  mockIdentity = { user_id: A, email: null };
  mockBeginSession.mockResolvedValue('ios-lease');
  mockDevice.mockReturnValue({ owner: `fixture:${A}`, generation: 1, productPort: { interventionEndOwner: jest.fn().mockResolvedValue(undefined), selectionEndOwner: jest.fn().mockResolvedValue(undefined) } });
  await render(<Host />);
  await act(async () => {});
  expect(mockDevice).toHaveBeenCalledWith('fixture', A, 'ios-lease', 1);
  expect(screen.getByText(`fixture:${A}`)).toBeTruthy();
});

const copy = { quarter: 'Put your book nearby.', halfway: 'Open the book.',
  three_quarters: 'Read the first line.', quest_title: 'Read one page' };

function androidCopyFixture(payload: unknown) {
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  const key = (...parts: unknown[]) => parts;
  const request = jest.fn(async (_path: string, options: { decode(value: unknown): unknown }) => options.decode(payload));
  Object.assign(mockScope, {
    client, key, canRun: () => true, isCurrent: () => true,
    read: (work: (op: { api: { request: typeof request }; signal: AbortSignal }) => unknown, signal: AbortSignal) =>
      work({ api: { request }, signal }),
  });
  const port = {
    ...mockProductPort,
    setAndroidShieldContext: jest.fn().mockResolvedValue(undefined),
    setNudgeTone: jest.fn().mockResolvedValue(undefined),
    interventionOpen: jest.fn().mockResolvedValue('fixture-token'),
    interventionRelease: jest.fn().mockResolvedValue(undefined),
    cacheGeneratedNudges: jest.fn().mockResolvedValue(undefined),
  };
  mockAndroidCopyPort = port;
  return { client, key: key('android-nudge-copy', 'reading', 'Direct'), port, request };
}

// Match the signed-in tree. Consent belongs to the current account on this device.
function NudgeHost() {
  const owner = mockScope.account.user_id;
  return <AIConsentProvider key={owner} owner={owner}><AISettings /><Host /></AIConsentProvider>;
}

afterEach(async () => { await saveAIChoice(A, false); });

it('skips generation before opt-in and stops new requests and cache writes after withdrawal', async () => {
  const { port, request } = androidCopyFixture(copy);
  mockIdentity = { user_id: A, email: null };
  const view = await render(<NudgeHost />);
  const toggle = screen.getByLabelText('Share with OpenAI on this device');
  await waitFor(() => expect(toggle).toBeEnabled());
  expect(port.setNudgeTone).toHaveBeenCalledWith(`fixture:${A}`, 'Direct');
  expect(request).not.toHaveBeenCalled();
  expect(port.interventionOpen).not.toHaveBeenCalled();

  await fireEvent(toggle, 'valueChange', true);
  await waitFor(() => expect(port.cacheGeneratedNudges).toHaveBeenCalledTimes(1));
  await fireEvent(toggle, 'valueChange', false);
  mockNudgeTone = 'Playful';
  await view.rerender(<NudgeHost />);
  await waitFor(() => expect(port.setNudgeTone).toHaveBeenCalledWith(`fixture:${A}`, 'Playful'));
  expect(request).toHaveBeenCalledTimes(1);
  expect(port.cacheGeneratedNudges).toHaveBeenCalledTimes(1);
});

it('passes the three generated lines to Android for the verified owner only', async () => {
  await saveAIChoice(A, true);
  const { port, request } = androidCopyFixture(copy);
  const view = await render(<NudgeHost />);
  expect(request).not.toHaveBeenCalled();
  mockIdentity = { user_id: A, email: null };
  await view.rerender(<NudgeHost />);
  await waitFor(() => expect(port.interventionRelease).toHaveBeenCalledWith(`fixture:${A}`, 'fixture-token'));
  expect(request).toHaveBeenCalledWith('/v1/recommendations/nudge-copy?activity=reading&tone=Direct', expect.any(Object));
  expect(port.setNudgeTone).toHaveBeenCalledWith(`fixture:${A}`, 'Direct');
  expect(port.cacheGeneratedNudges).toHaveBeenCalledWith(`fixture:${A}`, 'fixture-token', 'reading', 'Direct',
    [copy.quarter, copy.halfway, copy.three_quarters], expect.any(Number));
  mockNudgeTone = 'Playful';
  await view.rerender(<NudgeHost />);
  await waitFor(() => expect(port.cacheGeneratedNudges).toHaveBeenLastCalledWith(
    `fixture:${A}`, 'fixture-token', 'reading', 'Playful',
    [copy.quarter, copy.halfway, copy.three_quarters], expect.any(Number),
  ));
  expect(request).toHaveBeenLastCalledWith('/v1/recommendations/nudge-copy?activity=reading&tone=Playful', expect.any(Object));
  mockNudgeTone = 'Direct';
  await view.rerender(<NudgeHost />);
  await waitFor(() => expect(port.cacheGeneratedNudges).toHaveBeenLastCalledWith(
    `fixture:${A}`, 'fixture-token', 'reading', 'Direct',
    [copy.quarter, copy.halfway, copy.three_quarters], expect.any(Number),
  ));
  expect(request).toHaveBeenCalledTimes(2);
});

it.each([null, { ...copy, halfway: 'invalid\nline' }])('keeps the local copy when generation returns %j', async (payload) => {
  await saveAIChoice(A, true);
  const { client, key, port } = androidCopyFixture(payload);
  mockIdentity = { user_id: A, email: null };
  await render(<NudgeHost />);
  await waitFor(() => expect(client.getQueryState(key)?.status).toBe(payload === null ? 'success' : 'error'));
  expect(port.cacheGeneratedNudges).not.toHaveBeenCalled();
  expect(port.interventionOpen).not.toHaveBeenCalled();
});

it('releases a late token and skips the cache write after account replacement', async () => {
  await saveAIChoice(A, true);
  const { port } = androidCopyFixture(copy);
  let resolveToken!: (token: string) => void;
  port.interventionOpen.mockImplementation(() => new Promise<string>(resolve => { resolveToken = resolve; }));
  mockIdentity = { user_id: A, email: null };
  const view = await render(<NudgeHost />);
  await waitFor(() => expect(port.interventionOpen).toHaveBeenCalledTimes(1));
  mockScope = { id: 2, account: { user_id: B, sessionGeneration: 2 } };
  await view.rerender(<NudgeHost />);
  await act(async () => resolveToken('fixture-token'));
  expect(port.interventionRelease).toHaveBeenCalledWith(`fixture:${A}`, 'fixture-token');
  expect(port.cacheGeneratedNudges).not.toHaveBeenCalled();
});
