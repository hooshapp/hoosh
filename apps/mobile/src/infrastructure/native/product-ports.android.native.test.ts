import type { QuestDeviceSpec } from './quest-device';
import type { ProductNativePort } from './product-ports';

const mockQuestApply = jest.fn(async (..._args: unknown[]) => ({
  receipt: 'native-ack',
}));
let mockWeekly = true;
const mockRead = jest.fn(async (..._args: unknown[]) => null);
const mockDinoHealth = jest.fn(async (..._args: unknown[]) => null);
const mockCacheGeneratedNudges = jest.fn(async (..._args: unknown[]) => undefined);
const mockQuestPlanning = jest.fn(async (..._args: unknown[]) => ({ windows: [], calendarChecked: true }));
jest.mock('expo', () => ({
  requireOptionalNativeModule: () => ({
    ...(mockWeekly
      ? {
          androidCalendarSettings: mockRead,
          androidGoogleSource: mockRead,
          scheduleRead: mockRead,
          schedulePreview: mockRead,
          scheduleApply: mockRead,
          interventionCancel: mockRead,
          dinoHealthWarning: mockDinoHealth,
          cacheGeneratedNudges: mockCacheGeneratedNudges,
          androidQuestPlanningContext: mockQuestPlanning,
        }
      : {}),
    questRead: mockRead,
    questApply: mockQuestApply,
    questCancel: mockRead,
    interventionOpen: mockRead,
    interventionRelease: mockRead,
    interventionReviewAccess: mockRead,
    interventionEndOwner: mockRead,
    interventionClaimOwner: mockRead,
    interventionProtectionRead: mockRead,
    selectionBegin: mockRead,
    selectionPick: mockRead,
    selectionCommit: mockRead,
    selectionRelease: mockRead,
    selectionEndOwner: mockRead,
    selectionRead: mockRead,
  }),
}));
let productNativePort: ProductNativePort | null;
beforeAll(() => {
  ({ productNativePort } = jest.requireActual('./product-ports.android'));
});
it('serializes nullable metadata before Expo converts arguments and preserves native acknowledgement', async () => {
  const spec = {
    policy: null,
    enabled: false,
    versions: [{ effectiveUntil: null }],
  } as unknown as QuestDeviceSpec & { questId: string };
  expect(
    await productNativePort!.questApply('owner', 'handle', 2, spec),
  ).toEqual({ receipt: 'native-ack' });
  expect(mockQuestApply).toHaveBeenCalledWith(
    'owner',
    'handle',
    2,
    JSON.stringify(spec),
  );
  expect(spec.policy).toBeNull();
});
it('refuses an oversized payload before native dispatch', async () => {
  const spec = { questId: 'x'.repeat(65537) } as QuestDeviceSpec & {
    questId: string;
  };
  await expect(
    productNativePort!.questApply('owner', 'handle', 0, spec),
  ).rejects.toThrow('device limit');
  expect(mockQuestApply).not.toHaveBeenCalled();
});
it('keeps other product operations bound to the actual module', async () => {
  await productNativePort!.selectionRead('fixture-owner');
  expect(mockRead).toHaveBeenCalledWith('fixture-owner');
});

it('passes the current health threshold and warning time to Android', async () => {
  await productNativePort!.dinoHealthWarning?.('fixture-owner', 1234, true);
  await productNativePort!.dinoHealthWarning?.('fixture-owner', 5678, false);
  expect(mockDinoHealth.mock.calls).toEqual([
    ['fixture-owner', 1234, true],
    ['fixture-owner', 5678, false],
  ]);
});

it('forwards generated copy with its owner token and fetch time', async () => {
  const messages = ['First', 'Second', 'Third'];
  await productNativePort!.cacheGeneratedNudges?.('fixture-owner', 'token', 'walking', 'Direct', messages, 1234);
  expect(mockCacheGeneratedNudges).toHaveBeenCalledWith('fixture-owner', 'token', 'walking', 'Direct', messages, 1234);
});

it('reads Android quest planning context under the current owner token', async () => {
  await expect(productNativePort!.androidQuestPlanningContext!('fixture-owner', 'token'))
    .resolves.toEqual({ windows: [], calendarChecked: true });
  expect(mockQuestPlanning).toHaveBeenCalledWith('fixture-owner', 'token');
});

it('exposes the real weekly methods without changing their arguments or receiver', async () => {
  await productNativePort!.scheduleRead!('fixture-owner');
  await productNativePort!.schedulePreview!({ weekdays: [] } as never);
  await productNativePort!.scheduleApply!(
    'fixture-owner',
    'handle',
    1,
    2,
    3,
    {} as never,
  );
  await productNativePort!.interventionCancel!(
    'fixture-owner',
    'handle',
    2,
    null,
  );
  expect(mockRead.mock.calls).toEqual([
    ['fixture-owner'],
    [{ weekdays: [] }],
    ['fixture-owner', 'handle', 1, 2, 3, {}],
    ['fixture-owner', 'handle', 2, null],
  ]);
});
it('older bridges retain quest and selection methods without pretending weekly support', () => {
  mockWeekly = false;
  let old: ProductNativePort | null = null;
  jest.isolateModules(() => {
    old = jest.requireActual('./product-ports.android').productNativePort;
  });
  expect(old).not.toBeNull();
  expect(old!.questApply).toEqual(expect.any(Function));
  expect(old!.scheduleRead).toBeUndefined();
  expect(old!.scheduleApply).toBeUndefined();
  expect(old!.dinoHealthWarning).toBeUndefined();
  expect(old!.cacheGeneratedNudges).toBeUndefined();
  expect(old!.androidQuestPlanningContext).toBeUndefined();
  mockWeekly = true;
});

it('keeps Android calendar sync available when direct Google access is disabled', () => {
  const before = process.env.EXPO_PUBLIC_HOOSH_DIRECT_GOOGLE;
  try {
    process.env.EXPO_PUBLIC_HOOSH_DIRECT_GOOGLE = 'false';
    jest.isolateModules(() => {
      const { productNativePort: port } = jest.requireActual('./product-ports.android');
      expect(port.androidGoogleSource).toBeUndefined();
      expect(port.androidCalendarSettings).toBeDefined();
    });
  } finally {
    if (before === undefined) delete process.env.EXPO_PUBLIC_HOOSH_DIRECT_GOOGLE;
    else process.env.EXPO_PUBLIC_HOOSH_DIRECT_GOOGLE = before;
  }
});
