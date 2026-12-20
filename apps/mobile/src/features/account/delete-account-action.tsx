import { useRef, useState } from 'react';
import { Text, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { colors, fonts } from '@/design/tokens';
import { ConfirmationDialog } from '@/features/editors/confirmation-dialog';
import { ApiError } from '@/infrastructure/api/errors';
import { appleDeletionCode } from '@/infrastructure/auth/apple-deletion';
import { AuthCancelledError } from '@/infrastructure/auth/errors';
import { useAccountData } from '@/infrastructure/query/account-data-provider';
import { deleteOwnAccount, readIdentity } from './api';
import { useAppRuntime } from './app-runtime-context';

export function DeleteAccountAction() {
  const runtime = useAppRuntime();
  const deletion = runtime?.accountDeletion;
  const { scope } = useAccountData();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const [error, setError] = useState('');
  if (!deletion || !scope || !runtime) return null;
  const snapshot = runtime.auth.getSnapshot();
  const email = snapshot.status === 'signed_in' && snapshot.user.user_id === scope.account.user_id
    ? snapshot.user.email : null;

  async function remove() {
    if (!deletion || !scope?.isCurrent() || running.current) return;
    running.current = true;
    setBusy(true);
    setError('');
    try {
      // Require a fresh server/SDK owner match before any destructive request.
      await scope.read(readIdentity);
      scope.assertCurrent();
      const appleCode = deletion.hasAppleIdentity(scope.account) ? await appleDeletionCode() : null;
      scope.assertCurrent();
      const receipt = await scope.write(operation => deleteOwnAccount(appleCode, operation));
      scope.assertCurrent();
      await deletion.finishAccountDeletion(scope.account, receipt.apple_manual_revocation);
    } catch (failure) {
      if (!scope.isCurrent()) return;
      if (failure instanceof AuthCancelledError) setError('Deletion canceled.');
      else if (failure instanceof ApiError && failure.kind === 'unauthorized')
        setError('Sign in again to verify this account before deleting it.');
      else if (failure instanceof ApiError && (failure.status === 404 || failure.status === 405))
        setError('Account deletion is unavailable on this server. Email hoosh.app.ai@gmail.com with the subject “Delete my account” for help.')
      else if (failure instanceof ApiError && failure.requestMayHaveCommitted)
        setError('We couldn’t confirm deletion. Check your connection and account status before trying again.');
      else setError('We couldn’t delete your account. Check your connection and try again.');
    } finally {
      running.current = false;
      if (scope.isCurrent()) { setBusy(false); setConfirming(false); }
    }
  }

  return <View style={{ gap: 8 }}>
    <Button label="Delete account" variant="secondary" labelStyle={{ color: colors.error }}
      busy={busy} busyLabel="Deleting account…" onPress={() => { setError(''); setConfirming(true); }} />
    {error ? <Text accessibilityRole="alert" style={{ color: colors.error, fontFamily: fonts.medium }}>{error}</Text> : null}
    {confirming ? <ConfirmationDialog
      title={busy ? 'Deleting your account…' :
        `Permanently delete ${email ? 'the Hoosh account for ' + email : 'your Hoosh account'}?\n\nYou’ll lose your profile, settings, quests, History, streaks, credits and Dino progress. Protection for this account will stop on this device. Stop it separately on other devices. This can’t be undone.`}
      keepLabel="Keep my account" discardLabel="Permanently delete account"
      onKeep={() => { if (!running.current) setConfirming(false); }}
      discardDisabled={busy} keepDisabled={busy} onDiscard={() => { void remove(); }} /> : null}
  </View>;
}
