import { useState, type ReactNode } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { Button } from '@/components/ui/button';
import { DesignArtwork } from '@/components/ui/design-artwork';
import { InlineStatus } from '@/components/ui/inline-status';
import { Screen } from '@/components/ui/screen';
import { colors, fonts } from '@/design/tokens';
import { historyAssets } from '@/design/history-assets';
import {
  isUsableMetric,
  isUsableComparison,
  type HistoryMetric,
  type HistoryReading,
  type HistoryModel,
} from './history-model';

export type HistoryScreenProps = {
  model: HistoryModel;
  onRetry?: () => void;
  controls?: ReactNode;
  usageComparison?: ReactNode;
  /** Only supply when the host has a real next page. No invented detail route. */
  onNext?: () => void;
};
export function HistoryScreen({
  model,
  onRetry,
  onNext,
  controls,
  usageComparison,
}: HistoryScreenProps) {
  const [width, setWidth] = useState<number>();
  const { fontScale } = useWindowDimensions();
  const compact = (width !== undefined && width < 320) || fontScale > 1.3;
  const comparison =
    model.screenTime.state === 'ready' &&
    isUsableComparison(model.screenTime.data)
      ? model.screenTime.data
      : null;
  const comparisonArrow = (
    <View style={[styles.arrow, compact && styles.compactArrow]}>
      <DesignArtwork asset={historyAssets.comparison} testID="history-comparison" />
    </View>
  );
  return (
    <Screen
      title="Your stats"
      header={null}
      contentStyle={styles.screen}
      testID="history-scroll"
    >
      <View style={styles.page}
        onLayout={({ nativeEvent }) =>
          setWidth(Math.ceil(nativeEvent.layout.width))
        }
      >
        <Text style={styles.eyebrow}>
          {model.periodDays === 28 ? 'Last 28 days' : 'Last 7 days'}
        </Text>
        <Text accessibilityRole="header" style={styles.title}>
          Your stats
        </Text>
        <View style={styles.first}>
          <Metric
            reading={model.turnOffs}
            label="turn-offs"
            caption="from nudges"
            periodDays={model.periodDays}
            compact={compact}
            onRetry={onRetry}
          />
        </View>
        <View style={styles.divider} />
        <Text accessibilityRole="header" style={styles.eyebrow}>
          {model.periodDays === 28
            ? '28-day screen time'
            : 'Weekly screen time'}
        </Text>
        {usageComparison ?? <>
        <View style={styles.comparison}>
          {comparison ? (
            <>
              <View style={[styles.comparisonRow, compact && styles.stacked]}>
                <ComparisonValue label="Before" metric={comparison.before} />
                {comparisonArrow}
                <ComparisonValue label="Now" metric={comparison.now} green />
              </View>
              <Evidence label="Before" metric={comparison.before} />
              <Evidence label="Now" metric={comparison.now} />
            </>
          ) : (
            <>
              <View accessibilityLabel="Screen time comparison: no measured data yet" style={[styles.comparisonRow, compact && styles.stacked]}>
                <View style={styles.comparisonValue}><Text style={styles.eyebrow}>Before</Text><Text style={styles.time}>—</Text><Text style={styles.small}>Previous {model.periodDays ?? 7} days</Text></View>
                {comparisonArrow}
                <View style={styles.comparisonValue}><Text style={styles.eyebrow}>Now</Text><Text style={[styles.time, styles.green]}>—</Text><Text style={styles.small}>No measured data yet</Text></View>
              </View>
              {model.screenTime.state === 'error' || model.screenTime.state === 'loading' ? <ReadingStatus state={model.screenTime.state} label="Screen time comparison" onRetry={onRetry} /> : null}
            </>
          )}
        </View>
        <View style={styles.divider} />
        <Metric
          reading={model.savedHours}
          label="hours"
          caption={
            model.savedHours.state === 'ready' &&
            model.savedHours.data.value < 0
              ? 'increased usage'
              : 'saved (estimated)'
          }
          periodDays={model.periodDays}
          compact={compact}
          onRetry={onRetry}
        />
        </>}
        {controls}
        {onNext ? (
          <View style={styles.footer}>
            <DesignArtwork
              asset={historyAssets.pagination}
              testID="history-pagination"
            />
            <Button
              label=""
              accessibilityLabel="Next history page"
              onPress={onNext}
              leadingVisual={
                <DesignArtwork
                  asset={historyAssets.next}
                  testID="history-next"
                />
              }
              style={styles.next}
            />
          </View>
        ) : null}
      </View>
    </Screen>
  );
}
function Metric({
  reading,
  label,
  caption,
  periodDays,
  compact,
  onRetry,
}: {
  reading: HistoryReading<HistoryMetric>;
  label: string;
  caption: string;
  periodDays: HistoryModel['periodDays'];
  compact: boolean;
  onRetry?: () => void;
}) {
  if (reading.state !== 'ready' || !isUsableMetric(reading.data, label === 'hours'))
    return (
      <View accessibilityLabel={`${label === 'hours' ? 'Saved time' : 'Turn-offs'}: no measured data yet`}>
        <View style={[styles.metric, compact && styles.stacked]}>
          <Text style={styles.number}>—</Text>
          <View style={styles.metricCaption}><Text style={styles.unit}>{label}</Text><Text style={styles.caption}>No measured data yet</Text></View>
        </View>
        {reading.state === 'error' || reading.state === 'loading' ? <ReadingStatus state={reading.state} label={label === 'hours' ? 'Saved time' : 'Turn-offs'} onRetry={onRetry} /> : null}
      </View>
    );
  const period = periodDays && /^\d{4}-\d{2}-\d{2} to \d{4}-\d{2}-\d{2}$/.test(reading.data.period)
    ? `over ${periodDays} days`
    : reading.data.period;
  return (
    <View>
      <View style={[styles.metric, compact && styles.stacked]}>
        <Text style={styles.number}>{reading.data.display}</Text>
        <View style={[styles.metricCaption, compact && styles.compactCaption]}>
          <Text style={styles.unit}>{label}</Text>
          <Text style={styles.caption}>
            {caption} {period}
          </Text>
        </View>
      </View>
      <Evidence label={label} metric={reading.data} />
    </View>
  );
}
function ComparisonValue({
  label,
  metric,
  green = false,
}: {
  label: string;
  metric: HistoryMetric;
  green?: boolean;
}) {
  return (
    <View style={styles.comparisonValue}>
      <Text style={styles.eyebrow}>{label}</Text>
      <Text style={[styles.time, green && styles.green]}>{metric.display}</Text>
      <Text style={styles.small}>{metric.period}</Text>
    </View>
  );
}
function Evidence({ label, metric }: { label: string; metric: HistoryMetric }) {
  return (
    <Text
      style={styles.evidence}
      accessibilityLabel={`${label}: ${metric.source}. Coverage: ${metric.coverage}. Period: ${metric.period}.`}
    >
      {metric.source} · {metric.coverage}
    </Text>
  );
}
function ReadingStatus({
  state,
  label,
  onRetry,
}: {
  state: 'loading' | 'error' | 'unavailable';
  label: string;
  onRetry?: () => void;
}) {
  if (state === 'loading')
    return (
      <InlineStatus
        state="loading"
        message={`Loading ${label.toLowerCase()}…`}
      />
    );
  return (
    <InlineStatus
      state={state}
      message={
        state === 'error'
          ? `${label} couldn’t be loaded.`
          : `${label} isn’t available yet.`
      }
      onRetry={state === 'error' ? onRetry : undefined}
    />
  );
}
const styles = StyleSheet.create({
  screen: { flexGrow: 1, paddingHorizontal: 28, paddingTop: 32, gap: 0 },
  page: { flexGrow: 1, paddingBottom: 24 },
  eyebrow: {
    fontFamily: fonts.bold,
    fontSize: 12,
    lineHeight: 16,
    textTransform: 'uppercase',
    color: '#6B6257',
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 40,
    lineHeight: 52,
    color: colors.warmForeground,
    marginTop: 6,
  },
  first: { marginTop: 28 },
  metric: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 14,
    flexWrap: 'wrap',
  },
  number: {
    fontFamily: fonts.bold,
    fontSize: 96,
    lineHeight: 120,
    color: colors.success,
    flexShrink: 1,
  },
  metricCaption: { flex: 1, minWidth: 100, paddingBottom: 25.256, gap: 2 },
  compactCaption: { paddingBottom: 0 },
  unit: {
    fontFamily: fonts.bold,
    fontSize: 16,
    lineHeight: 21,
    color: colors.darkNav,
  },
  caption: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 17,
    color: '#6B6257',
  },
  divider: {
    height: 1,
    backgroundColor: colors.warmForeground,
    opacity: 0.12,
    marginTop: 24,
    marginBottom: 22,
  },
  comparison: { marginTop: 12, gap: 4 },
  comparisonRow: { flexDirection: 'row', alignItems: 'center' },
  comparisonValue: { flex: 1, minWidth: 0, gap: 3 },
  arrow: {
    width: 41,
    minHeight: 56,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactArrow: { width: 22, minHeight: 22, transform: [{ rotate: '90deg' }] },
  stacked: { flexDirection: 'column', alignItems: 'flex-start', gap: 8 },
  time: {
    fontFamily: fonts.bold,
    fontSize: 34,
    lineHeight: 44,
    color: '#6B6257',
    flexShrink: 1,
  },
  green: { color: colors.readableSuccess },
  small: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: '#6B6257',
  },
  evidence: {
    fontFamily: fonts.regular,
    position: 'absolute', width: 1, height: 1, overflow: 'hidden',
  },
  footer: {
    marginTop: 'auto',
    paddingTop: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  next: {
    width: 48,
    minHeight: 48,
    borderRadius: 24,
    paddingHorizontal: 0,
    paddingVertical: 0,
    gap: 0,
    backgroundColor: colors.darkNav,
  },
});
