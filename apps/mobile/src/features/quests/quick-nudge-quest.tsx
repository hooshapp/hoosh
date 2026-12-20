import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/ui/button';
import { InlineStatus } from '@/components/ui/inline-status';
import { colors, fonts } from '@/design/tokens';
import { EditorPage } from '@/features/editors/editor-controls';
import { ManagedQuestEditor } from './managed-quest-editor';
import { newQuestDraft, type QuestDraft } from './quest-draft';

const durationMinutes = 5;

export function QuickNudgeQuest({ title, encounter, initialStart, onStart, onDismiss, onSaved, onComplete, scheduledID }: {
  title: string;
  encounter: string;
  initialStart?: number;
  onStart?: (encounter: string) => Promise<number>;
  onDismiss: () => Promise<void>;
  scheduledID?: string;
  onComplete?: () => Promise<void>;
  onSaved?: () => void;
}) {
  const [startedAt, setStartedAt] = useState(initialStart);
  const [now, setNow] = useState(Date.now);
  const [schedule, setSchedule] = useState<QuestDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const working = useRef(false);
  const durationSeconds = durationMinutes * 60;
  const remaining = startedAt === undefined ? durationSeconds
    : Math.max(0, durationSeconds - Math.floor(Math.max(0, now - startedAt) / 1000));
  const finished = remaining === 0;

  useEffect(() => {
    if (startedAt === undefined || finished) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [startedAt, finished]);

  const editSchedule = () => {
    setSchedule({ ...newQuestDraft(new Date(), durationMinutes), title, activity: title });
  };

  async function run(action: () => Promise<void>, errorMessage: string) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setError('');
    try { await action(); }
    catch { setError(errorMessage); }
    finally { setBusy(false); working.current = false; }
  }

  const dismiss = () => { void run(onDismiss, 'Couldn’t close your quest. Try again.'); };
  const start = () => {
    void run(async () => {
      if (!onStart) throw new Error('Quest unavailable');
      const time = await onStart(encounter);
      setNow(Date.now());
      setStartedAt(time);
    }, 'Couldn’t start your quest. Try again.');
  };

  const finish = () => {
    if (!finished || !onComplete) return;
    void run(async () => {
      await onComplete();
      await onDismiss();
    }, 'Couldn’t confirm your credits. Try again.');
  };

  if (schedule) return <ManagedQuestEditor questId={scheduledID ?? encounter} creating={!scheduledID} initialDraft={schedule} onSaved={onSaved} onBack={() => setSchedule(null)} />;

  return (
    <EditorPage title="Your quest" busy={busy} onBack={dismiss} footer={
      <View style={styles.actions}>
        {startedAt === undefined ? (
          <>
            <Button label="Start now" busy={busy} onPress={start} />
            <Button label="Schedule for later" variant="secondary" disabled={busy} onPress={editSchedule} />
          </>
        ) : onComplete ? (
          <Button label="Done · +35 credits" disabled={!finished} busy={busy} onPress={finish} />
        ) : <Button label="Done" busy={busy} onPress={dismiss} />}
      </View>
    }>
      <View style={styles.card}>
        <Text accessibilityRole="header" style={styles.title}>{title}</Text>
        {startedAt === undefined ? <Text style={styles.detail}>{durationMinutes} minutes</Text> : (
          <Text style={styles.detail} accessibilityRole="timer"
            accessibilityLabel={remaining ? `${Math.ceil(remaining / 60)} minutes or less remaining` : 'Timer finished'}>
            {remaining ? `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')} left` : 'Timer finished'}
          </Text>
        )}
      </View>
      {error ? <InlineStatus state="error" message={error} /> : null}
    </EditorPage>
  );
}

const styles = StyleSheet.create({
  card: { gap: 12, padding: 24, borderRadius: 24, borderWidth: 1, borderColor: colors.warmOutline, backgroundColor: colors.warmCard },
  title: { fontFamily: fonts.bold, fontSize: 28, color: colors.warmForeground },
  detail: { fontFamily: fonts.regular, fontSize: 18, color: colors.warmForeground },
  actions: { gap: 12 },
});
