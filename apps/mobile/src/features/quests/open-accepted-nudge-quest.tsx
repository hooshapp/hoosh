import { router, useRootNavigationState } from 'expo-router';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { useIOSSelectionDevice } from '@/features/protection/native-owner-boundary';
import { useOptionalAccountData } from '@/infrastructure/query/account-data-provider';

export function OpenAcceptedNudgeQuest() {
  const scope = useOptionalAccountData()?.scope;
  const device = useIOSSelectionDevice();
  const rootKey = useRootNavigationState()?.key;
  const opened = useRef<string | null>(null);

  useEffect(() => {
    if (!rootKey || !scope || !device?.pendingNudgeQuest) return;
    let active = true;
    const open = async () => {
      if (AppState.currentState !== 'active') return;
      const pending = await device.pendingNudgeQuest!();
      if (!active || !scope.isCurrent() || AppState.currentState !== 'active' ||
          !pending || opened.current === pending.encounter) return;
      if (pending.title) {
        scope.client.setQueryData(scope.key('nudge-quest-handoff', pending.id, pending.encounter), pending);
      }
      router.push({ pathname: '/quest/[id]', params: { id: pending.id, nudge: pending.encounter } });
      opened.current = pending.encounter;
    };
    const refresh = () => { void open().catch(() => undefined); };
    const detach = device.subscribe(refresh);
    const foreground = AppState.addEventListener('change', state => {
      if (state === 'active') refresh();
    });
    refresh();
    return () => {
      active = false;
      detach();
      foreground.remove();
    };
  }, [device, rootKey, scope]);

  return null;
}
