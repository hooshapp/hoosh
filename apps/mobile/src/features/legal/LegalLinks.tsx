import { useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { colors, fonts } from '@/design/tokens';
import copy from './copy.json';

type DocumentTitle = keyof typeof copy;

export function LegalLinks({ dark = false }: { dark?: boolean }) {
  const [open, setOpen] = useState<DocumentTitle | null>(null);
  const close = () => setOpen(null);
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 16 }}>
      {(Object.keys(copy) as DocumentTitle[]).map(title => (
        <Pressable key={title} accessibilityRole="link" onPress={() => setOpen(title)}
          style={{ minHeight: 44, justifyContent: 'center' }}>
          <Text style={{ fontFamily: fonts.regular, color: dark ? colors.white : colors.readableSuccess, textDecorationLine: 'underline' }}>{title}</Text>
        </Pressable>
      ))}
      {open && (
        <Modal visible onRequestClose={close} animationType="slide">
          <SafeAreaProvider style={{ backgroundColor: colors.warmCanvas }}>
            <SafeAreaView style={{ flex: 1 }}>
              <View testID="legal-header" style={{ borderBottomWidth: 1, borderBottomColor: colors.divider, paddingHorizontal: 20, minHeight: 56, gap: 12, flexDirection: 'row', alignItems: 'center' }}>
                <Text accessibilityRole="header" style={{ flex: 1, color: colors.warmForeground, fontFamily: fonts.bold, fontSize: 20 }}>Hoosh {open}</Text>
                <Pressable accessibilityRole="button" onPress={close} style={{ minWidth: 44, minHeight: 44, alignItems: 'flex-end', justifyContent: 'center' }}>
                  <Text style={{ color: colors.readableSuccess, fontFamily: fonts.bold }}>Done</Text>
                </Pressable>
              </View>
              <ScrollView contentInsetAdjustmentBehavior="never" contentContainerStyle={{ padding: 20, gap: 14 }}>
                {copy[open].map(([tag, text], index) => (
                  tag === 'row' ? (
                    <View key={index} style={{ backgroundColor: colors.warmCard, padding: 14, borderRadius: 12, gap: 6 }}>
                      {text.split('\n').map((line, i) => (
                        <Text key={i} selectable style={{ fontFamily: i === 0 ? fonts.bold : fonts.regular,
                          fontSize: 16, lineHeight: 24, color: colors.warmForeground }}>{line}</Text>
                      ))}
                    </View>
                  ) : <Text key={index} selectable accessibilityRole={tag === 'h2' ? 'header' : undefined}
                    style={{ fontFamily: tag === 'h2' ? fonts.bold : fonts.regular, color: tag === 'h2' ? colors.readableSuccess : colors.warmForeground,
                      fontSize: tag === 'h2' ? 20 : 16, lineHeight: 25, marginTop: tag === 'h2' ? 10 : 0 }}>{text}</Text>
                ))}
              </ScrollView>
            </SafeAreaView>
          </SafeAreaProvider>
        </Modal>
      )}
    </View>
  );
}
