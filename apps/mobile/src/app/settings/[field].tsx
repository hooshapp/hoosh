import type { SettingsResponse } from '@disconnect/contracts';
import { Platform } from 'react-native';
import { Screen } from '@/components/ui/screen';
import { Button } from '@/components/ui/button';
import { InlineStatus } from '@/components/ui/inline-status';
import { InstallationReviewPanel } from '@/features/protection/installation-review';
import { AgePreferenceScreen } from '@/features/settings/age-preference-screen';
import {
  DaysEditor,
  HoursEditor,
  SessionsEditor,
  type HoursDraft,
} from '@/features/plans/plan-editors';
import { useEffect, useState, type ReactNode } from 'react';
import { Text, View } from 'react-native';
import { colors, fonts } from '@/design/tokens';
import { router, useLocalSearchParams } from 'expo-router';
import {
  AgeEditor,
  ActivitiesEditor,
  AppsEditor,
  type ActivityDraft,
} from '@/features/preferences/preference-editors';
import { EditorPage } from '@/features/editors/editor-controls';
import { useRouteDraftGuard } from '@/features/editors/use-route-draft-guard';
import { EmptyCard } from '@/components/ui/empty-card';
import { useOptionalAccountData } from '@/infrastructure/query/account-data-provider';
import { ActivityPreferencesScreen } from '@/features/settings/activity-preferences-screen';
import { PlanDraftScreen } from '@/features/settings/plan-draft-screen';
import { isPlanField } from '@/features/plans/plan-draft-model';
import { NativeAppsEditor } from '@/features/preferences/native-apps-editor';
import { useAccountWeeklyPlan, weeklyPort } from '@/features/plans/account-weekly-plan';
import { useIOSSelectionDevice, useNativeOwner } from '@/features/protection/native-owner-boundary';
import { activateAcceptedPlan } from '@/features/onboarding/activate-accepted-plan';
import { createWeeklyScheduleClient } from '@/features/plans/weekly-schedule';
export default function PreferenceDetail() {
  const { field } = useLocalSearchParams<{ field: string }>();
  const account = useOptionalAccountData();
  const native = useNativeOwner();
  const ios = useIOSSelectionDevice();
  const weekly = useAccountWeeklyPlan();
  if (field === 'age' && account?.scope) return <AgePreferenceScreen onBack={() => { if (router.canGoBack()) router.back(); else router.replace('/(tabs)/settings'); }} />;
  if (field === 'apps' && Platform.OS === 'ios')
    return <IOSAppsPreferences key={ios?.generation ?? 'loading'} editor={native ? renderAppsEditor(native) : null} />;
  if (field === 'apps' && native) return renderAppsEditor(native);
  function renderAppsEditor(native: NonNullable<ReturnType<typeof useNativeOwner>>) {
    return (
      <NativeAppsEditor
        owner={native.owner}
        selectionViewCredentials={ios?.selectionViewCredentials}
        generation={native.generation}
        port={native.port}
        onApply={async (selection, assertEditorCurrent) => {
          const scope = account?.scope;
          const port = weeklyPort(native);
          if (!scope || !port || !weekly) throw new Error('Device protection unavailable');
          const settingsKey = scope.key('settings');
          const saved = ios ? scope.client.getQueryState<SettingsResponse>(settingsKey) : undefined;
          const savedRevision = saved?.data?.settings?.revision;
          const assertCurrent = () => {
            assertEditorCurrent();
            scope.assertCurrent();
            if (native.generation !== scope.account.sessionGeneration) throw new Error('Account changed');
            if (ios && scope.client.getQueryData<SettingsResponse>(settingsKey)?.settings?.revision !== savedRevision) {
              throw new Error('Saved plan changed');
            }
          };
          assertCurrent();
          if (ios) {
            if (saved?.status !== 'success' || saved.fetchStatus === 'paused' || !saved.data?.settings?.plan_draft) {
              throw new Error('Saved plan unavailable');
            }
            if (!selection.selectedAppCount) throw new Error('Choose target apps first');
            await activateAcceptedPlan({ owner: native.owner, port, draft: saved.data.settings.plan_draft,
              selectionRevision: selection.baseRevision, assertCurrent, recoverPending: ios.recover });
            await weekly.plan.refresh();
            return true;
          }
          const client = createWeeklyScheduleClient(native.owner, port);
          let installation;
          try {
            installation = await client.read();
            assertCurrent();
            if (installation.otherInstallation) throw new Error('Device protection unavailable');
          } finally { client.dispose(); }
          assertCurrent();
          if (installation.native.pendingRequestID) throw new Error('Device update pending');
          if (!installation.enabled) return false;
          await activateAcceptedPlan({ owner: native.owner, port, draft: installation.spec,
            selectionRevision: selection.baseRevision, assertCurrent });
          await weekly.plan.refresh();
          return true;
        }}
        onBack={() => {
          void weekly?.plan.refresh();
          if (router.canGoBack()) router.back();
          else router.replace('/(tabs)/settings');
        }}
      />
    );
  }
  if (isPlanField(field) && account?.scope)
    return (
      <PlanDraftScreen
        key={field}
        field={field}
        onBack={() => {
          if (router.canGoBack()) router.back();
          else router.replace('/(tabs)/settings');
        }}
      />
    );
  if (field === 'activities' && account?.scope)
    return (
      <ActivityPreferencesScreen
        onBack={() => {
          if (router.canGoBack()) router.back();
          else router.replace('/(tabs)/settings');
        }}
      />
    );
  return <UnavailableDetail field={field} />;
}
function IOSAppsPreferences({ editor }: { editor: ReactNode }) {
  const ios = useIOSSelectionDevice();
  const onBack = () => {
    if (router.canGoBack()) router.back(); else router.replace('/(tabs)/settings');
  };
  return (
    <InstallationReviewPanel showOwnedSummary={false} wrapReview={content =>
      <EditorPage variant="detail" title="Distracting Apps" onBack={onBack}>
        <Text style={{ fontFamily: fonts.bold, fontSize: 28, color: colors.darkCanvas }}>Make room for focus</Text>
        {content}
      </EditorPage>
    }>
      {ios && editor ? <IOSAppsAccess editor={editor} device={ios} onBack={onBack} /> :
        <InlineStatus state="loading" message="Checking Screen Time access…" />}
    </InstallationReviewPanel>
  );
}
function IOSAppsAccess({ editor, device, onBack }: {
  editor: ReactNode;
  device: NonNullable<ReturnType<typeof useIOSSelectionDevice>>;
  onBack: () => void;
}) {
  const [access, setAccess] = useState<'checking' | 'approved' | 'needed' | 'error'>('checking');
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    const check = () => {
      void device.readStatus().then(status => {
        if (active) setAccess(status.authorization === 'authorized' ? 'approved' : 'needed');
      }).catch(() => { if (active) setAccess('error'); });
    };
    check();
    const unsubscribe = device.subscribe(check);
    return () => { active = false; unsubscribe(); };
  }, [device, attempt]);
  if (access === 'approved') return editor;
  return (
    <EditorPage variant="detail" title="Distracting Apps" onBack={onBack}>
      {access === 'checking' ? <InlineStatus state="loading" message="Checking Screen Time access…" /> :
        access === 'error' ? <Button label="Retry Screen Time check" onPress={() => setAttempt(value => value + 1)} /> :
          <Button label="Allow Screen Time access" busy={busy} onPress={async () => {
            setBusy(true);
            try { await device.requestAuthorization(); }
            catch { /* Refresh the current permission after denial or cancellation. */ }
            finally { setBusy(false); setAttempt(value => value + 1); }
          }} />}
    </EditorPage>
  );
}
function UnavailableDetail({ field }: { field: string }) {
  const [age, setAge] = useState<number | null>(null);
  const [activities, setActivities] = useState<ActivityDraft>({
    selected: [],
    customSelected: false,
    custom: '',
  });
  const [days, setDays] = useState<readonly number[]>([]);
  const [hours, setHours] = useState<HoursDraft>({
    start: '',
    end: '',
    nextDay: false,
  });
  const dirty =
    activities.customSelected ||
    activities.custom !== '' ||
    days.length > 0 ||
    Boolean(hours.start || hours.end);
  const guard = useRouteDraftGuard(dirty);
  const back = () =>
    guard.exit(() => {
      if (router.canGoBack()) router.back();
      else router.replace('/(tabs)/settings');
    });
  const editor =
    field === 'age' ? (
      <AgeEditor
        value={age}
        options={[]}
        onChange={setAge}
        onBack={back}
        dirty={false}
        state="unavailable"
      />
    ) : field === 'activities' ? (
      <ActivitiesEditor
        draft={activities}
        options={[]}
        onChange={setActivities}
        onBack={back}
        dirty={dirty}
        state="unavailable"
      />
    ) : field === 'apps' ? (
      <AppsEditor
        selection={{ kind: 'native', summary: null }}
        onBack={back}
        dirty={false}
        state="unavailable"
      />
    ) : ['days', 'hours', 'sessions'].includes(field) ? (
      <EditorPage
        title={
          field === 'days'
            ? 'Active Days'
            : field === 'hours'
              ? 'Active Hours'
              : 'App Sessions'
        }
        dirty={dirty}
        onBack={back}
      >
        {field === 'days' ? (
          <DaysEditor
            days={days}
            onChange={setDays}
            dirty={dirty}
            state="unavailable"
          />
        ) : field === 'hours' ? (
          <HoursEditor
            draft={hours}
            onChange={setHours}
            dirty={dirty}
            state="unavailable"
          />
        ) : (
          <SessionsEditor
            draft={{ count: null, minutes: null }}
            onChange={() => {}}
            dirty={false}
            state="unavailable"
          />
        )}
      </EditorPage>
    ) : (
      <EditorPage title="Settings" onBack={back}>
        <EmptyCard
          title="Setting unavailable"
          description="Return to Settings to choose an available option."
        />
      </EditorPage>
    );
  return (
    <View style={{ flex: 1 }}>
      {guard.confirmation}
      {editor}
    </View>
  );
}
