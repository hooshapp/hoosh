import { describe, expect, it, vi } from 'vitest';
import { decodeRewardBatch, decodeWallet, feedDino, ingestRewards, readFeedReceipt } from './rewards-api';
import { syncRewards } from './reward-sync';
import type { AccountOperation, AccountScope } from '../../infrastructure/query/account-scope';
import type { ProductNativePort } from '../../infrastructure/native/product-ports';
const A = '00000000-0000-4000-8000-000000000001', I = '00000000-0000-4000-8000-000000000002';
const context = { account: { user_id: A, sessionGeneration: 1 } };
const wallet = { user_id: A, revision: 3, balance: 50, health: 50, artwork: 'feelingLow', feed_cost: 10, feed_health: 20,
  streak_days: null, recent_week_complete: false, observed_at: '2026-11-13T12:00:00Z', policy_version: 2 };
const batch = { installation_id: I, timezone_id: 'UTC', discarded: 0, events: [{ event_id: A, sequence: 1, occurred_at: '2026-11-13T12:00:00Z',
  kind: 'quit', day: '2026-11-13', encounter_id: I, context: 'initial', exhausted: null, covered: null }] };
function operation(response: unknown) {
  const request = vi.fn(async (_path, options) => options.decode(response, context));
  return { op: { api: { request }, signal: new AbortController().signal, account: context.account } as unknown as AccountOperation, request };
}
describe('verified reward transport', () => {
  it.each([1, 5, 15, 20, 30, 60, 100])('decodes a %i-point wallet, Feed and recovered receipt', async gain => {
    const adjusted = { ...wallet, feed_health: gain };
    const receipt = { request_id: I, health_added: gain, wallet: adjusted };
    expect(decodeWallet(adjusted, context)).toEqual(adjusted);
    await expect(feedDino(I, 3, operation({ ...receipt, charged_credits: 10 }).op)).resolves.toMatchObject(receipt);
    await expect(readFeedReceipt(I, operation({ ...receipt, recorded: true }).op)).resolves.toMatchObject(receipt);
  });
  it.each([0, 101, 1.5, null])('rejects invalid health gain %s', gain => {
    expect(() => decodeWallet({ ...wallet, feed_health: gain }, context)).toThrow();
  });
  it.each([[0, 'needsCare'], [25, 'needsCare'], [26, 'feelingLow']] as const)(
    'keeps the Dino care threshold at 25 percent (%i)', (health, artwork) => {
      expect(decodeWallet({ ...wallet, health, artwork }, context).artwork).toBe(artwork);
    },
  );
  it('accepts server health bands and rejects private-account or incoherent data', () => {
    expect(decodeWallet(wallet, context)).toEqual(wallet);
    for (const patch of [{ user_id: I }, { balance: -1 }, { balance: Number.MAX_SAFE_INTEGER + 1 }, { health: 101 }, { artwork: 'happy' },
      { feed_cost: 0 }, { streak_days: null, recent_week_complete: true }, { observed_at: 'yesterday' }, { policy_version: 1 }]) {
      expect(() => decodeWallet({ ...wallet, ...patch }, context)).toThrow();
    }
  });
  it('rejects raw app identities, bad signal shapes, timezone, duplicate IDs and ordering', () => {
    expect(decodeRewardBatch(batch)).toEqual(batch);
    for (const value of [{ ...batch, app_ids: ['private.app'] }, { ...batch, timezone_id: 'Bad/Zone' }, { ...batch, discarded: true },
      { ...batch, events: [batch.events[0], batch.events[0]] }, { ...batch, events: [{ ...batch.events[0], amount: 500 }] },
      { ...batch, events: [{ ...batch.events[0], covered: true }] }]) expect(() => decodeRewardBatch(value)).toThrow();
  });
  it('requires exact Feed identity, price and receipt shape; sends only expected revision', async () => {
    const { op, request } = operation({ request_id: I, charged_credits: 20, health_added: 20, wallet });
    await feedDino(I, 3, op);
    expect(request).toHaveBeenCalledWith(`/v1/rewards/feed/${I}`, expect.objectContaining({ method: 'PUT', json: { expected_revision: 3 } }));
    await expect(feedDino(A, 3, op)).rejects.toThrow();
    await expect(feedDino(I, 3, operation({ request_id: I, charged_credits: 0, health_added: 20, wallet }).op)).rejects.toThrow();
    await expect(readFeedReceipt(I, operation({ request_id: I, recorded: false, health_added: 20, wallet }).op)).rejects.toThrow();
    await readFeedReceipt(I, operation({ request_id: I, recorded: false, health_added: null, wallet }).op);
  });
  it('rejects wrong-installation and insufficient server acknowledgments', async () => {
    for (const patch of [{ installation_id: A }, { accepted_sequence: 0 }]) await expect(ingestRewards(decodeRewardBatch(batch), operation({ installation_id: I, accepted_sequence: 1, wallet, ...patch }).op)).rejects.toThrow();
  });
});
function setupSync() {
  let alive = true;
  const { op, request } = operation({ installation_id: I, accepted_sequence: 999, wallet });
  const current = () => { if (!alive) throw new Error('account changed'); };
  const scope = { account: context.account, assertCurrent: current, write: async (work: (op: AccountOperation) => unknown) => work(op) } as unknown as AccountScope;
  const port = { interventionOpen: vi.fn(async () => I), interventionRelease: vi.fn(async () => {}),
    rewardsRead: vi.fn().mockResolvedValueOnce(batch).mockResolvedValue({ ...batch, events: [] }), rewardsAck: vi.fn(async () => {}) };
  const binding = { owner: `qa:${A}`, generation: 1, port: port as unknown as ProductNativePort };
  return { scope, binding, port, request, close: () => { alive = false; } };
}
describe('native outbox delivery and account fences', () => {
  it('retries the same allowance after a lost response and acknowledges only after success', async () => {
    const s = setupSync();
    const event = { ...batch.events[0], kind: 'allowance', session_minutes: 15, exhausted: false, context: null, encounter_id: null };
    const pending = { ...batch, events: [event] };
    s.port.rewardsRead.mockReset().mockResolvedValueOnce(pending).mockResolvedValueOnce(pending).mockResolvedValue(null);
    s.request.mockRejectedValueOnce(new Error('offline'));
    await expect(syncRewards(s.scope, s.binding)).rejects.toThrow();
    expect(s.port.rewardsAck).not.toHaveBeenCalled();
    await expect(syncRewards(s.scope, s.binding)).resolves.toBe(true);
    for (const [, options] of s.request.mock.calls) expect(options.json.events).toEqual([event]);
    expect(s.request).toHaveBeenCalledTimes(2);
    expect(s.port.rewardsAck).toHaveBeenCalledTimes(1);
    expect(s.port.rewardsAck).toHaveBeenCalledWith(`qa:${A}`, I, I, 1);
  });
  it('ACKs only the submitted prefix, even if server has accepted a later sequence', async () => {
    const s = setupSync(); expect(await syncRewards(s.scope, s.binding)).toBe(true);
    expect(s.port.rewardsAck).toHaveBeenCalledWith(`qa:${A}`, I, I, 1);
    expect(s.port.interventionRelease).toHaveBeenCalledOnce();
  });
  it.each([null, undefined, { queue_empty: true }])('treats an absent native batch as an empty queue (%s)', async (empty) => {
    const s = setupSync();
    s.port.rewardsRead.mockReset().mockResolvedValue(empty);
    expect(await syncRewards(s.scope, s.binding)).toBe(true);
    expect(s.request).not.toHaveBeenCalled();
    expect(s.port.rewardsAck).not.toHaveBeenCalled();
  });
  it('keeps a native queue failure distinct from an empty queue', async () => {
    const s = setupSync();
    s.port.rewardsRead.mockReset().mockResolvedValue({ queue_error: 'locked' });
    await expect(syncRewards(s.scope, s.binding)).rejects.toMatchObject({ stage: 'device queue read: locked' });
    expect(s.request).not.toHaveBeenCalled();
    expect(s.port.rewardsAck).not.toHaveBeenCalled();
  });
  it('never ACKs a failed upload and releases the lease', async () => {
    const s = setupSync(); s.request.mockRejectedValueOnce(new Error('offline'));
    await expect(syncRewards(s.scope, s.binding)).rejects.toThrow();
    expect(s.port.rewardsAck).not.toHaveBeenCalled(); expect(s.port.interventionRelease).toHaveBeenCalledOnce();
  });
  it('suppresses late account ACKs after successful server commit', async () => {
    const s = setupSync(); s.request.mockImplementationOnce(async () => { s.close(); return { installation_id: I, accepted_sequence: 1, wallet }; });
    await expect(syncRewards(s.scope, s.binding)).rejects.toThrow(); expect(s.port.rewardsAck).not.toHaveBeenCalled();
    expect(s.port.interventionRelease).toHaveBeenCalledOnce();
  });
  it('releases a handle obtained after scope disposal and rejects owner mismatch before opening', async () => {
    const s = setupSync(); s.port.interventionOpen.mockImplementationOnce(async () => { s.close(); return I; });
    await expect(syncRewards(s.scope, s.binding)).rejects.toThrow(); expect(s.port.interventionRelease).toHaveBeenCalledOnce();
    const t = setupSync(); await expect(syncRewards(t.scope, { ...t.binding, owner: `qa:${I}` })).rejects.toThrow();
    expect(t.port.interventionOpen).not.toHaveBeenCalled();
  });
  it('leaves unsupported native builds truthful without blocking server rewards', async () => {
    const s = setupSync(); expect(await syncRewards(s.scope, null)).toBe(false); expect(s.request).not.toHaveBeenCalled();
  });
});

it.each([[0, 'needsCare'], [25, 'needsCare'], [26, 'feelingLow'], [50, 'feelingLow'], [51, 'doingOkay'], [75, 'doingOkay'], [76, 'happy'], [100, 'happy']])('matches Figma health boundary %s', (health, artwork) => {
  expect(decodeWallet({ ...wallet, health, artwork }, context).artwork).toBe(artwork);
});


it('accepts content-free notification-accept receipts for immediate server-priced credit', () => {
  const native = { ...batch, events: batch.events.map(e => ({ ...e, kind: 'quit', context: 'notification_accept', encounter_id: I, exhausted: null, covered: null })) };
  expect(decodeRewardBatch(native).events[0].context).toBe('notification_accept');
});
