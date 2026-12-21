import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Switch, Text, View } from 'react-native';
import { colors, fonts } from '@/design/tokens';
import { readAIChoice, saveAIChoice } from './ai-choice';

export const aiDisclosure = 'Optional — Share my activity category, tone, quest length, wording options and public holiday name (if available) with OpenAI for nudges and quests. Leave off for built-in suggestions. Change anytime in Settings.';
const Context = createContext({ allowed: false, pending: true, error: '', change: (_value: boolean) => {} });
export const useAIConsent = () => useContext(Context).allowed;

export function AIConsentProvider({ owner, children }: { owner: string; children: ReactNode }) {
  const [allowed, setAllowed] = useState(false);
  const [pending, setPending] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    readAIChoice(owner).then(value => { if (live) setAllowed(value); })
      .catch(() => { if (live) setError('Couldn’t read your choice. AI is off.'); })
      .finally(() => { if (live) setPending(false); });
    return () => { live = false; };
  }, [owner]);
  async function change(next: boolean) {
    if (pending) return;
    setPending(true);
    setError('');
    if (!next) setAllowed(false);
    try {
      await saveAIChoice(owner, next);
      setAllowed(next);
    } catch {
      setError('AI is off for now. Your choice could not be saved. Please try again before closing Hoosh.');
    } finally { setPending(false); }
  }
  return <Context.Provider value={{ allowed, pending, error, change }}>{children}</Context.Provider>;
}

export function AISettings() {
  const { allowed, pending, error, change } = useContext(Context);
  return <View style={{ padding: 16, gap: 10 }}>
    <Text style={{ color: colors.warmForeground, fontFamily: fonts.medium, fontSize: 16 }}>{aiDisclosure}</Text>
    <Switch accessible accessibilityLabel="Share with OpenAI on this device" value={allowed} disabled={pending} onValueChange={change} />
    {!!error && <Text accessibilityRole="alert" style={{ color: colors.error }}>{error}</Text>}
  </View>;
}
