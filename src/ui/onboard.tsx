import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, Image, Pressable, StyleSheet, View, useColorScheme, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import markDark from '../../assets/splash-icon-dark.png';
import markLight from '../../assets/splash-icon.png';
import { BRAND } from '../config';
import { TextCapContext, motion, radius, space, usePalette, useReducedMotion, type Palette } from '../theme';
import { Chevron, T } from './kit';

export type OnbIconKind = 'doc' | 'done' | 'faceid' | 'pc' | 'phone' | 'lock' | 'card' | 'camera' | 'mark';

export function OnbIcon({ kind, color, size = 18, width = 1.7 }: { kind: OnbIconKind; color: string; size?: number; width?: number }) {
  const s = { stroke: color, strokeWidth: width, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none' };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {kind === 'doc' && (
        <>
          <Path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" {...s} />
          <Path d="M14 3v5h5M9 13h6M9 17h6" {...s} />
        </>
      )}
      {kind === 'done' && (
        <>
          <Circle cx={12} cy={12} r={9} {...s} />
          <Path d="M8 12.3l2.8 2.8L16 9.5" {...s} />
        </>
      )}
      {kind === 'faceid' && <Path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M9 9v1.5M15 9v1.5M12 9v4h-1M9.5 16c1.5 1 3.5 1 5 0" {...s} />}
      {kind === 'pc' && (
        <>
          <Rect x={3} y={4} width={18} height={12} rx={1} {...s} />
          <Path d="M8 20h8M12 16v4" {...s} />
        </>
      )}
      {kind === 'phone' && (
        <>
          <Rect x={7} y={2.5} width={10} height={19} rx={2.5} {...s} />
          <Path d="M11 18.5h2" {...s} />
        </>
      )}
      {kind === 'lock' && (
        <>
          <Rect x={5} y={10} width={14} height={10} rx={2} {...s} />
          <Path d="M8 10V7a4 4 0 0 1 8 0v3" {...s} />
        </>
      )}
      {kind === 'card' && <Path d="M3 7h18v11H3zM3 11h18" {...s} />}
      {kind === 'camera' && (
        <>
          <Rect x={3} y={7} width={18} height={13} rx={2} {...s} />
          <Circle cx={12} cy={13.5} r={3.5} {...s} />
          <Path d="M9 7l1.5-3h3L15 7" {...s} />
        </>
      )}
      {kind === 'mark' && <Path d="M8.6 5.8h4.6l2.6 2.6v8.8a1 1 0 0 1-1 1H8.6a1 1 0 0 1-1-1V6.8a1 1 0 0 1 1-1z" fill={color} />}
    </Svg>
  );
}

export function useOnce(active: boolean, reduce: boolean, duration = 620, delay = 0): Animated.Value {
  const v = useRef(new Animated.Value(reduce ? 1 : 0)).current;
  const done = useRef(reduce);
  useEffect(() => {
    if (reduce) {
      v.setValue(1);
      done.current = true;
      return;
    }
    if (!active || done.current) return;
    done.current = true;
    Animated.timing(v, { toValue: 1, duration, delay, easing: Easing.bezier(0.2, 0.8, 0.2, 1), useNativeDriver: true }).start();
  }, [active, reduce, duration, delay, v]);
  return v;
}

export function useCycle(active: boolean, reduce: boolean, period: number, rest = 0): Animated.Value {
  const v = useRef(new Animated.Value(reduce ? rest : 0)).current;
  useEffect(() => {
    if (reduce) {
      v.setValue(rest);
      return;
    }
    if (!active) return;
    v.setValue(0);
    const a = Animated.loop(Animated.timing(v, { toValue: 1, duration: period, easing: Easing.linear, useNativeDriver: true }));
    a.start();
    return () => a.stop();
  }, [active, reduce, period, rest, v]);
  return v;
}

