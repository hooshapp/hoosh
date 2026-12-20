import type { HistoryView, HistoryWindow } from '@disconnect/contracts';
import type { HistoryModel, HistoryMetric } from './history-model';
import { unavailableHistory } from './history-model';
import type { HistoryDetail, HistoryPeriods } from './history-details-model';
import type { HomeModel } from '../home/home-model';
import type { RollingHistory } from './rolling-history';
const hours = (ms: number) => ms / 3600000;
const displayHours = (ms: number) =>
  hours(ms).toLocaleString(undefined, { maximumFractionDigits: 2 });
const range = (start: string, end: string) =>
  `${start} to ${new Date(Date.parse(end) - 86400000).toISOString().slice(0, 10)}`;
const source =
  'Android selected-app foreground estimate · complete local days';
function metric(
  value: number,
  display: string,
  period: string,
  coverage: string,
): HistoryMetric {
  return { value, display, period, source, coverage };
}
export function historyProjection(
  view: HistoryView | undefined,
  comparison?: RollingHistory,
): {
  summary: HistoryModel;
  monthlySummary: HistoryModel;
  periods: HistoryPeriods;
  weekly: HomeModel['weekly'];
} {
  const periods: HistoryPeriods = {
    week: { state: 'unavailable' },
    month: { state: 'unavailable' },
  };
  if (!view)
    return {
      summary: unavailableHistory,
      monthlySummary: unavailableHistory,
      periods,
      weekly: { state: 'unavailable' },
    };
  const detail = (w: HistoryWindow, measurement?: RollingHistory['week']): HistoryDetail | null => {
    if (!measurement?.result) return null;
    const { previousStart, prior, recent, saved, percent, filled, annualHours } = measurement.result;
    const p = range(w.starts_on, w.ends_before);
    const coverage = `${w.expected_days}/${w.expected_days} closed days reported · ${view.selected_count} saved apps · ${view.timezone_id}`;
    const previous = range(previousStart, w.starts_on);
    return {
      eligible: true,
      baseline: metric(hours(prior), displayHours(prior), previous, coverage),
      current: metric(hours(recent), displayHours(recent), p, coverage),
      savedHours: metric(hours(saved), displayHours(saved), p, coverage),
      reduction: metric(percent ?? 0, percent === null ? '—' : String(Math.floor(Math.abs(saved) * 10000 / prior) / 100), p, coverage),
      percentageAvailable: percent !== null,
      filledCircles: filled,
      annualHours,
      narrative: [
        `You used your saved apps for ${displayHours(recent)} hours during ${p}, compared with ${displayHours(prior)} hours during ${previous}.`,
        saved === 0 ? 'Your usage stayed the same.' : `You spent ${displayHours(Math.abs(saved))} ${saved > 0 ? 'fewer' : 'more'} hours on these apps.`,
        'These estimates use complete days of Android foreground activity for the same saved apps.',
      ],
    };
  };
  const week = detail(view.week, comparison?.week),
    month = detail(view.month, comparison?.month);
  const readyPeriods: HistoryPeriods = {
    week: week ? { state: 'ready', data: week } : { state: 'unavailable' },
    month: month ? { state: 'ready', data: month } : { state: 'unavailable' },
  };
  function summary(
    w: HistoryWindow,
    measured: HistoryDetail | null,
  ): HistoryModel {
    const counts = w.turn_offs,
      total = counts.initial + counts.expired + counts.mid_session;
    const turnOffs: HistoryMetric = {
      value: total,
      display: String(total),
      period: range(w.starts_on, w.ends_before),
      source: 'Synced explicit Return home receipts',
      coverage: `Opening ${counts.initial} · session-end ${counts.expired} · mid-session ${counts.mid_session}. Unsynced/device gaps are not included.`,
    };
    return {
      periodDays: w.expected_days as 7 | 28,
      periodLabel: range(w.starts_on, w.ends_before),
      turnOffs: { state: 'ready', data: turnOffs },
      screenTime: measured
        ? {
            state: 'ready',
            data: {
              eligible: true,
              before: measured.baseline,
              now: measured.current,
            },
          }
        : { state: 'unavailable' },
      savedHours: measured
        ? { state: 'ready', data: measured.savedHours }
        : { state: 'unavailable' },
    };
  }
  return {
    summary: summary(view.week, week),
    monthlySummary: summary(view.month, month),
    periods: readyPeriods,
    weekly: week
      ? {
          state: 'ready',
          value: {
            hours: week.savedHours.value,
            periodLabel: 'last 7 closed days',
            rangeLabel: week.current.period,
            sourceLabel: source,
            coverageLabel: week.current.coverage,
          },
        }
      : { state: 'unavailable' },
  };
}
