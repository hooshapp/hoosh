import { Platform } from 'react-native';
import { Button } from '@/components/ui/button';
import { InlineStatus } from '@/components/ui/inline-status';
import { useAccountWeeklyPlan } from '@/features/plans/account-weekly-plan';
import { useRecommendations } from '@/features/recommendations/use-recommendations';
import { RecommendationFeedback } from '@/features/recommendations/recommendation-feedback';
import type { PreferencesNavigation } from './home-preferences';
import { HomeScreen } from './home-screen';
import { useIOSUsageComparison } from '@/features/history/ios-usage-comparison';
import { useHistory } from '@/features/history/use-history';
import { historyProjection } from '@/features/history/history-projection';
import { useRewards } from '@/features/rewards/use-rewards';
import { RewardsFeedback } from '@/features/rewards/rewards-feedback';
import { unavailableHome, type HomeModel } from './home-model';

export { UnavailableDeviceProtection } from '@/features/protection/device-protection';

export function ConnectedHomeScreen({
  onOpenHistory,
  onManageProtection,
  onOpenQuest,
}: {
  onOpen?: PreferencesNavigation;
  onOpenHistory?: () => void;
  onOpenQuest?: (id: string) => void;
  onManageProtection?: () => void;
}) {
  const recommendations = useRecommendations(onOpenQuest);
  const rewards = useRewards();
  const history = useHistory();
  const weekly = historyProjection(
    history.snapshot?.view,
    history.snapshot?.matching ?? false,
  ).weekly;
  const wallet = rewards.wallet;
  const renderUsage = useIOSUsageComparison();
  const rewardModel: HomeModel = wallet
    ? {
        ...unavailableHome,
        recommendation: recommendations.recommendation,
        weekly,
        credits: { state: 'ready', value: wallet.balance },
        dino: {
          state: 'ready',
          value: {
            percent: wallet.health,
            artwork: wallet.artwork,
            feedCost: wallet.feed_cost,
          },
        },
        streak:
          wallet.streak_days === null
            ? { state: 'unavailable' }
            : {
                state: 'ready',
                value: {
                  days: wallet.streak_days,
                  recentWeekComplete: wallet.recent_week_complete,
                },
              },
      }
    : {
        ...unavailableHome,
        weekly,
        recommendation: recommendations.recommendation,
      };
  return (
    <HomeScreen
      model={rewardModel}
      protectionPlacement="top"
      protection={Platform.OS === 'android' && onManageProtection
        ? <ProtectionWarning onReview={onManageProtection} /> : null}
      usageComparison={renderUsage?.(true)}
      onFeed={rewards.canFeed ? rewards.feed : undefined}
      feeding={rewards.feeding}
      onAcceptRecommendation={
        recommendations.canAct && onOpenQuest
          ? recommendations.accept
          : undefined
      }
      onSkipRecommendation={
        recommendations.canAct ? recommendations.skip : undefined
      }
      recommendationBusy={recommendations.busy}
      acceptedQuest={Boolean(recommendations.data?.accepted_quest_id)}
      recommendationFeedback={
        <RecommendationFeedback
          recommendations={recommendations}
          onOpen={onOpenQuest}
        />
      }
      onOpenHistory={onOpenHistory}
      preferences={<RewardsFeedback rewards={rewards} />}

    />
  );
}

function ProtectionWarning({ onReview }: { onReview(): void }) {
  const read = useAccountWeeklyPlan()?.plan.read;
  if (read?.phase !== 'ready') return null;
  const { enabled, native, otherInstallation } = read.installation;
  if (!enabled || otherInstallation) return null;
  const message = native.state === 'needs_permission'
    ? 'Your weekly plan is paused. Review Android Accessibility access to resume protection.'
    : native.state === 'failed' ? 'Hoosh could not confirm protection on this phone. Review your weekly plan.' : null;
  return message ? <>
    <InlineStatus state="unavailable" message={message} />
    <Button label="Review app protection" variant="secondary" onPress={onReview} />
  </> : null;
}
