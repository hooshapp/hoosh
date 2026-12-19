import { onlineManager } from '@tanstack/react-query';
import { useRef, useState, useSyncExternalStore } from 'react';
import { Text, View } from 'react-native';
import { Button } from '@/components/ui/button';
import { InlineStatus } from '@/components/ui/inline-status';
import { useAccountData } from '@/infrastructure/query/account-data-provider';
import { formatTime, weekdays } from '@/features/editors/draft-utils';
import { QuestAccessFeedback } from './quest-access-feedback';
import { QuestsScreen } from './quests-screen';
import { useQuestsQuery, useQuestMutation } from './quests-query';
import { useSettingsQuery } from '@/features/settings/settings-query';
import { activitySummary } from '@/features/preferences/activity-model';
import { suggestedQuests, questTemplate } from './quest-suggestions';
import { questForm, definitionFor } from './quest-definition-draft';
import { uuid } from 'expo';
import { useNativeOwner } from '@/features/protection/native-owner-boundary';
import { decodeQuestContext, emptyQuestContext, generateQuestSuggestion, nextQuestSlot, questTitleKey } from './quest-generation';
import { readQuests } from './quests-api';
const subscribe = (notify: () => void) => onlineManager.subscribe(notify);
type Props = {
  onCreate: (template?: string, reviewId?: string) => void;
  onOpen: (id: string) => void;
};

export function ConnectedQuestsScreen(props: Props) {
  const { scope } = useAccountData();
  return <ScopedQuestsScreen key={scope?.id ?? 'unavailable'} {...props} />;
}

