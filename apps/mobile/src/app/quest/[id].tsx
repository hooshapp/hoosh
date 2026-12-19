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
import type { PendingNudgeQuest } from '@/infrastructure/native/ios-selection-device';
import { QuickNudgeQuest } from '@/features/quests/quick-nudge-quest';

const goHome = () => router.replace('/(tabs)');
const close = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)/quests'));

export default function ExistingQuest() {
  const params = useLocalSearchParams<{ id?: string; nudge?: string }>();
  const account = useOptionalAccountData();
  const id = safeRequestId(params.id);
  const encounter = safeRequestId(params.nudge);
  if (account?.scope && id && encounter) {
    const scope = account.scope;
    const handoff = scope.client.getQueryData<PendingNudgeQuest>(scope.key('nudge-quest-handoff', id, encounter));
    if (handoff?.title) return <QuickNudgeHandoff key={encounter} handoff={handoff} title={handoff.title} />;
    return <AcceptedNudgeQuest key={encounter} id={id} encounter={encounter} />;
  }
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

function QuickNudgeHandoff({ handoff, title }: { handoff: PendingNudgeQuest; title: string }) {
  const { scope } = useAccountData();
  const device = useIOSSelectionDevice();
  const binding = useNativeOwner();
  const ack = device?.ackNudgeQuest ?? (binding?.port.ackNudgeQuest
    ? (encounter: string) => binding.port.ackNudgeQuest!(binding.owner, encounter) : undefined);
  const start = device?.startNudgeQuest ?? (binding?.port.startNudgeQuest
    ? (encounter: string) => binding.port.startNudgeQuest!(binding.owner, encounter) : undefined);
  useEffect(() => {
    if (scope && binding) void syncRewards(scope, binding).catch(() => undefined);
  }, [binding, scope]);
  const original = handoff.originalEncounter ?? handoff.encounter;
  const reward = async (action: 'start' | 'complete') => {
    if (!scope?.isCurrent() || !safeRequestId(original)) throw new Error('Quest unavailable');
    if (binding) await syncRewards(scope, binding);
    await scope.write(({ api, signal }) => api.request(`/v1/rewards/quick-quest/${original}/${action}`, {
      method: 'PUT', json: {}, signal, decode: value => {
        const receipt = value as { completed: boolean; credits: number };
        if (receipt?.completed !== (action === 'complete') ||
            receipt.credits !== (action === 'complete' ? 35 : 0)) throw new Error('Invalid receipt');
        return receipt;
      },
    }));
    scope.assertCurrent();
    if (action === 'complete') {
      await device?.updateDeferredQuest?.(original, 'null');
      void scope.client.invalidateQueries({ queryKey: scope.key('rewards') });
    }
  };
  return (
    <QuickNudgeQuest
      title={title}
      encounter={handoff.encounter}
      initialStart={handoff.startedAt}
      scheduledID={handoff.originalEncounter}
      onStart={device && start ? async id => {
        await reward('start');
        return start(id);
      } : start}
      onComplete={device ? () => reward('complete') : undefined}
      onSaved={() => {
        if (!scope?.isCurrent()) return;
        goHome();
        void ack?.(handoff.encounter).then(() => {
          scope.commit(() => scope.client.removeQueries({
            queryKey: scope.key('nudge-quest-handoff', handoff.id, handoff.encounter),
          }));
        }).catch(() => undefined);
      }}
      onDismiss={async () => {
        if (!scope?.isCurrent() || !ack) throw new Error('Quest unavailable');
        await ack(handoff.encounter);
        scope.commit(() => {
          scope.client.removeQueries({ queryKey: scope.key('nudge-quest-handoff', handoff.id, handoff.encounter) });
          close();
        });
      }}
    />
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

  if (ready) return <ManagedQuestEditor questId={id} onBack={close} onSaved={goHome} />;
  return (
    <EditorPage title="Your quest" onBack={close}>
      {quest.isPaused || quest.isError ? (
        <InlineStatus state="unavailable" message="Your quest couldn’t load. Check your connection and try again."
          onRetry={() => { void quest.refetch(); }} retrying={quest.isFetching && !quest.isPaused} />
      ) : <InlineStatus state="loading" message="Opening your quest…" />}
    </EditorPage>
  );
}
