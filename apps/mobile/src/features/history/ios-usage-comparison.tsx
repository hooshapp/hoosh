import { useAppRuntime } from '@/features/account/app-runtime-context';
import { useIsFocused } from 'expo-router/react-navigation';
import { requireNativeView, requireOptionalNativeModule } from 'expo';
import type { ComponentType } from 'react';
import { Platform, useWindowDimensions, type ViewProps } from 'react-native';
import { useIOSSelectionDevice } from '@/features/protection/native-owner-boundary';

type HistoryPage = "summary" | "progress" | "reclaimed";
type ReportProps = ViewProps & { ownerKey: string; createdMs: number; compact: boolean; days: number; page: HistoryPage };
const supportsUsageComparison = Platform.OS === 'ios' &&
  requireOptionalNativeModule<{ usageComparisonAvailable?: boolean }>('HooshScreenTime')?.usageComparisonAvailable === true;
let Report: ComponentType<ReportProps> | undefined;

// Tabs retain the screen and its data. Release only the remote Apple view
// when blurred so Home and History never compete for the report extension.
function FocusedReport(props: ReportProps) {
  const focused = useIsFocused();
  const NativeReport = Report;
  return focused && NativeReport ? <NativeReport {...props} /> : null;
}

/** The iOS report renders locally. No usage value crosses the native bridge. */
export function useIOSUsageComparison() {
  const runtime = useAppRuntime();
  const device = useIOSSelectionDevice();
  const { fontScale, width } = useWindowDimensions();
  if (!supportsUsageComparison || !device?.productPort) return undefined;
  try {
    Report ??= requireNativeView<ReportProps>('HooshScreenTime', 'UsageComparisonHost');
  } catch {
    return undefined;
  }
  return function renderUsageReport(compact: boolean, days = 7, page: HistoryPage = "summary") {
    return (
      <FocusedReport
        key={`${device.owner}:${device.generation}:${days}:${page}`}
        ownerKey={device.owner}
        createdMs={runtime?.accountStart?.(device.owner.split(':')[1] ?? '') ?? 0}
        compact={compact}
        days={days}
        page={page}
        style={{ width: '100%', height: compact ? 95 : Math.ceil((page === "reclaimed" ? 260 + width * 0.4 : page === "progress" ? 270 : 240) * Math.max(1, fontScale)) }}
      />
    );
  };
}
