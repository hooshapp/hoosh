import { Redirect } from 'expo-router';
import { useEffect, useState, type PropsWithChildren } from 'react';
import { ActivityIndicator, Platform, Text, View } from 'react-native';
import { AppSignOutAction, useAppRuntime } from '@/features/account/app-runtime-context';
import { useIdentityQuery } from '@/features/account/identity-query';
import { useAccountData, useOptionalAccountData } from '@/infrastructure/query/account-data-provider';
import { useSettingsQuery } from '@/features/settings/settings-query';
import { Button } from '@/components/ui/button';
import { InlineStatus } from '@/components/ui/inline-status';
import { Screen } from '@/components/ui/screen';
import { colors } from '@/design/tokens';
import type { OnboardingProgressRead } from './progress-repository';
import { setupNeedsResume } from './setup-model';
import { setupRepository } from './progress-storage';

/** Guard the actual tab layout, not a root pathname notification after Home has rendered. */
export function SetupEntryGate({ children }: PropsWithChildren) {
  const account = useOptionalAccountData();
  // Isolated, unsigned component previews have no private runtime or account.
  if (!account?.scope) return <>{children}</>;
  return <PrivateSetupEntry key={account.scope.id}>{children}</PrivateSetupEntry>;
}
function PrivateSetupEntry({ children }: PropsWithChildren) {
  const runtime = useAppRuntime();
  const project = runtime?.nativeNamespace;
  const { scope, availability } = useAccountData();
  const signup = !!scope && runtime?.isSignupSession?.(scope.account) === true;
  const identity = useIdentityQuery();
  const settings = useSettingsQuery();
  const saved = settings.data?.settings;
  const needsSetup = saved !== undefined && setupNeedsResume(saved);
  const checkProgress = (signup && saved?.onboarding_stage !== 'complete') || needsSetup;
  const [progress, setProgress] = useState<OnboardingProgressRead | null>(null);
  const [attempt, setAttempt] = useState(0);
  const verified = scope && !identity.isError && identity.data?.user_id === scope.account.user_id;
  useEffect(() => {
    if (!checkProgress || !project || !scope || !verified) return;
    let active = true;
    void setupRepository(project).read(scope).then(value => {
      if (active && scope.isCurrent()) setProgress(value);
    }).catch(() => { if (active && scope.isCurrent()) setProgress({ status: 'read_failed' }); });
    return () => { active = false; };
  }, [checkProgress, project, scope, verified, attempt]);
  const skipped = scope?.client.getQueryData(scope.key('setup-resume-dismissed')) === true;
  const previous = progress?.status === 'found' ? progress.progress : null;
  const missingSavedRecord = needsSetup && !saved?.onboarding_stage && previous?.settingsRevision !== undefined;
  const progressFailed = checkProgress && !saved?.onboarding_stage && (progress?.status === 'read_failed' || progress?.status === 'incompatible');
  const failed = !project || availability !== 'ready' || identity.isError || settings.isError ||
    settings.isPaused || progressFailed;

  const ios = Platform.OS === 'ios';
  function retry() {
    if (ios && availability === 'api_paused' && runtime) {
      void runtime.controller.recoverSession().catch(() => undefined);
      return;
    }
    setProgress(null);
    setAttempt(value => value + 1);
    void identity.refetch();
    void settings.refetch();
  }

  if (ios && (availability === 'recovering' || (!failed &&
    (!verified || !settings.data || (checkProgress && !progress))))) {
    return <View testID="setup-entry-loading" style={{ flex: 1, backgroundColor: colors.warmCanvas,
      justifyContent: 'center', alignItems: 'center', gap: 14 }}>
      <ActivityIndicator color={colors.readableSuccess} />
      <Text accessibilityLiveRegion="polite" style={{ color: colors.warmForeground }}>Checking your saved setup…</Text>
    </View>;
  }
  if (failed) return <Screen dark={!ios} title={ios ? "Can’t open Hoosh yet" : "Completing sign-in…"}>
    <InlineStatus state="unavailable" message="Hoosh couldn’t verify your saved setup. Connect and try again." />
    <Button label="Try again" onPress={retry} />
    <AppSignOutAction />
  </Screen>;
  if (!verified || !settings.data || (checkProgress && !progress)) return <View testID="setup-entry-loading" accessibilityLabel="Checking your saved setup" style={{ flex: 1, backgroundColor: colors.darkCanvas }} />;
  const required = missingSavedRecord ||
    (progress?.status === 'found' && progress.progress.step !== 'complete') ||
    (needsSetup && (progress?.status === 'not_started' || !!saved?.onboarding_stage));
  if (checkProgress && required && !skipped) return <Redirect href="/(onboarding)/welcome" />;
  return <>{children}</>;
}
