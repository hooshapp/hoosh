import { useSettingsEditor, type SettingsDraftAdapter } from './use-settings-editor';
import {
  planDraftInput,
  planDraftPatch,
  samePlanInput,
  type PlanDraftInput,
  type PlanField,
} from '@/features/plans/plan-draft-model';
import { completeSchedule } from '@/features/plans/weekly-schedule';

export function usePlanDraftEditor(field: PlanField, defaultTimezone?: string) {
  const adapter: SettingsDraftAdapter<PlanDraftInput> = {
    draftFor: (settings) => planDraftInput(settings?.plan_draft ?? null),
    sameDraft: (a, b) => samePlanInput(field, a, b),
    patch: (draft, settings) => {
      const patch = planDraftPatch(field, draft, settings);
      if (defaultTimezone && patch.plan_draft && !patch.plan_draft.timezone_id) {
        patch.plan_draft.timezone_id = defaultTimezone;
      }
      return patch;
    },
    saveWhenMissing: (settings) => {
      const plan = settings?.plan_draft;
      if (!plan) return true;
      if (!defaultTimezone || plan.timezone_id) return false;
      try {
        completeSchedule({ ...plan, timezone_id: defaultTimezone });
        return true;
      } catch {
        return false;
      }
    },
  };
  return useSettingsEditor(adapter);
}
