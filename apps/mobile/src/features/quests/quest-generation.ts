import type { SettingsView } from '@disconnect/contracts';
import type { AccountOperation } from '@/infrastructure/query/account-scope';
import { ApiError, isRecord } from '../../infrastructure/api/errors';
import { emptyQuestDraft, type QuestDraft } from './quest-draft';
import { extraQuestIdeas } from './quest-ideas';

export type QuestCopyCache = Map<string, { title: string | null; expires: number }>;
export const recentQuestLimit = 40;

const minute = 60_000;
const activities: Record<string, [label: string, ...actions: string[]]> = {
  gym: ['Gym', 'Do a short mobility routine', 'Practice your warm-up', 'Plan three exercises for your next workout'],
  reading: ['Reading', 'Read a few pages', 'Revisit a passage and jot down one idea', 'Start the next chapter'],
  walking: ['Walking', 'Take a short walk', 'Walk a familiar route and notice something new', 'Take a lap at an easy pace'],
  arts_and_crafts: ['Arts and crafts', 'Sketch a small study', 'Draw a nearby object using only outlines', 'Make a tiny collage with scraps'],
  music: ['Music', 'Practice one passage slowly', 'Clap a rhythm from a favorite song', 'Try a short melody by ear'],
  cooking: ['Cooking', 'Prep one part of your next meal', 'Plan a meal using three ingredients you have', 'Organize the ingredients for one recipe'],
};

