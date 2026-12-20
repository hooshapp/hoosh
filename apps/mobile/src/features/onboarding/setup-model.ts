import type { ActivityPreferences, PlanDraft, SettingsPatch, SettingsView } from '@disconnect/contracts';
import { planDraftInput, planDraftSection, type PlanDraftInput } from '../plans/plan-draft-model';
import { reflectionFields } from '../settings/settings-api';
import { minutesTime } from '../editors/draft-utils';
import { activityDraft, activityPayload } from '../preferences/activity-model';
import type { ActivityDraft } from '../preferences/preference-editors';
import type { OnboardingProgress } from './progress-repository';

type EditablePlan = Exclude<PlanDraftInput, null>;
const edgeWhitespace = /^[\u0009-\u000d\u001c-\u0020\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+|[\u0009-\u000d\u001c-\u0020\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+$/gu;
type Result<T> = { value: T; error?: never } | { value?: never; error: string };

export function setupActivities(selected: readonly string[], custom: readonly string[]): Result<ActivityPreferences> {
  if (custom.length > 1) return { error: 'Choose one custom activity to keep.' };
  const raw = custom[0];
  if (raw !== undefined) {
    const stripped = raw.replace(edgeWhitespace, '');
    if (!stripped || /[\u0000\uD800-\uDFFF]/u.test(raw)) return { error: 'Enter a valid custom activity or clear it.' };
    if (Array.from(stripped).length > 200) return { error: 'Custom activities can have up to 200 characters.' };
  }
  try {
    return { value: activityPayload({ selected, customSelected: raw !== undefined, custom: raw ?? '' }) };
  } catch {
    return { error: 'Review the activities you selected.' };
  }
}

function recognizedZone(zone: string): boolean {
  if (!/^[A-Za-z][A-Za-z0-9_+/-]{0,127}$/.test(zone) || /^(localtime$|posixrules$|(?:posix|right)\/)/.test(zone)) return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

export function setupPlan(input: PlanDraftInput): Result<PlanDraft | null> {
  if (input === null) return { value: null };
  if (input.timezone !== '' && !recognizedZone(input.timezone)) {
    return { error: 'Use a recognized timezone such as America/New_York.' };
  }
  try {
    const days = planDraftSection('days', input, null);
    const hours = planDraftSection('hours', input, days);
    return { value: planDraftSection('sessions', input, hours) };
  } catch {
    return { error: 'Check your days, start and end times, and session values.' };
  }
}

export function setupTime(minutes: number): Result<string> {
  return Number.isInteger(minutes) && minutes >= 0 && minutes <= 1439
    ? { value: minutesTime(minutes) }
    : { error: 'Choose a time from 00:00 to 23:59.' };
}

export function starterPlan(timezone: string): EditablePlan {
  return {
    weekdays: [0, 1, 2, 3, 4],
    hours: { start: minutesTime(540), end: minutesTime(1320), nextDay: false },
    timezone,
    sessions: { count: 2, minutes: 15 },
  };
}

export function reviewSavedSettings(settings: SettingsView): { activities: ActivityDraft; plan: PlanDraftInput } {
  return {
    activities: activityDraft(settings.activities),
    plan: settings.plan_draft === null ? null : planDraftInput(settings.plan_draft),
  };
}


export function setupNeedsResume(settings: SettingsView | null): boolean {
  if (settings?.onboarding_stage) return settings.onboarding_stage !== 'complete';
  return !hasSavedSetup(settings);
}

export function recoverLocalSetup(previous: OnboardingProgress, revision = 0): OnboardingProgress {
  return {
    version: 1,
    step: previous.questionsCompleted || previous.planDraft ? 'plan' : previous.activities ? 'preferences' : 'questions',
    questions: previous.questions,
    questionsCompleted: previous.questionsCompleted,
    selectionRevision: previous.selectionRevision,
    activities: previous.activities,
    planDraft: previous.planDraft,
    settingsBaseRevision: revision,
  };
}

const hobbyLabels: Record<ActivityPreferences['selected_activity_ids'][number], string> = {
  gym: 'Gym', reading: 'Reading', arts_and_crafts: 'Arts & crafts',
  walking: 'Walking', music: 'Music', cooking: 'Cooking',
};

export function questionnaireFromAccount(settings: SettingsView | null): OnboardingProgress {
  const personalization = settings?.personalization;
  const gender = personalization?.gender ?? undefined, age = personalization?.age ?? undefined;
  const hobbies = settings?.activities.selected_activity_ids.map(id => hobbyLabels[id]) ?? [];
  if (settings?.activities.custom_text) hobbies.push(settings.activities.custom_text);
  return {
    version: 1, step: 'questions', settingsBaseRevision: settings?.revision ?? 0,
    questions: { gender, age, index: gender ? age !== undefined ? 2 : 1 : 0, apps: [], hobbies, reflection: settings?.scroll_reflection ?? undefined },
  };
}

export function questionnaireSettings(progress: OnboardingProgress, saved: SettingsView | null): ReviewedSettings {
  const answers = progress.questions;
  if (!answers || (progress.step !== 'questions' && progress.step !== 'plan')) return {};
  const previous = saved?.personalization;
  return {
    onboarding_stage: saved?.onboarding_stage === 'complete' ? undefined
      : progress.questionsCompleted || saved?.onboarding_stage === 'ready_for_plan' ? 'ready_for_plan' : 'questions',
    personalization: {
      age: answers.age ?? previous?.age ?? null,
      gender: answers.gender ?? previous?.gender ?? null,
      nudge_tone: previous?.nudge_tone ?? 'Supportive',
    },
    activities: progress.questionsCompleted ? progress.activities : undefined,
  };
}

/** A row created only to save a nudge tone does not establish onboarding. */
export function hasSavedSetup(settings: SettingsView | null): boolean {
  return Boolean(settings && (
    settings.plan_draft || settings.activities.selected_activity_ids.length ||
    settings.activities.custom_text || settings.personalization?.age != null ||
    settings.personalization?.gender != null
  ));
}

type ReviewedSettings = Pick<SettingsPatch, 'activities' | 'plan_draft' | 'personalization' | 'onboarding_stage' | 'scroll_reflection'>;
type SettingsComparison = { expected_revision: number } & ReviewedSettings;

export function reviewedSetupSettings(progress: OnboardingProgress, saved: SettingsView | null): ReviewedSettings {
  const reviewed: ReviewedSettings = { activities: progress.activities, plan_draft: progress.planDraft };
  if (progress.questionsCompleted || saved?.onboarding_stage === 'ready_for_plan') reviewed.onboarding_stage = 'complete';
  const answers = progress.questions;
  if (progress.questionsCompleted && answers?.gender && answers.age !== undefined) {
    reviewed.personalization = {
      age: answers.age,
      gender: answers.gender,
      nudge_tone: saved?.personalization?.nudge_tone ?? 'Supportive',
    };
  }
  return reviewed;
}

/** Compare reviewed request fields against canonical readback without changing what we send. */
export function changedSettings(
  reviewed: ReviewedSettings,
  saved: SettingsView | null,
): SettingsComparison {
  const patch: SettingsComparison = { expected_revision: saved?.revision ?? 0 };
  if (reviewed.activities !== undefined) {
    const ids = reviewed.activities?.selected_activity_ids ?? [];
    const previousIds = saved?.activities.selected_activity_ids ?? [];
    const custom = reviewed.activities?.custom_text?.replace(edgeWhitespace, '') ?? null;
    if (ids.length !== previousIds.length || ids.some((id, index) => id !== previousIds[index]) ||
      custom !== (saved?.activities.custom_text ?? null)) {
      patch.activities = reviewed.activities;
    }
  }
  if (reviewed.plan_draft !== undefined &&
    JSON.stringify(reviewed.plan_draft) !== JSON.stringify(saved?.plan_draft ?? null)) {
    patch.plan_draft = reviewed.plan_draft;
  }
  if (reviewed.personalization !== undefined) {
    const next = reviewed.personalization;
    const previous = saved?.personalization ?? null;
    if (next?.age !== previous?.age || next?.gender !== previous?.gender || next?.nudge_tone !== previous?.nudge_tone) {
      patch.personalization = next;
    }
  }
  if (reviewed.scroll_reflection !== undefined &&
    reflectionFields.some(field => reviewed.scroll_reflection?.[field] !== saved?.scroll_reflection?.[field])) {
    patch.scroll_reflection = reviewed.scroll_reflection;
  }
  if (reviewed.onboarding_stage !== undefined && reviewed.onboarding_stage !== (saved?.onboarding_stage ?? null)) {
    patch.onboarding_stage = reviewed.onboarding_stage;
  }
  return patch;
}

export function hasSettingsChanges(patch: SettingsComparison): patch is SettingsPatch {
  return patch.activities !== undefined || patch.plan_draft !== undefined || patch.personalization !== undefined || patch.onboarding_stage !== undefined || patch.scroll_reflection !== undefined;
}
