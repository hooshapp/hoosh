import { useState, type ReactNode } from 'react';
import { HistoryScreen } from './history-screen';
import { HistoryDetails } from './history-details';
import type { HistoryModel } from './history-model';
import type { HistoryPeriod, HistoryPeriods } from './history-details-model';
type HistoryPage = "summary" | "progress" | "reclaimed";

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

  function navigate(next: HistoryPage) {
    setPage(next);
  }

  function changePeriod(next: HistoryPeriod) {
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

  // Only one remote Screen Time report should be active at a time.
  return render(page, period);
}
