import { useCallback, useRef, useState } from 'react';
import { AppState, Linking, PermissionsAndroid, Platform } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { settingsAssets } from '@/design/settings-assets';
import { useNativeOwner, type NativeOwner } from '@/features/protection/native-owner-boundary';
import { isRecord } from '@/infrastructure/api/errors';
import { useAccountData } from '@/infrastructure/query/account-data-provider';
import type { AccountScope } from '@/infrastructure/query/account-scope';
import { SettingsRow } from './settings-row';

type NotificationPreference = { enabled: boolean; available: boolean };

async function setting(native: NativeOwner, scope: AccountScope, next: boolean | null) {
  scope.assertCurrent();
  const token = await native.port.interventionOpen(native.owner);
  if (typeof token !== 'string') throw new Error('Notification settings unavailable');
  try {
    scope.assertCurrent();
    const response = await native.port.androidNudgeNotifications?.(native.owner, token, next);
    if (!isRecord(response) || typeof response.enabled !== 'boolean' || typeof response.available !== 'boolean') {
      throw new Error('Invalid notification status');
    }
    return { enabled: response.enabled, available: response.available };
  } finally {
    await native.port.interventionRelease(native.owner, token);
  }
}

export function AndroidNudgeNotificationSettings() {
  const native = useNativeOwner();
  return Platform.OS === 'android' && native?.port.androidNudgeNotifications
    ? <ActiveNotificationSettings binding={native} /> : null;
}

function ActiveNotificationSettings({ binding }: { binding: NativeOwner }) {
  const { scope } = useAccountData();
  const [result, setResult] = useState<{ binding: NativeOwner; status: NotificationPreference | null }>();
  const [working, setWorking] = useState<NativeOwner>();
  const action = useRef<NativeOwner | undefined>(undefined);
  const revision = useRef(0);
  useFocusEffect(useCallback(() => {
    if (!scope) return;
    const refresh = async () => {
      if (action.current === binding) return;
      const version = ++revision.current;
      const status = await setting(binding, scope, null).catch(() => null);
      if (scope.isCurrent() && revision.current === version) setResult({ binding, status });
    };
    void refresh();
    const listener = AppState.addEventListener('change', state => { if (state === 'active') void refresh(); });
    return () => { revision.current += 1; listener.remove(); };
  }, [binding, scope]));
  if (!scope) return null;
  const mine = result?.binding === binding ? result : null;
  const update = async () => {
    if (!mine || action.current === binding || !scope.isCurrent()) return;
    action.current = binding;
    revision.current += 1;
    setWorking(binding);
    try {
      if (!mine.status?.enabled && Number(Platform.Version) >= 33) {
        const grant = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
        scope.assertCurrent();
        if (grant === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) await Linking.openSettings();
        if (grant !== PermissionsAndroid.RESULTS.GRANTED) return;
      }
      const status = await setting(binding, scope, mine.status ? !mine.status.enabled : null);
      if (scope.isCurrent()) setResult({ binding, status });
    } catch {
      if (scope.isCurrent()) setResult({ binding, status: null });
    } finally {
      if (action.current === binding) action.current = undefined;
      setWorking(current => current === binding ? undefined : current);
    }
  };
  const label = !mine?.status ? 'Couldn’t read notification settings · tap to retry'
    : !mine.status.enabled ? 'Off · tap to enable'
      : mine.status.available ? 'On · tap to disable' : 'Blocked by Android · tap to disable';
  return <SettingsRow label="Session nudge notifications" icon={settingsAssets.tone}
    iconID="settings-session-notifications"
    value={!mine || working === binding ? { state: 'loading' } : { state: 'ready', text: label }}
    onPress={mine && working !== binding ? () => { void update(); } : undefined} />;
}
