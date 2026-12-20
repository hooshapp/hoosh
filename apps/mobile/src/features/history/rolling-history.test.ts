import { describe, expect, it } from 'vitest';
import { historyFixture as view, historySeries } from './__tests__/history-fixture';
import { rollingHistory } from './rolling-history';
import { historyProjection } from './history-projection';

describe('Android rolling History', () => {
  it('compares adjacent 7 and 28 complete days and ignores the legacy fixed baseline', () => {
    const series = historySeries();
    // An early high day affects the prior month only. The first and last weeks differ.
    series.days[0].usage_ms += 3600000;
    const comparison = rollingHistory(view, series)!;
    expect(comparison.week.result).toMatchObject({
      previousStart: '2026-10-30', prior: 14 * 3600000, recent: 7 * 3600000, annualHours: 365,
    });
    expect(comparison.month.result).toMatchObject({
      previousStart: '2026-09-18', prior: 57 * 3600000, recent: 28 * 3600000, saved: 29 * 3600000,
    });
    const projection = historyProjection(view, comparison);
    expect(projection.periods.month).toMatchObject({
      state: 'ready', data: { baseline: { period: '2026-09-18 to 2026-10-15' } },
    });
    expect(historyProjection(view).weekly.state).toBe('unavailable');
  });

  it('requires every date, ignores today and never promotes missing days to zero', () => {
    const series = historySeries();
    series.days.shift();
    series.days.push({ day: view.week.ends_before, coverage: 'reported', usage_ms: 1 });
    const partial = rollingHistory(view, series)!;
    expect(partial.month).toEqual({ reported: 55, result: null });
    expect(partial.week.result?.recent).toBe(7 * 3600000);
    series.days.splice(-9, 1);
    expect(rollingHistory(view, series)?.week).toEqual({ reported: 13, result: null });
    for (const coverage of ['missing', 'interrupted', 'capped'] as const) {
      const rows = historySeries();
      const days = rows.days.map((d, index) => index === 54 ? { ...d, coverage, usage_ms: null } : d);
      expect(rollingHistory(view, { ...rows, days })?.week.result).toBeNull();
    }
  });

  it('uses measured durations on the New York fall transition without rescaling them', () => {
    const local = { ...view, timezone_id: 'America/New_York' };
    const series = historySeries(local);
    series.days.find(d => d.day === '2026-11-01')!.usage_ms = 25 * 3600000;
    expect(rollingHistory(local, series)?.week.result?.prior).toBe(37 * 3600000);
  });

  it('excludes mismatched series, time zones, selection counts and start dates', () => {
    for (const patch of [{ series_id: 'another' }, { timezone_id: 'Asia/Dhaka' },
      { selected_count: 3 }, { started_on: '2026-01-01' }]) {
      expect(rollingHistory(view, { ...historySeries(), ...patch })).toBeUndefined();
    }
  });

  it.each([[110, 0], [100, 0], [91, 0], [90, 1], [81, 1], [80, 2], [0, 10]])(
    'shows full circles for %i minutes after 100 minutes', (minutes, filled) => {
      const series = historySeries();
      series.days.forEach((d, i) => { d.usage_ms = i === 42 ? 6000000 : i === 49 ? minutes * 60000 : 0; });
      const result = rollingHistory(view, series)!.week.result!;
      expect(result.filled).toBe(filled);
      expect(result.saved).toBe((100 - minutes) * 60000);
      expect(result.annualHours !== null).toBe(minutes < 100);
      series.days[42].usage_ms = 0;
      expect(rollingHistory(view, series)?.week.result).toMatchObject({ percent: null, filled: null });
    },
  );

  it('does not round a near miss up to a full circle', () => {
    const series = historySeries();
    series.days.forEach((d, i) => { d.usage_ms = i === 42 ? 6000000 : i === 49 ? 5400001 : 0; });
    const rolling = rollingHistory(view, series);
    expect(rolling?.week.result?.filled).toBe(0);
    expect(historyProjection(view, rolling).periods.week).toMatchObject({
      state: 'ready', data: { reduction: { display: '9.99' } },
    });
  });
});
