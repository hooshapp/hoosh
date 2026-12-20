import { Platform } from 'react-native';
import { router } from 'expo-router';
import { ConnectedHomeScreen } from '@/features/home/connected-home-screen';
import { useOptionalAccountData } from '@/infrastructure/query/account-data-provider';
import { HomeScreen } from '@/features/home/home-screen';
import { unavailableHome } from '@/features/home/home-model';
import { DeviceProtection } from '@/features/protection/device-protection';

export default function Home() {
  const account = useOptionalAccountData();
  const open = (field: string) => () =>
    router.push({ pathname: '/settings/[field]', params: { field } });
  if (account?.scope)
    return (
      <ConnectedHomeScreen
        onManageProtection={() => Platform.OS === 'android' ? router.push('/settings/device') : router.navigate('/(tabs)/settings')}
        onOpenQuest={(id) =>
          router.push({ pathname: '/quest/[id]', params: { id } })
        }
        onOpenHistory={() => router.push('/(tabs)/history')}
        onOpen={{
          activities: open('activities'),
          days: open('days'),
          hours: open('hours'),
          sessions: open('sessions'),
        }}
      />
    );
  return (
    <HomeScreen model={unavailableHome} protection={<DeviceProtection />} />
  );
}
