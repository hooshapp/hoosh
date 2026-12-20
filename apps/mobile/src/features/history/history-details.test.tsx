import { useEffect } from 'react';
import { Text } from 'react-native';
import { render, screen, userEvent } from '@testing-library/react-native';
import { HistoryDetails } from './history-details';
import { HistoryExperience } from './history-experience';
import {
  usableHistoryDetail,
  unavailableHistoryPeriods,
  type HistoryDetail,
} from './history-details-model';
import { unavailableHistory, type HistoryMetric } from './history-model';
import { historyDetailExample } from '../../../dev/shared/ui-samples';

test.each([false, true])(
  'the isolated Ready detail fixture renders populated content (reclaimed=%s)',
  async (reclaimed) => {
    await render(
      <HistoryDetails
        reading={{ state: 'ready', data: historyDetailExample }}
        period="week"
        onPeriodChange={jest.fn()}
        onBack={jest.fn()}
        reclaimed={reclaimed}
      />,
    );
    if (reclaimed) {
      expect(screen.getByLabelText('8 of 10 circles filled')).toBeVisible();
      expect(screen.getByText('10')).toBeVisible();
    } else {
      expect(screen.getByText('80')).toBeVisible();
      expect(screen.getByText(historyDetailExample.narrative[0])).toBeVisible();
    }
    expect(screen.queryByText(/isn’t available yet/)).toBeNull();
  },
);
const metric: HistoryMetric = {
  value: 10,
  display: '10',
  period: 'Test period',
  source: 'RN09H_TEST_ONLY',
  coverage: 'Test coverage',
};
const data: HistoryDetail = {
  eligible: true,
  baseline: { ...metric, value: 100 },
  current: { ...metric, value: 20 },
  savedHours: { ...metric, value: 80, display: '80' },
  reduction: { ...metric, value: 80, display: '80' },
  narrative: ['Supplied test narrative'],
};
test('zero baseline, missing evidence, unsupported percent and ineligibility suppress comparison claims', () => {
  expect(
    usableHistoryDetail({ ...data, baseline: { ...metric, value: 0 } }),
  ).toBe(false);
  expect(
    usableHistoryDetail({ ...data, reduction: { ...metric, value: 101 } }),
  ).toBe(false);
  expect(
    usableHistoryDetail({ ...data, current: { ...metric, coverage: '' } }),
  ).toBe(false);
  expect(usableHistoryDetail({ ...data, eligible: false })).toBe(false);
});
test('real page/period navigation never substitutes weekly data into unavailable month', async () => {
  await render(
    <HistoryExperience
      summary={unavailableHistory}
      periods={{ ...unavailableHistoryPeriods, week: { state: 'ready', data } }}
    />,
  );
  await userEvent.press(
    screen.getByRole('button', { name: 'Next history page' }),
  );
  expect(screen.getByText('80')).toBeVisible();
  await userEvent.press(screen.getByRole('button', { name: 'Last 28 days' }));
  expect(screen.queryByText('80')).toBeNull();
  expect(screen.queryByText('Supplied test narrative')).toBeNull();
  await userEvent.press(
    screen.getByRole('button', { name: 'View time reclaimed' }),
  );
  expect(screen.queryByText(/years/)).toBeNull();
  await userEvent.press(screen.getByRole('button', { name: 'Back' }));
  await userEvent.press(screen.getByRole('button', { name: 'Last 7 days' }));
  expect(screen.getByText('80')).toBeVisible();
});
test('reduction diagram uses supplied percentage and original circles, with no lifespan forecast', async () => {
  await render(
    <HistoryDetails
      reading={{ state: 'ready', data }}
      period="week"
      onPeriodChange={jest.fn()}
      onBack={jest.fn()}
      reclaimed
    />,
  );
  expect(screen.getByLabelText('8 of 10 circles filled')).toBeVisible();
  expect(screen.getByText('8 of 10 — time freed')).toBeVisible();
  expect(screen.getByText('2 of 10 — remaining')).toBeVisible();
  expect(screen.queryByText(/1.8|average male|Look ahead/)).toBeNull();
});
test('zero reduction remains a valid observed result, distinct from unavailability', async () => {
  await render(
    <HistoryDetails
      reading={{
        state: 'ready',
        data: {
          ...data,
          current: { ...metric, value: 100 },
          savedHours: { ...metric, value: 0, display: '0' },
          reduction: { ...metric, value: 0, display: '0' },
        },
      }}
      period="week"
      onPeriodChange={jest.fn()}
      onBack={jest.fn()}
      reclaimed
    />,
  );
  expect(screen.getByText('0 of 10 — time freed')).toBeVisible();
});
test('error retry is explicit and unavailability does not show stale figures', async () => {
  const retry = jest.fn();
  const view = await render(
    <HistoryDetails
      reading={{ state: 'error' }}
      period="week"
      onPeriodChange={jest.fn()}
      onBack={jest.fn()}
      onRetry={retry}
    />,
  );
  await userEvent.press(screen.getByRole('button', { name: 'Try again' }));
  expect(retry).toHaveBeenCalledTimes(1);
  await view.rerender(
    <HistoryDetails
      reading={{ state: 'unavailable' }}
      period="week"
      onPeriodChange={jest.fn()}
      onBack={jest.fn()}
    />,
  );
  expect(screen.queryByText('80')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
});

test('releases inactive iOS reports when opening another page or period', async () => {
  const dispose = jest.fn();
  function Report({ name }: { name: string }) {
    useEffect(() => () => { dispose(name); }, [name]);
    return <Text>{name}</Text>;
  }
  await render(
    <HistoryExperience
      summary={unavailableHistory}
      periods={unavailableHistoryPeriods}
      renderUsageComparison={(period, page) => <Report name={`${period} ${page} report`} />}
    />,
  );
  await userEvent.press(screen.getByRole('button', { name: 'Next history page' }));
  await userEvent.press(screen.getByRole('button', { name: 'Last 28 days' }));
  expect(screen.getByText('month progress report')).toBeVisible();
  await userEvent.press(screen.getByRole('button', { name: 'View time reclaimed' }));
  expect(screen.getByText('Last 28 days')).toBeVisible();
  expect(screen.getByText('month reclaimed report')).toBeVisible();
  await userEvent.press(screen.getByRole('button', { name: 'Back' }));
  await userEvent.press(screen.getByRole('button', { name: 'View time reclaimed' }));
  expect(screen.getByText('month reclaimed report')).toBeVisible();
  await userEvent.press(screen.getByRole('button', { name: 'Back' }));
  expect(screen.getByText('month progress report')).toBeVisible();
  await userEvent.press(screen.getByRole('button', { name: 'Last 7 days' }));
  await userEvent.press(screen.getByRole('button', { name: 'Back' }));
  expect(screen.getByText('week summary report')).toBeVisible();
  expect(dispose).toHaveBeenCalledWith('week summary report');
  expect(dispose).toHaveBeenCalledWith('month reclaimed report');
  expect(screen.queryByText('month progress report', { includeHiddenElements: true })).toBeNull();
});