export function useSwing(active: boolean, reduce: boolean, period: number): Animated.Value {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduce || !active) return;
    const half = { duration: period / 2, easing: Easing.inOut(Easing.sin), useNativeDriver: true };
    const a = Animated.loop(Animated.sequence([Animated.timing(v, { toValue: 1, ...half }), Animated.timing(v, { toValue: 0, ...half })]));
    a.start();
    return () => a.stop();
  }, [active, reduce, period, v]);
  return v;
}

export function rise(e: Animated.Value, dy = 14): Animated.WithAnimatedValue<ViewStyle> {
  return { opacity: e, transform: [{ translateY: e.interpolate({ inputRange: [0, 1], outputRange: [dy, 0] }) }] };
}

export function stamp(e: Animated.Value): Animated.WithAnimatedValue<ViewStyle> {
  return {
    opacity: e.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 1] }),
    transform: [{ scale: e.interpolate({ inputRange: [0, 0.7, 1], outputRange: [0.3, 1.08, 1] }) }, { rotate: e.interpolate({ inputRange: [0, 1], outputRange: ['-24deg', '0deg'] }) }],
  };
}

export function OnbBrand() {
  const dark = useColorScheme() === 'dark';
  return (
    <View style={st.brand} accessible accessibilityRole="header" accessibilityLabel={BRAND}>
      <Image source={dark ? markDark : markLight} style={st.brandMark} accessible={false} />
      <T v="title" style={st.brandText}>
        {BRAND}
      </T>
    </View>
  );
}

export function OnbMark({ waiting }: { waiting: boolean }) {
  const p = usePalette();
  const dark = useColorScheme() === 'dark';
  const reduce = useReducedMotion();
  const pop = useOnce(true, reduce, 700);
  const ring = useCycle(waiting, reduce, motion.pulse, 1);
  return (
    <Animated.View style={[st.mark, { opacity: pop, transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.82, 1] }) }] }]}>
      {waiting && !reduce && (
        <Animated.View style={[st.markRing, { borderColor: p.accent, opacity: ring.interpolate({ inputRange: [0, 1], outputRange: [0.8, 0] }), transform: [{ scale: ring.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1.12] }) }] }]} />
      )}
      <Image source={dark ? markDark : markLight} style={st.mark} accessibilityIgnoresInvertColors accessible={false} />
    </Animated.View>
  );
}

export function OnbTop({ onBack, onSkip }: { onBack?: () => void; onSkip?: () => void }) {
  const p = usePalette();
  return (
    <View style={st.top}>
      <View style={[st.topLeft, onBack && { marginLeft: -space.s3 }]}>
        {onBack && (
          <Pressable testID="step-back" accessibilityRole="button" accessibilityLabel="뒤로" onPress={onBack} hitSlop={4} style={({ pressed }) => [st.round, pressed && { backgroundColor: p.tint }]}>
            <Chevron dir="left" color={p.ink2} sizePx={10} />
          </Pressable>
        )}
        <OnbBrand />
      </View>
      {onSkip ? (
        <Pressable testID="onboarding-skip" accessibilityRole="button" accessibilityLabel="건너뛰기" onPress={onSkip} hitSlop={4} style={({ pressed }) => [st.skip, pressed && { backgroundColor: p.tint }]}>
          <T v="subStrong" c="ink2">
            건너뛰기
          </T>
        </Pressable>
      ) : (
        <View style={st.skip} />
      )}
    </View>
  );
}

export function OnbHead({ title, line, active = true }: { title: string; line: string; active?: boolean }) {
  const reduce = useReducedMotion();
  const a = useOnce(active, reduce, 600);
  const b = useOnce(active, reduce, 600, 70);
  return (
    <View style={st.head}>
      <Animated.View style={rise(a)}>
        <TextCapContext.Provider value={TITLE_TEXT_CAP}>
          <T v="hero" role="header">
            {title}
          </T>
        </TextCapContext.Provider>
      </Animated.View>
      <Animated.View style={rise(b)}>
        <T v="body" c="ink2">
          {line}
        </T>
      </Animated.View>
    </View>
  );
}

