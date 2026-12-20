import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, View } from 'react-native';
import { colors } from '@/design/tokens';

export const PLAN_LOADING_FILL_MS = 1750;
export const PLAN_LOADING_HOLD_MS = 250;
/** Native transform animation: two clipped semicircles reveal a continuous clockwise fill. */
export function PlanLoadingRing({ onComplete }: { onComplete?: () => void }) {
  const [progress] = useState(() => new Animated.Value(0));
  const [reducedMotion, setReducedMotion] = useState(false);
  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (active) setReducedMotion(value); }).catch(() => undefined);
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', setReducedMotion);
    return () => { active = false; listener.remove(); };
  }, []);
  useEffect(() => {
    if (!onComplete) {
      progress.setValue(reducedMotion ? 1 : 0);
      if (reducedMotion) return;
      const loop = Animated.loop(Animated.timing(progress, {
        toValue: 1, duration: 1800, easing: Easing.linear, useNativeDriver: true, isInteraction: false,
      }));
      loop.start();
      return () => loop.stop();
    }
    progress.setValue(reducedMotion ? 1 : 0);
    if (reducedMotion) return;
    const motion = Animated.timing(progress, {
      toValue: 1, duration: PLAN_LOADING_FILL_MS, easing: Easing.linear,
      useNativeDriver: true, isInteraction: false,
    });
    motion.start();
    return () => motion.stop();
  }, [progress, reducedMotion, onComplete]);
  useEffect(() => {
    if (!onComplete) return;
    const timer = setTimeout(onComplete, PLAN_LOADING_FILL_MS + PLAN_LOADING_HOLD_MS);
    return () => clearTimeout(timer);
  }, [onComplete]);
  const right = progress.interpolate({ inputRange: [0, 0.5, 1], outputRange: ['-180deg', '0deg', '0deg'], extrapolate: 'clamp' });
  const left = progress.interpolate({ inputRange: [0, 0.5, 1], outputRange: ['0deg', '0deg', '180deg'], extrapolate: 'clamp' });
  const tip = progress.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  return <View pointerEvents="none" accessible={false} style={s.frame} testID="plan-loading-ring">
    <View style={s.track} />
    <View style={[s.clip, { left: 80 }]}><Animated.View style={[s.rotor, { left: -80, transform: [{ rotate: right }] }]}><View style={s.half}><View style={s.stroke} /></View></Animated.View></View>
    <View style={[s.clip, { left: 0 }]}><Animated.View style={[s.rotor, { left: 0, transform: [{ rotate: left }] }]}><View style={s.half}><View style={s.stroke} /></View></Animated.View></View>
    <Animated.View style={[s.rotor, { transform: [{ rotate: tip }] }]}><View style={s.tip} /></Animated.View>
  </View>;
}
const s = StyleSheet.create({
  frame: { position: 'absolute', left: 8, top: 8, width: 160, height: 160 },
  track: { ...StyleSheet.absoluteFill, borderRadius: 80, borderWidth: 3, borderColor: 'rgba(255,255,255,0.16)' },
  clip: { position: 'absolute', width: 80, height: 160, overflow: 'hidden' },
  rotor: { position: 'absolute', width: 160, height: 160 },
  half: { position: 'absolute', left: 80, width: 80, height: 160, overflow: 'hidden' },
  stroke: { position: 'absolute', left: -80, width: 160, height: 160, borderRadius: 80, borderWidth: 3, borderColor: colors.action },
  tip: { position: 'absolute', left: 76, top: -2.5, width: 8, height: 8, borderRadius: 4, backgroundColor: colors.action },
});
