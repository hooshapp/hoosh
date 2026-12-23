import { expect, it, vi } from 'vitest';
import type { SettingsView } from '@disconnect/contracts';
import type { AccountOperation } from '@/infrastructure/query/account-scope';
import { generateQuestSuggestion, nextQuestSlot, pendingSuggestion, questTitleKey, recentQuestLimit } from './quest-generation';

const now = new Date(2026, 10, 27, 16);
const at = (minutes: number) => now.getTime() + minutes * 60_000;

it('fits a short quest before an event and skips overlapping busy windows', () => {
  expect(nextQuestSlot({ calendarChecked: true, windows: [[at(15), at(30)]] }, now))
    .toEqual({ start: at(5), end: at(15), minutes: 10 });
  expect(nextQuestSlot({ calendarChecked: true, windows: [[at(-5), at(30)], [at(20), at(45)]] }, now))
    .toEqual({ start: at(45), end: at(60), minutes: 15 });
  expect(nextQuestSlot({ calendarChecked: true, windows: [[at(0), at(60)]], checkedThrough: at(64) }, now))
    .toBeNull();
});

it('keeps task and event titles free of gym copy and only sends the goal suggestion to AI', async () => {
  const request = vi.fn(async (_path: string) => 'Do a short mobility routine');
  const operation = { api: { request }, signal: new AbortController().signal } as unknown as AccountOperation;
  const settings = { activities: { selected_activity_ids: ['gym'] } } as SettingsView;
  const context = {
    calendarChecked: true, windows: [[at(15), at(30)]], task: 'Private essay',
    event: { startsAt: at(15), title: 'Work meeting' },
  } satisfies Parameters<typeof generateQuestSuggestion>[2];
  const task = await generateWithConsent(operation, settings, context, now);
  const event = await generateWithConsent(operation, settings, context, now, 1);
  expect(task).toMatchObject({
    draft: { title: 'Prepare for “Private essay”', activity: 'Task preparation', start: '16:05', end: '16:15' },
    kind: 'task', usesAI: false,
  });
  expect(event).toMatchObject({
    draft: { title: 'Prepare for “Work meeting”', activity: 'Event preparation', start: '16:05', end: '16:15' },
    kind: 'event', usesAI: false,
  });
  expect(request).not.toHaveBeenCalled();
  const goal = await generateWithConsent(operation, settings, context, now, 2);
  expect(request.mock.calls[0]?.[0]).toContain('quest_minutes=10');
  expect(request.mock.calls[0]?.[0]).toContain('activity=gym');
  expect(JSON.stringify(request.mock.calls)).not.toContain('Private essay');
  expect(goal).toMatchObject({
    draft: { title: 'Do a short mobility routine', activity: 'Gym', repeat: 'none' },
    kind: 'goal', usesAI: true,
  });
});

it('skips event preparation when there is no opening before the event', async () => {
  const request = vi.fn(async () => null);
  const operation = { api: { request }, signal: new AbortController().signal } as unknown as AccountOperation;
  const suggestion = await generateWithConsent(operation, null, {
    calendarChecked: true,
    windows: [[at(8), at(30)]],
    event: { startsAt: at(8), title: 'Work meeting' },
  }, now);
  expect(suggestion).toMatchObject({ kind: 'goal', draft: { start: '16:30' } });
});

it('rotates all selected goals and skips saved and recently shown titles', async () => {
  const request = vi.fn(async (_path: string) => 'Sketch a small study');
  const operation = { api: { request }, signal: new AbortController().signal } as unknown as AccountOperation;
  const settings = { activities: { selected_activity_ids: ['arts_and_crafts', 'reading', 'gym'] } } as SettingsView;
  const context = { windows: [], calendarChecked: false, task: 'Email the team' };
  const excluded = new Set(['Prepare for “Email the team”', ' SKETCH A SMALL STUDY! '].map(questTitleKey));
  const first = await generateWithConsent(operation, settings, context, now, 0, excluded);
  expect(first?.draft).toMatchObject({ activity: 'Arts and crafts', title: 'Draw a nearby object using only outlines' });
  excluded.add(questTitleKey(first!.draft.title));
  request.mockResolvedValue('Read a few pages');
  const second = await generateWithConsent(operation, settings, context, now, first!.nextTurn, excluded);
  expect(second?.draft.activity).toBe('Reading');
  request.mockResolvedValue('Practice your warm-up');
  const third = await generateWithConsent(operation, settings, context, now, second!.nextTurn, excluded);
  expect(third?.draft.activity).toBe('Gym');
  request.mockResolvedValue(first!.draft.title);
  const fourth = await generateWithConsent(operation, settings, context, now, third!.nextTurn, excluded);
  expect(fourth?.draft.title).toBe('Make a tiny collage with scraps');
  expect(request.mock.calls.at(-1)?.[0]).toContain('quest_variant=1');
});

