import type {
  SelectionEditorPort,
  SelectionOwnerLifecyclePort,
} from './selection-editor';
import type { WeeklySchedulePort } from '@/features/plans/weekly-schedule';
import type { QuestDevicePort } from './quest-device';
import type { InterventionProtectionReadPort } from './intervention-protection-reader';
export type ProductNativePort = Partial<
  Pick<
    WeeklySchedulePort,
    'scheduleRead' | 'schedulePreview' | 'scheduleApply' | 'interventionCancel'
  >
> &
  QuestDevicePort &
  SelectionEditorPort &
  SelectionOwnerLifecyclePort &
  InterventionProtectionReadPort & {
    onboardingBaselineRead?(owner: string): Promise<unknown>;
    pendingNudgeQuest?(owner: string): Promise<import('./ios-selection-device').PendingNudgeQuest | null>;
    startNudgeQuest?(owner: string, encounter: string): Promise<number>;
    ackNudgeQuest?(owner: string, encounter: string): Promise<void>;
    questPlanningContext?(owner: string): Promise<unknown>;
    googleCalendarNudgeSettings?(owner: string, enabled: boolean | null): Promise<
      'off' | 'connected' | 'permission' | 'sync_required' | 'unavailable'
    >;
    setAndroidShieldContext?(owner: string, name: string, activity: string): Promise<void>;
    setNudgeTone?(owner: string, tone: string): Promise<unknown>;
    cacheGeneratedNudges?(owner: string, token: string, activity: string, tone: string, messages: string[], fetchedAt: number): Promise<void>;
    androidCalendarSettings?(owner: string, token: string, enabled: boolean | null): Promise<unknown>;
    androidQuestPlanningContext?(owner: string, token: string): Promise<unknown>;
    androidGoogleSource?(owner: string, token: string, source: 'calendar' | 'tasks',
      action: 'status' | 'connect' | 'restore' | 'disconnect', account: string | null): Promise<unknown>;
    androidNudgeNotifications?(owner: string, token: string, enabled: boolean | null): Promise<unknown>;
    budgetCapabilities?(): Promise<unknown>;
    interventionEndOwner(owner: string, erase: boolean): Promise<unknown>;
    interventionClaimOwner(
      owner: string,
      token: string,
      stopPrevious: boolean,
    ): Promise<unknown>;
    selectionRead(owner: string): Promise<unknown>;
    historyStop?(owner: string, token: string): Promise<unknown>;
    historyRead?(owner: string): Promise<unknown>;
    historyStart?(owner: string, token: string): Promise<unknown>;
    openUsageAccess?(): Promise<unknown>;
    rewardsRead?(owner: string): Promise<unknown>;
    dinoHealthWarning?(owner: string, warningAt: number, low: boolean): Promise<unknown>;
    rewardsAck?(
      owner: string,
      token: string,
      installation: string,
      sequence: number,
    ): Promise<unknown>;
  };
/** Other platforms need their actual bridge; no success stub or synthetic default owner. */
export const productNativePort: ProductNativePort | null = null;
