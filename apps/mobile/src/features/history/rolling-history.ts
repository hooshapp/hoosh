import type { HistoryPut, HistoryView, HistoryWindow } from '@disconnect/contracts';

type Series = Omit<HistoryPut, 'expected_revision'>;
export type RollingHistory = NonNullable<ReturnType<typeof rollingHistory>>;

// Date-only keys are calendar labels. Never scale actual usage on short or long DST days.
function previousDate(end: string, days: number) {
  const date = new Date(end + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

export function matchesSeries(view: HistoryView, series: Series) {
  return series.series_id === view.series_id && series.timezone_id === view.timezone_id &&
    series.started_on === view.started_on && series.selected_count === view.selected_count;
}

/** Only decoded, owner-scoped series may contribute. The v1 API still reports a fixed baseline. */
export function rollingHistory(view: HistoryView, series: Series) {
  if (!matchesSeries(view, series)) return undefined;
  const totals = new Map(series.days.filter(d => d.coverage === 'reported').map(d => [d.day, d.usage_ms]));
  function compare(window: HistoryWindow) {
    const count = window.expected_days;
    let prior = 0, recent = 0, reported = 0;
    for (let i = 1; i <= count * 2; i++) {
      const value = totals.get(previousDate(window.ends_before, i));
      if (value == null) continue;
      reported++;
      if (i <= count) recent += value;
      else prior += value;
    }
    if (reported !== count * 2) return { reported, result: null };
    const saved = prior - recent;
    return { reported, result: {
      previousStart: previousDate(window.starts_on, count), prior, recent, saved,
      percent: prior ? saved * 100 / prior : null,
      filled: prior ? Math.max(0, Math.floor(saved * 10 / prior)) : null,
      annualHours: saved > 0 ? saved / 3600000 / count * 365 : null,
    } };
  }
  return { week: compare(view.week), month: compare(view.month) };
}
