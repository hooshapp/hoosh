import { useIOSSelectionDevice, useNativeOwner } from '@/features/protection/native-owner-boundary';
import { weeklyPort } from '@/features/plans/account-weekly-plan';
import { AcceptedPlanUnavailable, activateAcceptedPlan } from './activate-accepted-plan';
import type { SettingsPatch, SettingsView } from '@disconnect/contracts';
import { useEffect, useRef, useState } from 'react';
import { useAccountData } from '@/infrastructure/query/account-data-provider';
import { useSettingsQuery, useSettingsMutation } from '@/features/settings/settings-query';
import { changedSettings, hasSettingsChanges, reviewedSetupSettings } from './setup-model';
import type { OnboardingProgress } from './progress-repository';
import { PlanLoadingScreen, PlanSuggestionScreen } from './figma-plan-screens';
import { QuestionnairePermission } from './questionnaire-permission';
import { Screen } from '@/components/ui/screen';

/** The accepted plan saves behind the existing Figma screens, with readback before retry. */
export function SetupPlanSave({ progress, busy, record, onEdit, onLeave }: {
  progress: OnboardingProgress; busy: boolean;
  record(next: OnboardingProgress, expectedAttempt?: SettingsPatch): Promise<boolean>;
  onEdit(): void;
  onLeave?(): void;
}) {
  const { scope, availability } = useAccountData();
  const nativeOwner = useNativeOwner();
  const ios = useIOSSelectionDevice();
  const query = useSettingsQuery();
  const [failed, setFailed] = useState(false);
  const [activationFailed, setActivationFailed] = useState(false);
  const [activationBlocker, setActivationBlocker] = useState<AcceptedPlanUnavailable['reason']>();
  const [reviewingApps, setReviewingApps] = useState(false);
  const [targetsUpdated, setTargetsUpdated] = useState(false);
  const [working, setWorking] = useState(false);
  const started = useRef(false), running = useRef(false);
  async function finish(settings: SettingsView | null, attempt?: SettingsPatch) {
    let step: 'permission' | 'complete' = ios ? 'permission' : 'complete';
    let selectionRevision: number | undefined;
    let timedOut = false;
    let deadline: ReturnType<typeof setTimeout> | undefined;
    try {
      const port = nativeOwner && weeklyPort(nativeOwner);
      if (!scope?.canRun() || !nativeOwner || !port) throw new Error('Device unavailable');
      selectionRevision = await Promise.race([
        (async () => {
          if (ios && (await ios.readStatus()).authorization !== 'authorized') {
            throw new AcceptedPlanUnavailable('permission');
          }
          scope.assertCurrent();
          const current = ios ? await ios.readSelection().catch(() => {
            throw new AcceptedPlanUnavailable('selection');
          }) : undefined;
          scope.assertCurrent();
          if (timedOut) throw new Error('Protection confirmation expired');
          if (current && (current.needsReselection || !current.selectedAppCount ||
            (progress.questions?.nativeTargetCount && current.selectedAppCount !== progress.questions.nativeTargetCount))) {
            throw new AcceptedPlanUnavailable('selection');
          }
          const revision = current?.revision ?? progress.selectionRevision;
          await activateAcceptedPlan({
            owner: nativeOwner.owner, port, draft: settings?.plan_draft,
            selectionRevision: revision, recoverPending: ios?.recover,
            assertCurrent: () => {
              scope.assertCurrent();
              if (timedOut) throw new Error('Protection confirmation expired');
            },
          });
          return revision;
        })(),
        new Promise<never>((_, reject) => {
          deadline = setTimeout(() => {
            timedOut = true;
            reject(new Error('Protection confirmation expired'));
          }, 15000);
        }),
      ]);
    } catch (error) {
      if (!scope?.isCurrent()) return;
      if (!ios && error instanceof AcceptedPlanUnavailable && error.reason === 'permission') {
        // Usage Access and Accessibility are separate Android grants. Keep the saved selection.
        step = 'permission';
        selectionRevision = progress.selectionRevision;
      } else {
        running.current = false;
        setWorking(false);
        setFailed(true);
        setActivationFailed(true);
        if (error instanceof AcceptedPlanUnavailable) setActivationBlocker(error.reason);
        return;
      }
    } finally {
      clearTimeout(deadline);
    }
    const saved = await record({ ...progress, step, selectionRevision, activities: settings?.activities,
      planDraft: settings?.plan_draft, settingsRevision: settings?.revision,
      settingsBaseRevision: undefined, settingsAttempt: undefined }, attempt);
    if (!saved && scope?.isCurrent()) { running.current = false; setWorking(false); setFailed(true); }
  }
  const mutation = useSettingsMutation({
    onSuccess: (response, attempt) => { void finish(response.settings, attempt); },
    onError: () => { running.current = false; setWorking(false); setFailed(true); },
  });
  async function save() {
    if (!scope?.canRun() || running.current || busy) return;
    running.current = true; setWorking(true); setFailed(false); setActivationBlocker(undefined); setTargetsUpdated(false);
    try {
      const result = await query.refetch({ cancelRefetch: false });
      if (!scope.isCurrent()) return;
      if (result.isError || !result.data) throw new Error('read');
      const latest = result.data.settings;
      const patch = changedSettings(reviewedSetupSettings(progress, latest), latest);
      if (!hasSettingsChanges(patch)) { await finish(latest, progress.settingsAttempt); return; }
      // Readback prevents replaying an uncertain write that already committed.
      if (!await record({ ...progress, settingsBaseRevision: latest?.revision ?? 0,
        settingsAttempt: patch }, progress.settingsAttempt)) throw new Error('storage');
      if (!scope.canRun()) throw new Error('account');
      mutation.submit(patch);
    } catch {
      if (scope?.isCurrent()) { running.current = false; setWorking(false); setFailed(true); }
    }
  }
  useEffect(() => {
    if (started.current || availability !== 'ready' || !query.data || busy) return;
    if (!scope?.canRun()) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled || started.current || !scope.canRun()) return;
      started.current = true;
      void save();
    });
    return () => { cancelled = true; };
  });
  const canReviewApps = !!ios && (activationBlocker === 'permission' || activationBlocker === 'selection');
  async function saveTargets(revision?: number, count?: number) {
    if (!revision || !count || !progress.questions || !scope?.isCurrent()) return;
    if (await record({
      ...progress, selectionRevision: revision, permissionDeferred: undefined,
      questions: { ...progress.questions, nativeTargetCount: count },
    }, progress.settingsAttempt)) {
      setReviewingApps(false);
      setActivationBlocker(undefined);
      setTargetsUpdated(true);
    }
  }
  if (reviewingApps) return <Screen dark title="Screen Time access">
    <QuestionnairePermission selectionQuestion busy={busy} onBack={() => setReviewingApps(false)}
      onContinue={(_deferred, revision, count) => { void saveTargets(revision, count); }} />
  </Screen>;
  if (!failed && !query.isError && availability === 'ready') return <PlanLoadingScreen saving busy apps="Your selected apps" hobbies="" onSkip={() => undefined} />;
  const plan = progress.planDraft;
  return <PlanSuggestionScreen description={targetsUpdated ? "Your target apps are ready. Apply your saved plan to start protection." : activationFailed ? "Your plan is saved. We couldn’t confirm app protection yet; your choices are still here." : "Your plan is ready. We couldn’t save it yet; your choices are still here."}
    apps={[{ name: 'Your selected apps', minutes: plan?.session_minutes ?? null,
      caption: `${plan?.session_count ?? '—'} sessions per day`, detail: 'The plan you chose.' }]}
    estimate={{ label: 'Your plan', detail: activationFailed ? 'Saved to your account.' : 'Nothing is marked complete until your plan is saved.' }}
    error={targetsUpdated ? undefined
      : activationBlocker === 'build' ? 'This build can save plans. App blocking requires the physical-device test build.'
      : activationBlocker === 'permission' ? 'Allow Screen Time access to apply your saved plan.'
      : activationBlocker === 'selection' ? 'Confirm the target apps on this iPhone before applying your saved plan.'
      : activationFailed ? 'Couldn’t confirm that app protection started. Try applying your saved plan again.'
      : 'Couldn’t save your plan. Try accepting it again.'}
    acceptLabel={canReviewApps && !targetsUpdated ? 'Review Screen Time access' : targetsUpdated || activationFailed ? 'Apply saved plan' : undefined}
    busy={working || busy}
    onAccept={() => { if (canReviewApps && !targetsUpdated) setReviewingApps(true); else void save(); }} onManual={onEdit} onSkip={onLeave ?? (() => undefined)} />;
}
