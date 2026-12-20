import { router } from 'expo-router';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { DetailsPanel } from '@/components/ui/details-panel';
import { Button } from '@/components/ui/button';
import { InlineStatus } from '@/components/ui/inline-status';
import { colors, fonts } from '@/design/tokens';
import { useHistory } from './use-history';
/** Collection configuration belongs in Settings, outside the History report pages. */
export function HistoryCollectionSettings() {
  const history = useHistory();
  return <HistoryCollectionControls history={history} />;
}
export function HistoryCollectionControls({ history }: { history: ReturnType<typeof useHistory> }) {
  const snapshot = history.snapshot;
  const native = snapshot?.native;
  const comparison = snapshot?.comparison;
  const status = !history.online
    ? 'Connect to verify account History.'
    : !snapshot
      ? 'History is temporarily unavailable.'
      : native === 'unsupported'
        ? Platform.OS === 'ios'
          ? 'iPhone usage measurement is unavailable. Android account summaries are not this iPhone’s Screen Time. Synced account turn-off receipts remain available.'
          : 'Usage measurement is unavailable on this build. Synced turn-off receipts remain available.'
        : native === 'error'
          ? 'Device History could not be verified. Check latest History before changing collection.'
          : native === 'needs_permission'
            ? 'Allow Android usage access to measure your saved apps. Existing summaries remain stored.'
            : native === 'selection_changed'
              ? 'Your saved apps changed. Restart History to compare the same selection.'
              : native === 'timezone_changed'
                ? 'Your time zone changed. Restart History before comparing these periods.'
                : native === 'locked'
                  ? 'Unlock this device to read Android usage.'
                  : !comparison
                    ? 'Start History for this device and its saved apps. Existing account history is not automatically replaced.'
                    : `Weekly comparison · ${comparison.week.reported}/14 complete days. Monthly comparison · ${comparison.month.reported}/56 complete days.`;
  return (
        <View style={styles.controls}>
          <InlineStatus
            state={history.loading ? 'loading' : 'unavailable'}
            message={history.loading ? 'Loading account History…' : status}
          />
          <DetailsPanel title="History settings" description="Sources, selected apps and collection">
          {snapshot ? (
            <Text style={styles.text}>
              Source: Android selected-app usage estimate. Last checked{' '}
              {new Date(snapshot.view.observed_at).toLocaleString()}. Each period compares the last 7 or 28 complete days with the preceding
              7 or 28 days for the same saved apps. Today is excluded. Missing days stay unavailable.
            </Text>
          ) : null}
          {snapshot?.notice ? (
            <InlineStatus state="unavailable" message={snapshot.notice} />
          ) : null}
          {history.message ? (
            <Text style={styles.text}>{history.message}</Text>
          ) : null}
          <Button
            label="Check latest History"
            busy={history.refreshing}
            onPress={history.refresh}
          />
          <Button
            label="Review selected apps"
            variant="secondary"
            onPress={() => router.push('/settings/apps')}
          />
          {history.canReview ? (
            <Button
              label="Review History usage access"
              variant="secondary"
              onPress={() => {
                void history.reviewUsage();
              }}
            />
          ) : null}
          {history.canStop ? (
            <Button
              label="Stop History collection"
              variant="secondary"
              busy={history.busy}
              onPress={history.stop}
            />
          ) : null}
          {history.canStart ? (
            <Button
              label={
                snapshot?.view.series_id
                  ? 'Restart History'
                  : 'Start History'
              }
              busy={history.busy}
              onPress={history.start}
            />
          ) : null}
          </DetailsPanel>
        </View>
  );
}
const styles = StyleSheet.create({
  controls: { gap: 12, marginTop: 20 },
  text: {
    fontFamily: fonts.regular,
    color: colors.muted,
    fontSize: 13,
    lineHeight: 19,
  },
});
