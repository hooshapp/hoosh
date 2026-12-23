import { DetailsPanel } from '@/components/ui/details-panel';
import { ConfirmationDialog } from '@/features/editors/confirmation-dialog';
import { useDialogFocusReturn } from '@/components/ui/use-dialog-focus-return';
import { useRef, useState, type ComponentRef, type PropsWithChildren, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { DesignArtwork } from '@/components/ui/design-artwork';
import { questeditorAssets as assets } from '@/design/questeditor-assets';
import { colors, fonts } from '@/design/tokens';
import {
  Choice,
  EditorActions,
  EditorPage,
  TimeControl,
  editorStyles,
  weekdays,
  toggleItem,
  parseTime,
  type EditorState,
} from '@/features/editors/editor-controls';
import { minutesTime } from '@/features/editors/draft-utils';
import { durationLabel, questDraftIssue, questDuration, type QuestDraft } from './quest-draft';

export type QuestEditorProps = {
  mode: 'create' | 'personalize' | 'edit';
  draft: QuestDraft;
  dirty: boolean;
  navigationDirty?: boolean;
  externalIssue?: string | null;
  onChange: (draft: QuestDraft) => void;
  onBack: () => void;
  onDiscard: () => void;
  onSave?: (draft: QuestDraft) => void;
  onCancelQuest?: () => void;
  onDeleteQuest?: () => void;
  scheduleContent?: ReactNode;
  feedback?: ReactNode;
  secondaryContent?: ReactNode;
  state?: EditorState;
  interestLabel?: string;
  restrictionNotice?: string;
};
export function QuestEditor({
  mode,
  draft,
  dirty,
  navigationDirty,
  externalIssue,
  onChange,
  onBack,
  onDiscard,
  onSave,
  onCancelQuest,
  onDeleteQuest,
  scheduleContent,
  feedback,
  secondaryContent,
  state = 'ready',
  interestLabel,
  restrictionNotice,
}: QuestEditorProps) {
  const [durationText, setDurationText] = useState('');
  const [activeControl, setActiveControl] = useState<'start' | 'end' | 'duration' | 'repeat'>();
  const [cancel, setCancel] = useState(false);
  const toggleControl = (control: typeof activeControl) =>
    setActiveControl((active) => (active === control ? undefined : control));
  const cancelTrigger = useRef<ComponentRef<typeof Button>>(null);
  const restoreCancelFocus = useDialogFocusReturn(cancelTrigger);
  const busy = state === 'saving',
    issue = questDraftIssue(draft) ?? externalIssue;
  const durationValid = /^[0-9]+$/.test(durationText) && Number(durationText) > 0 && Number(durationText) < 1440;
  const change = (patch: Partial<QuestDraft>) => {
    if (!busy) onChange({ ...draft, ...patch });
  };
  const changeTime = (key: 'start' | 'end', value: string) => {
    const next = { ...draft, [key]: value };
    const start = parseTime(next.start);
    const end = parseTime(next.end);
    change({ [key]: value, nextDay: start !== null && end !== null && end > start ? false : draft.nextDay });
  };
  return (
    <EditorPage
      title={mode === 'create' ? 'Custom quest' : 'Personalize quest'}
      subtitle={
        mode === 'personalize' ? 'Your suggestion, your way. Change any detail.' : undefined
      }
      dirty={navigationDirty ?? dirty}
      busy={busy}
      onBack={onBack}
      footer={
        <EditorActions
          state={state}
          dirty={dirty}
          valid={!issue && (activeControl !== 'duration' || durationValid)}
          onSave={onSave ? () => onSave(draft) : undefined}
          saveLabel="Save quest"
        />
      }
    >
      <Card
        header={
          <View style={styles.cardHeading}>
            {interestLabel ? (
              <View style={styles.badge}>
                {interestLabel === 'READING' ? (
                  <Text accessible={false} style={styles.badgeText}>📖</Text>
                ) : <DesignArtwork asset={assets.interest} />}
                <Text style={styles.badgeText}>{interestLabel}</Text>
              </View>
            ) : null}
            <Text style={styles.header}>Make it your own</Text>
          </View>
        }
      >
        <DecoratedField
          label="Quest name"
          placeholder="e.g. Read a chapter"
          value={draft.title}
          editable={!busy}
          onChangeText={(title) => change({ title })}
        />
        <DecoratedField
          label="What will you do?"
          placeholder={draft.title.trim() || 'Optional'}
          value={draft.activity}
          editable={!busy}
          onChangeText={(activity) => change({ activity })}
        />
        {mode === 'personalize' ? (
          <Text style={styles.hint}>Try anything — even “10 pushups” counts.</Text>
        ) : null}
      </Card>
      <Card
        header={
          <View style={styles.cardHeading}>
            <DesignArtwork asset={assets.calendar} />
            <Text style={styles.header}>Make time for it</Text>
            {mode === 'personalize' ? (
              <Text style={[styles.hint, styles.scheduleHint]}>Suggested for you</Text>
            ) : null}
          </View>
        }
      >
        {scheduleContent}
        <View style={[editorStyles.row, styles.timeRow]}>
          <TimeControl
            label="Start time"
            value={draft.start}
            expanded={activeControl === 'start'}
            onToggle={() => toggleControl('start')}
            disabled={busy}
            onChange={(start) => changeTime('start', start)}
          />
          <TimeControl
            label="End time"
            value={draft.end}
            expanded={activeControl === 'end'}
            onToggle={() => toggleControl('end')}
            disabled={busy}
            onChange={(end) => changeTime('end', end)}
          />
        </View>
        {draft.nextDay ||
        (parseTime(draft.start) !== null &&
          parseTime(draft.end) !== null &&
          parseTime(draft.end)! <= parseTime(draft.start)!) ? (
          <Choice
            label="Ends the next day"
            checked={draft.nextDay}
            disabled={busy}
            onPress={() => change({ nextDay: !draft.nextDay })}
          />
        ) : null}
        <View style={editorStyles.row}>
          <DesignArtwork asset={assets.timer} />
          <Text style={styles.rowLabel}>Duration</Text>
          <Button
            label={durationLabel(questDuration(draft))}
            accessibilityLabel="Change duration"
            expanded={activeControl === 'duration'}
            variant="secondary"
            disabled={busy}
            onPress={() => {
              setDurationText(String(questDuration(draft) ?? ''));
              toggleControl('duration');
            }}
            trailingVisual={<DesignArtwork asset={assets.duration} />}
            style={styles.selector}
            labelStyle={styles.selectorText}
          />
        </View>
        {activeControl === 'duration' ? (
          <Field
            label="Duration in minutes"
            keyboardType="number-pad"
            value={durationText}
            editable={!busy}
            onChangeText={(raw) => {
              setDurationText(raw);
              const start = parseTime(draft.start),
                minutes = Number(raw);
              if (start !== null && /^\d+$/.test(raw) && minutes > 0 && minutes < 1440) {
                const end = start + minutes;
                change({
                  end: minutesTime(end % 1440),
                  nextDay: end >= 1440,
                });
              }
            }}
            returnKeyType="done"
            onSubmitEditing={() => {
              if (durationValid && questDuration(draft) !== null) setActiveControl(undefined);
            }}
          />
        ) : null}
        <View style={editorStyles.row}>
          <Text style={styles.rowLabel}>Repeat</Text>
          <Button
            label={{ none: 'Does not repeat', daily: 'Daily', weekly: 'Weekly' }[draft.repeat]}
            variant="secondary"
            disabled={busy}
            expanded={activeControl === 'repeat'}
            onPress={() => toggleControl('repeat')}
            trailingVisual={<DesignArtwork asset={assets.repeat} />}
            style={styles.repeat}
            labelStyle={styles.repeatText}
          />
        </View>
        {activeControl === 'repeat' ? (
          <View style={editorStyles.panel}>
            {(['none', 'daily', 'weekly'] as const).map((value) => (
              <Choice
                key={value}
                radio
                label={{ none: 'Does not repeat', daily: 'Daily', weekly: 'Weekly' }[value]}
                checked={draft.repeat === value}
                disabled={busy}
                onPress={() => {
                  change({ repeat: value });
                  setActiveControl(undefined);
                }}
              />
            ))}
          </View>
        ) : null}
        {draft.repeat === 'weekly' ? (
          <>
            <View style={styles.days}>
              {weekdays.map((day, index) => (
                <Choice
                  key={day}
                  compact
                  style={styles.day}
                  labelStyle={styles.dayText}
                  label={day.slice(0, 3)}
                  checked={draft.days.includes(index)}
                  disabled={busy}
                  onPress={() => change({ days: toggleItem(draft.days, index) })}
                />
              ))}
            </View>
            <Text style={styles.hint}>
              Every{' '}
              {weekdays
                .filter((_, i) => draft.days.includes(i))
                .map((day) => day.slice(0, 3))
                .join(', ') || 'chosen day'}{' '}
              · {draft.days.length} times a week
            </Text>
          </>
        ) : null}
      </Card>
      {restrictionNotice ? (
        <View style={editorStyles.row}>
          <DesignArtwork asset={assets.lock} />
          <Text style={[styles.hint, { flex: 1 }]}>{restrictionNotice}</Text>
        </View>
      ) : null}
      {dirty && issue && draft.title.trim() ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {issue}
        </Text>
      ) : null}
      {feedback}
      {secondaryContent || (mode === 'edit' && (dirty || onCancelQuest || onDeleteQuest)) ? (
        <DetailsPanel title="Quest options">
          {secondaryContent}
          {dirty ? (
            <Button
              label="Discard changes"
              variant="secondary"
              disabled={busy}
              onPress={() => {
                setActiveControl(undefined);
                onDiscard();
              }}
            />
          ) : null}
          {mode === 'edit' && (onCancelQuest || onDeleteQuest) ? (
            <Button
              ref={cancelTrigger}
              label={onDeleteQuest ? 'Delete saved quest' : 'Cancel quest'}
              variant="secondary"
              disabled={busy}
              onPress={() => setCancel(true)}
            />
          ) : null}
        </DetailsPanel>
      ) : null}
      {cancel ? (
        <ConfirmationDialog
          title={
            onDeleteQuest
              ? 'Delete this saved quest and discard any unsaved edits?'
              : 'Cancel this quest?'
          }
          keepLabel="Keep quest"
          discardLabel={onDeleteQuest ? 'Delete quest' : 'Confirm cancellation'}
          discardDisabled={busy}
          onKeep={() => {
            restoreCancelFocus();
            setCancel(false);
          }}
          onDiscard={() => {
            setCancel(false);
            (onDeleteQuest ?? onCancelQuest)?.();
          }}
        />
      ) : null}
    </EditorPage>
  );
}
function DecoratedField(props: React.ComponentProps<typeof Field>) {
  return (
    <View>
      <Field {...props} appearance="quest" trailingVisual={<DesignArtwork asset={assets.pencil} />} />
    </View>
  );
}
function Card({ header, children }: PropsWithChildren<{ header: ReactNode }>) {
  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>{header}</View>
      <View style={styles.cardBody}>{children}</View>
    </View>
  );
}
const styles = StyleSheet.create({
  card: {
    borderWidth: 1.5,
    borderColor: colors.warmOutline,
    borderRadius: 24,
    backgroundColor: colors.warmCard,
    overflow: 'hidden',
  },
  cardHeader: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    minHeight: 42,
    backgroundColor: colors.warmHeader,
  },
  cardHeading: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  header: { fontFamily: fonts.bold, fontSize: 13, lineHeight: 18, color: colors.warmForeground },
  cardBody: { padding: 15, gap: 10 },
  timeRow: { alignItems: 'flex-start' },
  scheduleHint: { marginLeft: 'auto' },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 12,
    backgroundColor: colors.darkNav,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  badgeText: { fontFamily: fonts.bold, fontSize: 10, color: colors.warmHeader },
  hint: { fontFamily: fonts.regular, fontSize: 11, lineHeight: 16, color: colors.muted },
  rowLabel: { fontFamily: fonts.medium, fontSize: 13, color: colors.darkNav, flex: 1 },
  selector: {
    borderWidth: 0,
    borderRadius: 12,
    backgroundColor: '#F0EBE0',
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  selectorText: { fontSize: 13, color: colors.darkNav },
  repeat: { borderWidth: 0, minHeight: 44, paddingHorizontal: 4, paddingVertical: 4 },
  repeatText: { fontSize: 13, color: colors.readableSuccess },
  days: { flexDirection: 'row', flexWrap: 'wrap', gap: 3 },
  day: { minHeight: 44, paddingVertical: 2, borderWidth: 0 },
  dayText: { fontSize: 12, lineHeight: 16, color: colors.warmForeground },
  error: { fontFamily: fonts.regular, fontSize: 13, color: colors.error },
});