it.each(['gym', 'reading', 'walking', 'arts_and_crafts', 'music', 'cooking', 'general', 'custom'])(
  'keeps generating for 100 taps with duplicate AI titles and saved quests for %s', async goal => {
    const request = vi.fn(async () => 'One AI idea');
    const operation = { api: { request }, signal: new AbortController().signal } as unknown as AccountOperation;
    const settings = { activities: {
      selected_activity_ids: [goal], custom_text: goal === 'custom' ? 'Private hobby' : null,
    } } as unknown as SettingsView;
    const saved = new Set(['practice your warm-up', 'read a few pages', 'take a short walk']);
    const cache = new Map();
    const titles: string[] = [];
    let turn = 0;
    for (let i = 0; i < 100; i++) {
      const result = await generateWithConsent(operation, settings, {
        calendarChecked: true, windows: [[at(15), at(45)]],
      }, now, turn, saved, titles.slice(-recentQuestLimit), cache);
      expect(result?.draft.end).toBe('16:15');
      const key = questTitleKey(result!.draft.title);
      expect(saved.has(key)).toBe(false);
      expect(titles.slice(-24)).not.toContain(key);
      titles.push(key);
      turn = result!.nextTurn;
    }
    expect(new Set(titles).size).toBeGreaterThanOrEqual(27);
    expect(request).toHaveBeenCalledTimes(goal === 'custom' ? 0 : 4);
  });

it('recycles the oldest unsaved idea when AI is unavailable and nearly everything is saved', async () => {
  const request = vi.fn(async () => { throw new Error('Offline'); });
  const operation = { api: { request }, signal: new AbortController().signal } as unknown as AccountOperation;
  const settings = { activities: { selected_activity_ids: ['gym'] } } as SettingsView;
  const context = { windows: [], calendarChecked: false };
  const saved = new Set<string>();
  for (let i = 0; i < 26; i++) {
    const next = await generateWithConsent(operation, settings, context, now, i, saved);
    saved.add(questTitleKey(next!.draft.title));
  }
  const recent: string[] = [];
  for (let i = 0; i < 100; i++) {
    const next = await generateWithConsent(operation, settings, context, now, i, saved, recent.slice(-recentQuestLimit));
    const key = questTitleKey(next!.draft.title);
    expect(next!.usesAI).toBe(false);
    expect(saved.has(key)).toBe(false);
    expect(key).not.toBe(recent.at(-1));
    recent.push(key);
  }
  expect(new Set(recent).size).toBe(2);
});

it('refreshes cached AI titles on the next UTC day and honors a newly saved quest', async () => {
  const request = vi.fn().mockResolvedValueOnce('Practice a familiar move').mockResolvedValueOnce('Try a new routine');
  const operation = { api: { request }, signal: new AbortController().signal } as unknown as AccountOperation;
  const settings = { activities: { selected_activity_ids: ['gym'] } } as SettingsView;
  const context = { windows: [], calendarChecked: false };
  const cache = new Map();
  const first = await generateWithConsent(operation, settings, context, now, 0, new Set(), [], cache);
  const saved = new Set([questTitleKey(first!.draft.title)]);
  const next = await generateWithConsent(operation, settings, context, now, 4, saved, [], cache);
  expect(next?.usesAI).toBe(false);
  expect(request).toHaveBeenCalledTimes(1);
  const tomorrow = new Date(now.getTime() + 86400000);
  const fresh = await generateWithConsent(operation, settings, context, tomorrow, 8, saved, [], cache);
  expect(fresh).toMatchObject({ usesAI: true, draft: { title: 'Try a new routine' } });
  expect(request).toHaveBeenCalledTimes(2);
});

function generateWithConsent(...args: Parameters<typeof generateQuestSuggestion>) {
  args[8] = true;
  return generateQuestSuggestion(...args);
}

it('uses local suggestions before consent, including after a previous grant', async () => {
  const request = vi.fn(async () => 'Do a short mobility routine');
  const operation = { api: { request }, signal: new AbortController().signal } as unknown as AccountOperation;
  const settings = { activities: { selected_activity_ids: ['gym'] } } as SettingsView;
  const context = { windows: [], calendarChecked: false };
  const cache = new Map();
  await generateWithConsent(operation, settings, context, now, 0, new Set(), [], cache);
  expect(request).toHaveBeenCalledTimes(1);
  const local = await generateQuestSuggestion(operation, settings, context, now, 0, new Set(), [], cache);
  expect(local?.usesAI).toBe(false);
  expect(request).toHaveBeenCalledTimes(1);
});

it('keeps an unsaved review but retires the suggestion when the saved list refreshes', () => {
  const idea = { draft: { title: 'Listen to one song' } };
  expect(pendingSuggestion(idea, [])).toBe(idea);
  expect(pendingSuggestion(idea, [{ definition: { title: 'Read one page' } }])).toBe(idea);
  expect(pendingSuggestion(idea, [{ definition: { title: ' LISTEN to one song! ' } }])).toBeNull();
});
