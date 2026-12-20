import { approveAndroidSource } from './android-source-disclosure';
import { useAndroidGoogleCalendar } from './use-android-google-calendar';
import { useCallback, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Button } from '@/components/ui/button';
import { settingsAssets } from '@/design/settings-assets';
import { useNativeOwner, type NativeOwner } from '@/features/protection/native-owner-boundary';
import { useAccountData } from '@/infrastructure/query/account-data-provider';
import {
  androidGoogleConnection,
  type AndroidGoogleSource,
  type AndroidGoogleStatus,
} from '@/infrastructure/native/android-google-sources';
import { SettingsRow } from './settings-row';

export function AndroidGoogleSourceSettings() {
  const native = useNativeOwner();
  const synced = useAndroidGoogleCalendar();
  return Platform.OS === 'android' && native && (native.port.androidCalendarSettings || native.port.androidGoogleSource) ? <>
    {native.port.androidGoogleSource ? <>
    <SourceSetting source="calendar" title="Direct Google Calendar" description="Use without Android Calendar sync" />
    <SourceSetting source="tasks" title="Google Tasks" description="Use unfinished Google Tasks in nudges and quests" />
    </> : null}
    {native.port.androidCalendarSettings ? <SettingsRow label="Android calendar sync" value={synced.value}
      icon={settingsAssets.calendar} iconID="settings-android-sync" onPress={synced.onPress} /> : null}
  </> : null;
}

function SourceSetting({ source, title, description }: { source: AndroidGoogleSource; title: string; description: string }) {
  const native = useNativeOwner();
  const { scope } = useAccountData();
  const binding = native?.port.androidGoogleSource ? native : null;
  const [seen, setSeen] = useState<{ binding: NativeOwner; status: AndroidGoogleStatus }>();
  const [pending, setPending] = useState<NativeOwner>();
  const active = useRef<NativeOwner | undefined>(undefined);
  useFocusEffect(useCallback(() => {
    if (!binding || !scope) return;
    let live = true;
    const refresh = async () => {
      if (active.current === binding) return;
      const status = await androidGoogleConnection(binding, scope, source, 'status').catch(() => 'unavailable' as const);
      if (live && active.current !== binding && scope.isCurrent()) setSeen({ binding, status });
    };
    void refresh();
    const timer = setInterval(() => { void refresh(); }, 5_000);
    return () => { live = false; clearInterval(timer); };
  }, [binding, scope, source]));
  if (!binding || !scope) return null;
  const status = seen?.binding === binding ? seen.status : null;
  const label = status === 'connected' ? 'Connected · tap to disconnect'
    : status === 'permission' ? 'Permission needed · tap to reconnect'
      : status === 'unavailable' ? 'Couldn’t read Google data · tap to retry' : description;
  const change = (action: 'connect' | 'disconnect') => {
    if (active.current === binding || !scope.isCurrent()) return;
    active.current = binding;
    setPending(binding);
    void androidGoogleConnection(binding, scope, source, action).catch(() => 'unavailable' as const).then(status => {
      if (scope.isCurrent()) setSeen({ binding, status });
    }).finally(() => {
      if (active.current === binding) active.current = undefined;
      setPending(current => current === binding ? undefined : current);
    });
  };
  const waiting = pending === binding || !status;
  return <>
    <SettingsRow label={title} value={waiting ? { state: 'loading' } : { state: 'ready', text: label }}
      icon={settingsAssets.calendar} iconID={`settings-google-${source}`}
      onPress={waiting ? undefined : () => {
        if (status === 'connected') change('disconnect');
        else void approveAndroidSource(source).then(approved => { if (approved) change('connect'); });
      }} />
    {status === 'permission' || status === 'unavailable' ? (
      <Button label={`Disconnect ${title}`} variant="secondary" disabled={waiting} onPress={() => change('disconnect')} />
    ) : null}
  </>;
}
