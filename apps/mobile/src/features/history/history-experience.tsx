import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { HistoryScreen } from './history-screen';
import { colors } from '@/design/tokens';
import { HistoryDetails } from './history-details';
import type { HistoryModel } from './history-model';
import type { HistoryPeriod, HistoryPeriods } from './history-details-model';
type HistoryPage = "summary" | "progress" | "reclaimed";
type HistoryVisit = { page: HistoryPage; period: HistoryPeriod };

/** Local page/period navigation only. The owner supplies independent, scoped readings. */
export function HistoryExperience({
  summary,
  monthlySummary,
  periods,
  onRetry,
  controls,
  renderUsageComparison,
}: {
  summary: HistoryModel;
  monthlySummary?: HistoryModel;
  periods: HistoryPeriods;
  onRetry?: () => void;
  controls?: ReactNode;
  renderUsageComparison?: (period: HistoryPeriod, page: HistoryPage) => ReactNode;
}) {
  const [page, setPage] = useState<HistoryPage>('summary');
  const [period, setPeriod] = useState<HistoryPeriod>('week');
  const [visited, setVisited] = useState<HistoryVisit[]>([{ page: 'summary', period: 'week' }]);

  const hasNativeReport = !!renderUsageComparison;
  useEffect(() => {
    if (!hasNativeReport || page === 'reclaimed') return;
    const next = page === 'summary' ? 'progress' : 'reclaimed';
    // Give the foreground report the first request, then prepare only the next page.
    const timer = setTimeout(() => {
      setVisited(current => current.some(visit => visit.page === next && visit.period === period)
        ? current
        : [...current, { page: next, period }]);
    }, 400);
    return () => clearTimeout(timer);
  }, [hasNativeReport, page, period]);

  function remember(next: HistoryPage, nextPeriod: HistoryPeriod) {
    if (!renderUsageComparison) return;
    setVisited(current => current.some(visit => visit.page === next && visit.period === nextPeriod)
      ? current
      : [...current, { page: next, period: nextPeriod }]);
  }

  function navigate(next: HistoryPage) {
    remember(next, period);
    setPage(next);
  }

  function changePeriod(next: HistoryPeriod) {
    remember(page, next);
    setPeriod(next);
  }

  function render(target: HistoryPage, period: HistoryPeriod) {
    const usageComparison = renderUsageComparison?.(period, target);
    if (target === 'summary') {
      return (
        <HistoryScreen
          model={period === 'month' && monthlySummary ? monthlySummary : summary}
          onNext={() => navigate('progress')}
          onRetry={onRetry}
          controls={controls}
          usageComparison={usageComparison}
        />
      );
    }
    return (
      <HistoryDetails
        reading={periods[period]}
        period={period}
        onPeriodChange={changePeriod}
        reclaimed={target === 'reclaimed'}
        onBack={() => navigate(target === 'reclaimed' ? 'progress' : 'summary')}
        onNext={() => navigate('reclaimed')}
        onRetry={onRetry}
        controls={controls}
        usageComparison={usageComparison}
      />
    );
  }

  if (!renderUsageComparison) return render(page, period);
  // Keep the report surfaces behind the opaque active page. A zero-alpha
  // ancestor can prevent iOS from compositing the report while it preloads.
  const panels = visited.some(visit => visit.page === page && visit.period === period)
    ? visited
    : [...visited, { page, period }];
  return (
    <View style={styles.container}>
      {panels.map(visit => {
        const active = visit.page === page && visit.period === period;
        return (
          <View
            key={`${visit.page}:${visit.period}`}
            pointerEvents={active ? 'auto' : 'none'}
            accessibilityElementsHidden={!active}
            importantForAccessibility={active ? 'auto' : 'no-hide-descendants'}
            style={[StyleSheet.absoluteFill, active ? styles.active : styles.covered]}
          >
            {render(visit.page, visit.period)}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  active: { zIndex: 1, backgroundColor: colors.warmCanvas },
  covered: { zIndex: 0 },
});
