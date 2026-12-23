import { uuid } from 'expo';
import { useOptionalAccountData } from '@/infrastructure/query/account-data-provider';
import { ManagedQuestEditor } from '@/features/quests/managed-quest-editor';
import { useState } from 'react';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { questTemplate } from '@/features/quests/quest-suggestions';
import { View } from 'react-native';
import { QuestEditor } from '@/features/quests/quest-editor';
import { newQuestDraft, type QuestDraft } from '@/features/quests/quest-draft';
import { useRouteDraftGuard } from '@/features/editors/use-route-draft-guard';
const back = () => {
  if (router.canGoBack()) router.back();
  else router.replace('/(tabs)/quests');
};
export default function CreateQuest() {
  const account = useOptionalAccountData();
  return account?.scope ? <NewManagedQuest key={account.scope.id} /> : <CreateQuestPreview />;
}
function NewManagedQuest() {
  const { template, reviewId } = useLocalSearchParams<{ template?: string; reviewId?: string }>();
  const scope = useOptionalAccountData()?.scope;
  const [review] = useState(() => scope?.client.getQueryData<{ id: string; draft: QuestDraft }>(
    scope.key('generated-quest-review'),
  ));
  const [id] = useState(() => uuid.v4());
  if (reviewId && review?.id !== reviewId) return <Redirect href="/(tabs)/quests" />;
  return (
    <ManagedQuestEditor
      questId={id}
      creating
      initialDraft={reviewId ? review?.draft : questTemplate(template)}
      interestLabel={!reviewId && questTemplate(template) ? template?.toUpperCase() : undefined}
      onBack={back}
    />
  );
}
function CreateQuestPreview() {
  const [initialDraft] = useState(newQuestDraft);
  const [draft, setDraft] = useState(initialDraft);
  const dirty = JSON.stringify(draft) !== JSON.stringify(initialDraft);
  const guard = useRouteDraftGuard(dirty);
  return (
    <View style={{ flex: 1 }}>
      {guard.confirmation}
      <QuestEditor
        mode="create"
        draft={draft}
        dirty={dirty}
        onChange={setDraft}
        onBack={() =>
          guard.exit(() => {
            if (router.canGoBack()) router.back();
            else router.replace('/(tabs)/quests');
          })
        }
        onDiscard={() => setDraft(initialDraft)}
        state="unavailable"
      />
    </View>
  );
}
