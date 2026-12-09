import { ManagedQuestEditor } from '@/features/quests/managed-quest-editor';
import { useAccountData, useAccountQuery, useOptionalAccountData } from '@/infrastructure/query/account-data-provider';
import { safeRequestId } from '@/infrastructure/api/errors';
import { router, useLocalSearchParams } from 'expo-router';
import { EmptyCard } from '@/components/ui/empty-card';
import { EditorPage } from '@/features/editors/editor-controls';
import { InlineStatus } from '@/components/ui/inline-status';
import { useIOSSelectionDevice, useNativeOwner } from '@/features/protection/native-owner-boundary';
import { syncRewards } from '@/features/rewards/reward-sync';
import { readQuest } from '@/features/quests/quests-api';
import { useEffect } from 'react';

const close = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)/quests'));

export default function ExistingQuest() {
  const params = useLocalSearchParams<{ id?: string; nudge?: string }>();
  const account = useOptionalAccountData();
  const id = safeRequestId(params.id);
  const encounter = safeRequestId(params.nudge);
  if (account?.scope && id && encounter)
    return <AcceptedNudgeQuest key={encounter} id={id} encounter={encounter} />;
  if (account?.scope && id)
    return (
      <ManagedQuestEditor
        key={`${account.scope.id}:${id}`}
        questId={id}
        onBack={close}
      />
    );
  return (
    <EditorPage
      title="Quest"
      onBack={close}
    >
      <EmptyCard
        title="Quest unavailable"
        description="This quest couldn’t be loaded. Return to your quests and try again later."
      />
    </EditorPage>
  );
}

function AcceptedNudgeQuest({ id, encounter }: { id: string; encounter: string }) {
  const { scope } = useAccountData();
  const binding = useNativeOwner();
  const device = useIOSSelectionDevice();
  const quest = useAccountQuery(['accepted-nudge', id, encounter], async op => {
    if (!scope || !binding || !(await syncRewards(scope, binding))) throw new Error('Quest sync unavailable');
    scope.assertCurrent();
    const result = await readQuest(id, op);
    if (!result.quest) throw new Error('Quest unavailable');
    scope.commit(() => scope.client.setQueryData(scope.key('quest', id), result));
    return result;
  });
  const ready = !!quest.data;
  useEffect(() => {
    if (ready && scope?.isCurrent()) void device?.ackNudgeQuest?.(encounter).catch(() => undefined);
  }, [device, encounter, ready, scope]);

  if (ready) return <ManagedQuestEditor questId={id} onBack={close} />;
  return (
    <EditorPage title="Your quest" onBack={close}>
      {quest.isPaused || quest.isError ? (
        <InlineStatus state="unavailable" message="Your quest couldn’t load. Check your connection and try again."
          onRetry={() => { void quest.refetch(); }} retrying={quest.isFetching && !quest.isPaused} />
      ) : <InlineStatus state="loading" message="Opening your quest…" />}
    </EditorPage>
  );
}