export function OnbArt({ children, active = true, style, testID }: { children: ReactNode; active?: boolean; style?: StyleProp<ViewStyle>; testID?: string }) {
  const p = usePalette();
  const reduce = useReducedMotion();
  const e = useOnce(active, reduce, 700, 80);
  const a = useSwing(active, reduce, 8000);
  const b = useSwing(active, reduce, 10000);
  return (
    <View style={st.body}>
    <Animated.View
      testID={testID}
      style={[
        st.art,
        { backgroundColor: p.tint },
        { opacity: e, transform: [{ translateY: e.interpolate({ inputRange: [0, 1], outputRange: [20, 0] }) }, { scale: e.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1] }) }] },
        style,
      ]}
    >
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Animated.View style={[st.glowA, { backgroundColor: p.accentSoft, transform: [{ translateX: a.interpolate({ inputRange: [0, 1], outputRange: [0, -14] }) }, { translateY: a.interpolate({ inputRange: [0, 1], outputRange: [0, 12] }) }] }]} />
        <Animated.View style={[st.glowB, { backgroundColor: p.sunken, transform: [{ translateX: b.interpolate({ inputRange: [0, 1], outputRange: [0, 12] }) }, { translateY: b.interpolate({ inputRange: [0, 1], outputRange: [0, -10] }) }] }]} />
      </View>
      {children}
    </Animated.View>
    </View>
  );
}

export function OnbFit({ children }: { children: ReactNode }) {
  const [room, setRoom] = useState(0);
  const [drawn, setDrawn] = useState(0);
  const scale = drawn > room && room > 0 ? room / drawn : 1;
  return (
    <View style={st.fit} onLayout={(e) => setRoom(e.nativeEvent.layout.height)}>
      <View style={{ transform: [{ scale }] }} onLayout={(e) => setDrawn(e.nativeEvent.layout.height)}>
        {children}
      </View>
    </View>
  );
}

export function OnbSurface({ children, style, testID }: { children: ReactNode; style?: StyleProp<ViewStyle>; testID?: string }) {
  const p = usePalette();
  return <View style={[st.surface, { backgroundColor: p.canvas, borderColor: p.line }, style]} testID={testID}>{children}</View>;
}

export type TileTone = 'plain' | 'accent' | 'ink';
type AStyle = Animated.WithAnimatedValue<StyleProp<ViewStyle>>;

export function OnbTile({ kind, tone = 'plain', size = 36 }: { kind: OnbIconKind; tone?: TileTone; size?: number }) {
  const p = usePalette();
  const bg = tone === 'accent' ? p.accentSoft : tone === 'ink' ? p.ink : p.tint;
  const fg = tone === 'accent' ? p.accent : tone === 'ink' ? p.canvas : p.ink;
  return (
    <View style={[st.tile, { width: size, height: size, backgroundColor: bg }]}>
      <OnbIcon kind={kind} color={fg} size={18} />
    </View>
  );
}

export function OnbRow({ icon, tone, title, sub, side, style }: { icon: OnbIconKind; tone?: TileTone; title: string; sub?: string; side?: ReactNode; style?: AStyle }) {
  return (
    <Animated.View style={style}>
      <OnbSurface style={st.row}>
        <OnbTile kind={icon} tone={tone} />
        <View style={st.rowText}>
          <T v="subStrong">{title}</T>
          {sub && (
            <T v="label" c="ink3" style={st.regular}>
              {sub}
            </T>
          )}
        </View>
        {side}
      </OnbSurface>
    </Animated.View>
  );
}

export function OnbChip({ icon, label, style }: { icon: OnbIconKind; label: string; style?: AStyle }) {
  const p = usePalette();
  return (
    <Animated.View style={[st.chipWrap, style]}>
      <View style={[st.chip, { backgroundColor: p.canvas, borderColor: p.line }]}>
        <OnbIcon kind={icon} color={p.ink2} />
        <T v="sub" style={st.chipText}>{label}</T>
      </View>
    </Animated.View>
  );
}