function ScopedQuestsScreen({ onCreate, onOpen }: Props) {
  const { availability, scope } = useAccountData();
  const native = useNativeOwner();
  const online = useSyncExternalStore(
    subscribe,
    () => onlineManager.isOnline(),
    () => true,
  );
  const settings = useSettingsQuery();
  const acceptLock = useRef(false);
  const [accepting, setAccepting] = useState<string | null>(null);
  const [failedAccept, setFailedAccept] = useState(false);
  const mutation = useQuestMutation((response) => {
    acceptLock.current = false;
    setAccepting(null);
    if (response.quest) onOpen(response.quest.quest_id);
  }, () => setFailedAccept(true));
  const [pages, setPages] = useState<(string | null)[]>([null]);
  const cursor = pages.at(-1) ?? null,
    query = useQuestsQuery(cursor);
  const available = availability === 'ready' && online && !query.isError && !query.isPaused;
  const data = available ? query.data : undefined;
  const [generating, setGenerating] = useState(false);
  const [generated, setGenerated] = useState<Awaited<ReturnType<typeof generateQuestSuggestion>>>(null);
  const [generationMessage, setGenerationMessage] = useState('');
  const generationLock = useRef(false);
  const suggestionTurn = useRef(0);
  const recentSuggestions = useRef<string[]>([]);
  async function generate() {
    const savedSettings = settings.data;
    if (!scope?.canRun() || generationLock.current || !savedSettings) return;
    generationLock.current = true;
    setGenerating(true);
    setGenerationMessage('');
    setGenerated(null);
    try {
      const planning = await scope.read(async operation => {
        const readContext = native?.port.androidQuestPlanningContext;
        if (!native || !readContext) return emptyQuestContext;
        const token = await native.port.interventionOpen(native.owner);
        if (typeof token !== 'string') return emptyQuestContext;
        try {
          if (operation.signal.aborted) return emptyQuestContext;
          return decodeQuestContext(await readContext(native.owner, token));
        } finally {
          await native.port.interventionRelease(native.owner, token);
        }
      }).catch(() => emptyQuestContext);
      const now = new Date();
      const suggestion = await scope.read(async operation => {
        const excluded = new Set(recentSuggestions.current);
        let savedCursor: string | null = null;
        const visited = new Set<string>();
        do {
          const page = await readQuests(savedCursor, operation);
          page.quests.forEach(quest => excluded.add(questTitleKey(quest.definition.title)));
          savedCursor = page.next_cursor ?? null;
          if (savedCursor && visited.has(savedCursor)) throw new Error('Repeated quest page');
          if (savedCursor) visited.add(savedCursor);
        } while (savedCursor);
        return generateQuestSuggestion(operation, savedSettings.settings, planning, now, suggestionTurn.current, excluded);
      });
      if (!scope.isCurrent()) return;
      if (suggestion) {
        setGenerated(suggestion);
        suggestionTurn.current = suggestion.nextTurn;
        recentSuggestions.current = [...recentSuggestions.current, questTitleKey(suggestion.draft.title)].slice(-24);
      }
      else {
        suggestionTurn.current += 1;
        setGenerationMessage(nextQuestSlot(planning, now) ? 'No new suggestion this time. Try generating again.' : planning.calendarChecked
          ? 'No five-minute opening found in the next three hours today.'
          : 'There isn’t enough time left today for a suggested quest.');
      }
    } catch {
      if (scope.isCurrent()) setGenerationMessage('Couldn’t create a suggestion. Try again.');
    } finally {
      generationLock.current = false;
      if (scope.isCurrent()) setGenerating(false);
    }
  }
  const activities = settings.data?.settings?.activities;
  const interests = activities ? activitySummary(activities) : null;
  return (
    <QuestsScreen
      model={{
        interestSummary: generated?.kind === 'task' ? '✦ Based on an unfinished task or reminder'
          : generated?.kind === 'event' ? '✦ Based on an upcoming calendar event'
            : interests ? `✦ Suggested from your ${interests}` : null,
        suggestions: available && settings.data ? { state: 'ready', items: suggestedQuests(settings.data.settings?.activities?.selected_activity_ids ?? [], data?.quests.map(q => q.definition.title) ?? []) } : { state: settings.isError ? 'error' : settings.isPending ? 'loading' : 'unavailable' },
        saved: data
          ? {
              state: 'ready',
              items: data.quests.map((q) => ({
                id: q.quest_id,
                title: q.definition.title,
                statusLabel: 'Saved quest',
                activityLabel: q.definition.activity,
                scheduleLabels: [
                  `📅 ${q.definition.repeat === 'weekly' ? q.definition.weekdays.map((d) => weekdays[d].slice(0, 3)).join(' · ') : q.definition.repeat === 'daily' ? 'Every day' : 'Does not repeat'}`,
                  `🕒 ${formatTime(q.definition.start_local)}–${formatTime(q.definition.end_local)}${q.definition.next_day ? ' (next day)' : ''}`,
                ],
                scheduleLabel: `${formatTime(q.definition.start_local)}–${formatTime(q.definition.end_local)}${q.definition.next_day ? ' (next day)' : ''} · ${q.definition.repeat === 'weekly' ? q.definition.weekdays.map((d) => weekdays[d].slice(0, 3)).join(', ') : q.definition.repeat === 'daily' ? 'Daily' : 'Does not repeat'} · ${q.definition.timezone_id}`,
              })),
            }
          : { state: !available ? (query.isError ? 'error' : 'unavailable') : 'loading' },
      }}
      showSavedEmpty
      suggestionAction={<>
        <Button label="Generate suggestions" variant="secondary" busy={generating} busyLabel="Generating…"
          disabled={!online || availability !== 'ready' || !settings.data}
          onPress={() => { void generate(); }} />
        {generationMessage ? <InlineStatus state="unavailable" message={generationMessage} /> : null}
      </>}
      generatedSuggestion={generated ? {
        id: 'generated',
        title: generated.draft.title,
        categoryLabel: generated.kind === 'goal' ? 'Goal' : generated.kind === 'event' ? 'Calendar' : 'Task',
        accent: 'green',
        context: generated.kind === 'goal' && !generated.usesAI ? 'Quick suggestion from Hoosh' : generated.draft.activity,
        scheduleLabels: ['📅 Today', `🕒 ${formatTime(generated.draft.start)}–${formatTime(generated.draft.end)}`],
        restrictionNotice: generated.calendarChecked ? 'Checked against connected timed events' : null,
      } : undefined}
      onReviewGenerated={generated ? () => {
        if (generated.startsAt <= Date.now()) {
          setGenerated(null);
          setGenerationMessage('That time has passed. Generate a new suggestion.');
        } else {
          if (!scope?.isCurrent()) return;
          const id = uuid.v4();
          scope.client.setQueryData(scope.key('generated-quest-review'), { id, draft: generated.draft });
          onCreate(undefined, id);
        }
      } : undefined}
      savedHeading="Accepted"
      busy={query.isFetching || mutation.isPending}
      onCreate={available ? () => onCreate() : undefined}
      onPersonalize={available ? (id) => onCreate(id) : undefined}
      onAccept={available && !accepting ? (templateId) => {
        const draft = questTemplate(templateId);
        if (!draft || acceptLock.current) return;
        acceptLock.current = true;
        const id = uuid.v4();
        setAccepting(id);
        setFailedAccept(false);
        mutation.submit({ kind: 'save', id, body: { expected_revision: 0, definition: definitionFor({ ...questForm(null), quest: draft }) } });
      } : undefined}
      onOpenSaved={available ? onOpen : undefined}
      onRetry={() => {
        void query.refetch();
        void settings.refetch();
      }}
      footer={
        <View style={{ gap: 12 }}>
          <QuestAccessFeedback online={online} />
          {failedAccept && accepting ? <>
            <Text>Could not confirm the saved quest. Check it before accepting again.</Text>
            <Button label="Check accepted quest" onPress={() => onOpen(accepting)} />
          </> : null}
          {pages.length > 1 ? (
            <Button
              label="Previous quests"
              disabled={query.isFetching}
              onPress={() => setPages((old) => old.slice(0, -1))}
            />
          ) : null}
          {data?.next_cursor ? (
            <Button
              label="More saved quests"
              disabled={query.isFetching}
              onPress={() => setPages((old) => [...old, data.next_cursor])}
            />
          ) : null}
        </View>
      }
    />
  );
}