export const questTitleKey = (title: string) => title.normalize('NFKC').toLowerCase()
  .replace(/[“”‘’"'.!?]/gu, '').trim().replace(/\s+/gu, ' ');

// The tab stays mounted while the editor saves. Hide a matching suggestion
// when the saved list refreshes, but keep it if the user just backed out.
export function pendingSuggestion<T extends { draft: { title: string } }>(
  candidate: T | null, saved: readonly { definition: { title: string } }[],
): T | null {
  if (!candidate) return null;
  const key = questTitleKey(candidate.draft.title);
  return saved.some(q => questTitleKey(q.definition.title) === key) ? null : candidate;
}

export type QuestPlanningContext = {
  windows: [number, number][];
  calendarChecked: boolean;
  checkedThrough?: number;
  task?: string;
  event?: { startsAt: number; title: string };
};
export const emptyQuestContext: QuestPlanningContext = { windows: [], calendarChecked: false };

export function decodeQuestContext(value: unknown): QuestPlanningContext {
  if (!isRecord(value) || !Array.isArray(value.windows) || typeof value.calendarChecked !== 'boolean') {
    return emptyQuestContext;
  }
  const windows: [number, number][] = [];
  for (const pair of value.windows) {
    if (!Array.isArray(pair) || pair.length !== 2 || !pair.every(Number.isFinite) || pair[0] >= pair[1]) {
      return emptyQuestContext;
    }
    windows.push([pair[0], pair[1]]);
  }
  const event = value.event;
  return {
    windows,
    calendarChecked: value.calendarChecked,
    checkedThrough: typeof value.checkedThrough === 'number' && Number.isFinite(value.checkedThrough)
      ? value.checkedThrough : undefined,
    task: typeof value.task === 'string' && value.task.trim() ? value.task.trim() : undefined,
    event: isRecord(event) && typeof event.startsAt === 'number' && Number.isFinite(event.startsAt) &&
      typeof event.title === 'string' && event.title.trim()
      ? { startsAt: event.startsAt, title: event.title.trim() } : undefined,
  };
}

export function nextQuestSlot(context: QuestPlanningContext, now: Date, desired = 15, before = Infinity) {
  const todayEnd = new Date(now);
  todayEnd.setHours(23, 59, 0, 0);
  const limit = Math.min(todayEnd.getTime(), now.getTime() + 180 * minute, context.checkedThrough ?? Infinity, before);
  let start = Math.ceil((now.getTime() + 5 * minute) / minute) * minute;
  const windows = [...context.windows].sort(([a], [b]) => a - b);
  for (const [busyStart, busyEnd] of [...windows, [limit, limit]]) {
    if (busyEnd <= start) continue;
    const gap = Math.floor((Math.min(limit, busyStart) - start) / minute);
    const minutes = [desired, 10, 5].find(length => length <= gap);
    if (minutes) return { start, end: start + minutes * minute, minutes };
    start = Math.ceil(busyEnd / minute) * minute;
    if (start >= limit) break;
  }
  return null;
}

function localTime(ms: number) {
  const date = new Date(ms);
  return [date.getHours(), date.getMinutes()].map(part => String(part).padStart(2, '0')).join(':');
}

async function dailyQuestTitle(operation: AccountOperation, path: string, now: Date, cache?: QuestCopyCache) {
  const hit = cache?.get(path);
  if (hit && hit.expires > now.getTime()) return hit.title;
  return operation.api.request(path, {
    signal: operation.signal,
    decode(value) {
      if (value === null) return null;
      if (!isRecord(value) || typeof value.quest_title !== 'string' ||
        !value.quest_title.trim() || Array.from(value.quest_title).length > 65 ||
        /[\x00-\x1f\x7f\u2028\u2029]/u.test(value.quest_title)) {
        throw new ApiError('invalid_response');
      }
      return value.quest_title.trim().replace(/[.!?]+$/, '');
    },
  }).then(title => {
    // The server caches each variant for the UTC day. Retry misses sooner.
    const tomorrow = new Date(now);
    tomorrow.setUTCHours(24, 0, 0, 0);
    cache?.set(path, { title, expires: title ? tomorrow.getTime() : now.getTime() + minute });
    return title;
  }).catch(() => null);
}

export async function generateQuestSuggestion(
  operation: AccountOperation,
  settings: SettingsView | null,
  context: QuestPlanningContext,
  now = new Date(),
  turn = 0,
  excluded: ReadonlySet<string> = new Set(),
  recent: readonly string[] = [],
  cache?: QuestCopyCache,
  allowAI = false,
) {
  const taskSlot = context.task && nextQuestSlot(context, now, 10);
  const eventSlot = context.event && context.event.startsAt <= now.getTime() + 180 * minute &&
    nextQuestSlot(context, now, 10, context.event.startsAt);
  const goalSlot = nextQuestSlot(context, now);
  const goals: string[] = [...new Set(settings?.activities.selected_activity_ids.filter(id => Object.hasOwn(activities, id)) ?? [])];
  const custom = settings?.activities.custom_text?.trim();
  if (custom || !goals.length) goals.push('general');
  const choices = [
    ...(taskSlot && context.task ? [{ kind: 'task' as const, slot: taskSlot, title: context.task }] : []),
    ...(eventSlot && context.event ? [{ kind: 'event' as const, slot: eventSlot, title: context.event.title }] : []),
    ...goals.map(goal => ({ kind: 'goal' as const, slot: goalSlot, goal })),
  ];
  // Saved titles are always excluded. Recent titles are a preference, so
  // a small remaining pool can rotate instead of permanently exhausting itself.
  const lastShown = new Map(recent.map((key, index) => [key, index]));
  type Suggestion = {
    draft: QuestDraft; startsAt: number; calendarChecked: boolean;
    kind: 'goal' | 'task' | 'event'; usesAI: boolean; nextTurn: number;
  };
  const oldest: { suggestion: Suggestion | null; index: number } = { suggestion: null, index: Infinity };
  function consider(suggestion: Suggestion) {
    const key = questTitleKey(suggestion.draft.title);
    if (!key || excluded.has(key)) return false;
    const index = lastShown.get(key);
    if (index === undefined) return true;
    if (index < oldest.index) {
      oldest.index = index;
      oldest.suggestion = suggestion;
    }
    return false;
  }
  for (let offset = 0; offset < choices.length; offset += 1) {
    const position = turn + offset;
    const choice = choices[position % choices.length];
    const slot = choice.slot;
    if (!slot) continue;
    const base = {
      ...emptyQuestDraft,
      start: localTime(slot.start),
      end: localTime(slot.end),
    };
    if (choice.kind !== 'goal') {
      const activity = choice.kind === 'task' ? 'Task preparation' : 'Event preparation';
      const title = `Prepare for “${Array.from(choice.title).slice(0, 100).join('')}”`;
      const suggestion: Suggestion = { draft: { ...base, title, activity }, startsAt: slot.start,
        calendarChecked: context.calendarChecked, kind: choice.kind, usesAI: false, nextTurn: position + 1 };
      if (consider(suggestion)) return suggestion;
      continue;
    }
    const goal = choice.goal;
    const known = Object.hasOwn(activities, goal) ? activities[goal] : undefined;
    const activity = known?.[0] ?? custom ?? 'Offline break';
    const params = new URLSearchParams({
      activity: goal, tone: settings?.personalization?.nudge_tone ?? 'Supportive',
      quest_minutes: String(slot.minutes),
      quest_variant: String(Math.floor(position / choices.length) % 4),
    });
    const path = `/v1/recommendations/nudge-copy?${params}`;
    const generated = !allowAI || (!known && custom) ? null : await dailyQuestTitle(operation, path, now, cache);
    const fallback = known?.slice(1) ?? (custom ? [
      `Take one small step toward ${custom}`, `Set up what you need for ${custom}`,
      `Write down your next step for ${custom}`,
    ] : ['Take a short offline break', 'Step away and stretch', 'Write down one thing you want to do offline']);
    const ideas = extraQuestIdeas(goal, custom);
    const candidates = [generated, ...fallback, ...ideas];
    for (const candidate of candidates) {
      if (!candidate) continue;
      const title = Array.from(candidate).slice(0, 120).join('');
      const suggestion: Suggestion = {
        draft: { ...base, title, activity: Array.from(activity).slice(0, 200).join('') },
        startsAt: slot.start, calendarChecked: context.calendarChecked,
        kind: choice.kind, usesAI: candidate === generated, nextTurn: position + 1,
      };
      if (consider(suggestion)) return suggestion;
    }
  }
  return oldest.suggestion;
}