export function OnbDots({ index, total, testID }: { index: number; total: number; testID?: string }) {
  const p = usePalette();
  return (
    <View style={st.dots} accessible accessibilityRole="text" accessibilityLabel={`${total}단계 중 ${index + 1}단계`} testID={testID}>
      {Array.from({ length: total }, (_, i) => (
        <Dot key={i} on={i === index} past={i <= index} p={p} />
      ))}
    </View>
  );
}

function Dot({ on, past, p }: { on: boolean; past: boolean; p: Palette }) {
  const reduce = useReducedMotion();
  const w = useRef(new Animated.Value(on ? 1 : 0)).current;
  useEffect(() => {
    if (reduce) {
      w.setValue(on ? 1 : 0);
      return;
    }
    Animated.timing(w, { toValue: on ? 1 : 0, duration: 400, easing: Easing.bezier(0.2, 0.8, 0.2, 1), useNativeDriver: false }).start();
  }, [on, reduce, w]);
  return <Animated.View style={[st.dot, { backgroundColor: past ? p.ink : p.ink4, width: w.interpolate({ inputRange: [0, 1], outputRange: [6, 20] }) }]} />;
}

export function OnbFoot({ index, total, children, bottom }: { index?: number; total: number; children: ReactNode; bottom: number }) {
  const p = usePalette();
  return (
    <View style={[st.foot, { paddingBottom: Math.max(bottom, space.s4), backgroundColor: p.canvas }]}>
      {index != null && <OnbDots index={index} total={total} testID="onboarding-dots" />}
      {children}
    </View>
  );
}

export const FIRST_RUN_STEPS = 5;
export const STEP_PAIR = 4;
const ART_HEIGHT = 380;
const TITLE_TEXT_CAP = 1.15;

const st = StyleSheet.create({
  top: { height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: space.s5, paddingRight: space.s2 },
  topLeft: { flexDirection: 'row', alignItems: 'center' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: space.s2 },
  brandMark: { width: 24, height: 24 },
  mark: { width: 96, height: 96 },
  markRing: { position: 'absolute', top: -12, left: -12, right: -12, bottom: -12, borderRadius: radius.xl + 14, borderWidth: 2 },
  brandText: { fontWeight: '700' },
  round: { width: 44, height: 44, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center' },
  skip: { minWidth: 44, height: 44, paddingHorizontal: space.s3, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center' },
  head: { gap: space.s2 + 2, paddingHorizontal: space.s5 + space.s1, paddingTop: space.s5 },
  body: { flex: 1, minHeight: 0, justifyContent: 'center', paddingHorizontal: space.s5, paddingTop: space.s5, paddingBottom: space.s2 },
  art: { flex: 1, maxHeight: ART_HEIGHT, borderRadius: radius.xl, overflow: 'hidden', justifyContent: 'center', gap: space.s3, padding: space.s5 },
  fit: { flex: 1, justifyContent: 'center' },
  glowA: { position: 'absolute', width: 170, height: 170, top: -40, right: -30, borderRadius: radius.full, opacity: 0.9 },
  glowB: { position: 'absolute', width: 120, height: 120, bottom: -30, left: -20, borderRadius: radius.full, opacity: 0.6 },
  surface: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s3, paddingVertical: space.s3, paddingHorizontal: space.s3 + 2 },
  rowText: { flex: 1 },
  regular: { fontWeight: '400' },
  tile: { borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  chipWrap: { alignSelf: 'center' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: space.s2, minHeight: 36, paddingVertical: space.s1, paddingHorizontal: space.s3 + 2, borderRadius: radius.xl, borderWidth: StyleSheet.hairlineWidth },
  chipText: { flexShrink: 1 },
  dots: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, height: 6 },
  dot: { height: 6, borderRadius: radius.full },
  foot: { paddingHorizontal: space.s5, paddingTop: space.s3, gap: space.s4 },
});
