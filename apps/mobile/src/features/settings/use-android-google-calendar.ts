import { approveAndroidSource } from './android-source-disclosure';
import { useEffect, useRef, useState } from 'react';
import { AppState, Linking, PermissionsAndroid, Platform } from 'react-native';
import { useNativeOwner, type NativeOwner } from '@/features/protection/native-owner-boundary';
import { useAccountData } from '@/infrastructure/query/account-data-provider';
import type { AccountScope } from '@/infrastructure/query/account-scope';
import type { SettingsValue } from './settings-model';

const labels = {
  off: 'Use Google calendars synced to this phone',
  connected: 'Connected through Android sync · tap to disconnect',
  permission: 'Calendar permission needed · tap to review',
  sync_required: 'Google Calendar sync needed · tap to check',
  unavailable: 'Couldn’t read Google calendars · tap to retry',
};
type CalendarStatus = keyof typeof labels;

async function calendarSettings(binding: NativeOwner, scope: AccountScope, enabled: boolean | null): Promise<CalendarStatus> {
  scope.assertCurrent();
  const token = await binding.port.interventionOpen(binding.owner);
  if (typeof token !== 'string') return 'unavailable';
  try {
    scope.assertCurrent();
    const result = await binding.port.androidCalendarSettings?.(binding.owner, token, enabled);
    return typeof result === 'string' && Object.hasOwn(labels, result) ? result as CalendarStatus : 'unavailable';
  } finally {
    await binding.port.interventionRelease(binding.owner, token);
  }
}

export function useAndroidGoogleCalendar(): { value: SettingsValue; onPress?: () => void } {
  const native = useNativeOwner();
  const { scope } = useAccountData();
  const binding = Platform.OS === 'android' && native?.port.androidCalendarSettings ? native : null;
  const [result, setResult] = useState<{ binding: NativeOwner; status: CalendarStatus }>();
  const [busy, setBusy] = useState<NativeOwner>();
  const pending = useRef<NativeOwner | null>(null);
  const revision = useRef(0);

  useEffect(() => {
    if (!binding || !scope) return;
    let live = true;
    const refresh = async () => {
      if (pending.current === binding) return;
      const version = ++revision.current;
      const status = await calendarSettings(binding, scope, null).catch(() => 'unavailable' as const);
      if (live && revision.current === version && scope.isCurrent()) {
        // Keep the reason visible if a connection attempt found no synced calendars.
        setResult(previous => previous?.binding === binding && previous.status === 'sync_required' && status === 'off'
          ? previous : { binding, status });
      }
    };
    void refresh();
    const listener = AppState.addEventListener('change', state => { if (state === 'active') void refresh(); });
    return () => { live = false; revision.current += 1; listener.remove(); };
  }, [binding, scope]);

  if (!binding || !scope) return { value: { state: 'unavailable' } };
  const status = result?.binding === binding ? result.status : null;
  if (!status || busy === binding) return { value: { state: 'loading' } };

  return {
    value: { state: 'ready', text: labels[status] },
    onPress: () => {
      if (!scope.isCurrent() || pending.current === binding) return;
      pending.current = binding;
      const version = ++revision.current;
      setBusy(binding);
      const connect = async () => {
        if (status === 'connected') return calendarSettings(binding, scope, false);
        if (!await approveAndroidSource('sync')) return status;
        scope.assertCurrent();
        if (revision.current !== version) return status;
        const access = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.READ_CALENDAR);
        scope.assertCurrent();
        if (revision.current !== version) return status;
        if (access === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) {
          await Linking.openSettings().catch(() => undefined);
        }
        if (access !== PermissionsAndroid.RESULTS.GRANTED) return 'permission' as const;
        const next = await calendarSettings(binding, scope, true);
        if (next === 'sync_required' && status === 'sync_required' && scope.isCurrent()) {
          await Linking.sendIntent('android.settings.SYNC_SETTINGS').catch(() => undefined);
        }
        return next;
      };
      void connect().catch(() => 'unavailable' as const).then(next => {
        if (revision.current === version && scope.isCurrent()) setResult({ binding, status: next });
      }).finally(() => {
        if (pending.current === binding) pending.current = null;
        setBusy(current => current === binding ? undefined : current);
      });
    },
  };
}
