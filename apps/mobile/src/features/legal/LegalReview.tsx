import { aiDisclosure } from '@/features/legal/AIConsent';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { colors, fonts } from '@/design/tokens';
import { LegalLinks } from './LegalLinks';

function Acknowledgment({ label, checked, disabled, toggle }: {
  label: string; checked: boolean; disabled: boolean; toggle: () => void;
}) {
  return (
    <Pressable accessibilityRole="checkbox" accessibilityLabel={label}
      accessibilityState={{ checked, disabled }} disabled={disabled} onPress={toggle} style={styles.row}>
      <View style={[styles.box, checked && styles.checked]}>
        {checked && <Text style={styles.tick}>✓</Text>}
      </View>
      <Text style={styles.label}>{label}</Text>
    </Pressable>
  );
}

export function LegalReview({ accept, signOut, emailVerified }: {
  emailVerified?: boolean;
  accept: (allowed: boolean) => Promise<void>; signOut: () => Promise<unknown>;
}) {
  const [ai, setAI] = useState(false);
  const [terms, setTerms] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  const [pending, setPending] = useState<'save' | 'exit' | null>(null);
  const [error, setError] = useState('');
  const ready = terms && privacy;
  async function perform(action: 'save' | 'exit') {
    if (pending || (action === 'save' && !ready)) return;
    setPending(action);
    setError('');
    try {
      if (action === 'save') await accept(ai);
      else await signOut();
    } catch {
      setError(action === 'save' ? 'We couldn’t save your choices. Please try again.' : 'We couldn’t sign you out. Please try again.');
    } finally {
      setPending(null);
    }
  }
  return (
    <Screen title="Before you continue" bottomClearance={0}
      subtitle="Review how Hoosh uses your data and the terms for using the app.">
      {emailVerified && <Text accessibilityLiveRegion="polite" style={styles.label}>Your email is verified.</Text>}
      <View style={styles.card}>
        <LegalLinks />
        <View style={styles.divider} />
        <Acknowledgment label="I agree to the Terms of Use." checked={terms} disabled={!!pending} toggle={() => setTerms(!terms)} />
        <Acknowledgment label="I acknowledge the Privacy Policy." checked={privacy} disabled={!!pending} toggle={() => setPrivacy(!privacy)} />
        <Acknowledgment label={aiDisclosure} checked={ai} disabled={!!pending} toggle={() => setAI(!ai)} />
      </View>
      <Text style={styles.note}>Calendar and reminder access are optional. You can choose those permissions separately.</Text>
      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      <Button label="Accept and continue" disabled={!ready || !!pending} busy={pending === 'save'}
        busyLabel="Saving…" onPress={() => { void perform('save'); }} />
      <Button label="Sign out" variant="secondary" disabled={!!pending} busy={pending === 'exit'}
        onPress={() => { void perform('exit'); }} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.warmCard, borderColor: colors.warmOutline, borderWidth: 1, borderRadius: 18, padding: 16, gap: 12 },
  divider: { height: 1, backgroundColor: colors.divider },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  box: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: colors.readableSuccess, alignItems: 'center', justifyContent: 'center' },
  checked: { backgroundColor: colors.readableSuccess },
  tick: { color: colors.white, fontSize: 16, fontWeight: 'bold' },
  label: { flex: 1, color: colors.warmForeground, fontFamily: fonts.medium, fontSize: 16 },
  note: { color: colors.muted, fontFamily: fonts.regular, fontSize: 14, lineHeight: 21 },
  error: { color: colors.error, fontFamily: fonts.medium },
});
