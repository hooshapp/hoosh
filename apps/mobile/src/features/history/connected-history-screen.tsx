import { Platform, Text } from 'react-native';
import { colors, fonts } from '@/design/tokens';
import { InlineStatus } from '@/components/ui/inline-status';
import { HistoryCollectionControls } from './history-collection-settings';
import { HistoryExperience } from './history-experience';
import { historyProjection } from './history-projection';
import { useIOSUsageComparison } from './ios-usage-comparison';
import { useHistory } from './use-history';
export function ConnectedHistoryScreen({ collectionReview = false }: { collectionReview?: boolean }) {
  const history = useHistory(),
    snapshot = history.snapshot;
  const renderUsage = useIOSUsageComparison();
  const projection = historyProjection(
    snapshot?.view,
    snapshot?.comparison,
  );
  const guidance = Platform.OS === 'android' && snapshot?.native === 'not_started' ? (
    <Text style={{ color: colors.warmForeground, fontFamily: fonts.medium, fontSize: 14, lineHeight: 21, marginTop: 20 }}>
      To compare screen time, open Settings → History settings and start collection for your selected apps.
    </Text>
  ) : null;
  return (
    <HistoryExperience
      summary={projection.summary}
      monthlySummary={projection.monthlySummary}
      periods={projection.periods}
      renderUsageComparison={renderUsage ? (period, page) => renderUsage(false, period === 'month' ? 28 : 7, page) : undefined}
      onRetry={history.refresh}
      controls={collectionReview ? <HistoryCollectionControls history={history} /> : history.loading ? <InlineStatus state="loading" message="Loading History…" /> : !snapshot || !history.online ? <InlineStatus state="error" message="History could not be loaded." onRetry={history.refresh} /> : guidance}
    />
  );
}
