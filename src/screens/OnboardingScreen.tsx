import { useEffect, useMemo, useRef, useState, type ComponentRef, type ReactElement, type ReactNode } from 'react';
import { Animated, Easing, PanResponder, ScrollView, StyleSheet, View, useColorScheme, type GestureResponderEvent, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import markDark from '../../assets/splash-icon-dark.png';
import markLight from '../../assets/splash-icon.png';
import { TextCapContext, space, usePalette, useReducedMotion } from '../theme';
import { Button, T } from '../ui/kit';
import { FIRST_RUN_STEPS, OnbArt, OnbFit, OnbFoot, OnbHead, OnbTop } from '../ui/onboard';
import { DocsArt, MoneyArt, SafeArt, TalkArt } from '../ui/onboardArt';

interface Page {
  key: string;
  title: string;
  line: string;
  Art: (props: { active: boolean }) => ReactElement;
}

const ONBOARDING: Page[] = [
  { key: 'talk', title: '말로 시키면\n세금계산서가 발급돼요', line: '폰에서 보고 승인만 누르면 끝이에요', Art: TalkArt },
  { key: 'money', title: '매출과 받을 돈을\n한눈에 보여 드려요', line: '현금 매출도 적어 남겨요', Art: MoneyArt },
  { key: 'docs', title: '증명서도 말하면\n폰으로 보내 드려요', line: '사업자등록증명, 납세증명서를 바로 받아요', Art: DocsArt },
  { key: 'safe', title: '내 정보는\n내 PC와 폰에만 둬요', line: '중요한 것은 밖으로 나가지 않아요', Art: SafeArt },
];

export const ONBOARDING_LAST = ONBOARDING.length - 1;

export function OnboardingScreen({ onDone, start = 0, fromSplash = false, revealed = true }: { onDone: () => void; start?: number; fromSplash?: boolean; revealed?: boolean }) {
  const p = usePalette();
  const inset = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const [w, setW] = useState(0);
  const [h, setH] = useState(0);
  const [page, setPage] = useState(start);
  const [seen, setSeen] = useState(() => new Set([start]));
  const pageRef = useRef(start);
  const x = useRef(new Animated.Value(0)).current;
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  const cover = useRef(new Animated.Value(fromSplash && !reduce ? 1 : 0)).current;
  const breath = useRef(new Animated.Value(0)).current;
  const [coverGone, setCoverGone] = useState(!fromSplash || reduce);
  const [shown, setShown] = useState(!fromSplash || reduce);

  useEffect(() => {
    if (reduce || !fromSplash) {
      cover.setValue(0);
      setCoverGone(true);
      setShown(true);
      return;
    }
    if (w === 0 || !revealed) return;
    const a = Animated.sequence([
      Animated.timing(breath, { toValue: 1, duration: SPLASH_BREATH_MS / 2, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(breath, { toValue: 0, duration: SPLASH_BREATH_MS / 2, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(cover, { toValue: 0, duration: 520, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]);
    const t = setTimeout(() => setShown(true), SPLASH_BREATH_MS + 120);
    a.start(({ finished }) => finished && setCoverGone(true));
    return () => {
      a.stop();
      clearTimeout(t);
    };
  }, [cover, breath, reduce, w, fromSplash, revealed]);

  const onLayout = (e: LayoutChangeEvent) => {
    const { width: nw, height: nh } = e.nativeEvent.layout;
    if (nh !== h) setH(nh);
    if (nw === w) return;
    setW(nw);
    x.setValue(pageRef.current * nw);
    requestAnimationFrame(() => list.current?.scrollTo({ x: pageRef.current * nw, animated: false }));
  };
  const go = (n: number) => {
    if (n === pageRef.current) return;
    pageRef.current = n;
    setPage(n);
    setSeen((s) => (s.has(n) ? s : new Set([...s, n])));
  };
  const onScroll = useMemo(() => Animated.event([{ nativeEvent: { contentOffset: { x } } }], { useNativeDriver: true }), [x]);
  const settle = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (w > 0) go(Math.min(ONBOARDING_LAST, Math.max(0, Math.round(e.nativeEvent.contentOffset.x / w))));
  };
  const touch = useRef<{ x: number; y: number; page: number } | null>(null);
  const onTouchStart = (e: GestureResponderEvent) => (touch.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY, page: pageRef.current });
  const onTouchEnd = (e: GestureResponderEvent) => {
    const t = touch.current;
    touch.current = null;
    if (!t || t.page !== ONBOARDING_LAST || pageRef.current !== ONBOARDING_LAST) return;
    const dx = e.nativeEvent.pageX - t.x;
    if (dx < -60 && Math.abs(e.nativeEvent.pageY - t.y) < Math.abs(dx)) onDone();
  };
  const next = () => {
    if (pageRef.current === ONBOARDING_LAST) return onDone();
    const n = pageRef.current + 1;
    go(n);
    list.current?.scrollTo({ x: n * w, animated: !reduce });
  };

  return (
    <View style={[st.fill, { backgroundColor: p.canvas }]}>
      <SafeAreaView edges={['top', 'left', 'right']} style={[st.fill, { backgroundColor: p.canvas }]} testID="onboarding">
        <OnbTop onSkip={onDone} />
        <View style={st.fill} onLayout={onLayout} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
          <Animated.ScrollView
            ref={list}
            horizontal
            pagingEnabled
            bounces={false}
            decelerationRate="fast"
            showsHorizontalScrollIndicator={false}
            scrollEventThrottle={16}
            onScroll={onScroll}
            onMomentumScrollEnd={settle}
            onScrollEndDrag={settle}
            contentOffset={{ x: start * w, y: 0 }}
            testID="onboarding-pages"
          >
            {w > 0 &&
              ONBOARDING.map((pg, i) => {
                const active = shown && i === page;
                const live = shown && seen.has(i);
                const drift = reduce
                  ? undefined
                  : { transform: [{ translateX: x.interpolate({ inputRange: [(i - 1) * w, i * w, (i + 1) * w], outputRange: [w * 0.18, 0, -w * 0.18], extrapolate: 'clamp' }) }] };
                return (
                  <View key={pg.key} style={{ width: w, height: h }} testID={`onboarding-${pg.key}`} accessibilityElementsHidden={i !== page} importantForAccessibility={i === page ? 'auto' : 'no-hide-descendants'}>
                    <OnbHead title={pg.title} line={pg.line} active={live} />
                    <Animated.View style={[st.fill, drift]}>
                      <OnbArt active={live}>
                        <TextCapContext.Provider value={1}>
                          <OnbFit>
                            <pg.Art active={active} />
                          </OnbFit>
                        </TextCapContext.Provider>
                      </OnbArt>
                    </Animated.View>
                  </View>
                );
              })}
          </Animated.ScrollView>
        </View>
        <OnbFoot index={page} total={FIRST_RUN_STEPS} bottom={inset.bottom}>
          <Button testID="onboarding-next" label="다음" onPress={next} />
        </OnbFoot>
      </SafeAreaView>
      {!coverGone && <SplashCover cover={cover} breath={breath} />}
    </View>
  );
}

const SPLASH_BREATH_MS = 1500;

function SplashCover({ cover, breath }: { cover: Animated.Value; breath: Animated.Value }) {
  const p = usePalette();
  const dark = useColorScheme() === 'dark';
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, st.cover, { backgroundColor: p.canvas, opacity: cover }]} testID="splash-cover">
      <Animated.Image
        source={dark ? markDark : markLight}
        accessible={false}
        style={[
          st.splashMark,
          {
            opacity: cover.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 0.2, 1] }),
            transform: [{ scale: Animated.add(breath.interpolate({ inputRange: [0, 1], outputRange: [1, 1.045] }), cover.interpolate({ inputRange: [0, 1], outputRange: [0.12, 0] })) }],
          },
        ]}
      />
    </Animated.View>
  );
}

export function OnboardingStep({
  step, onBack, onNext, art, title, body, action, testID,
}: { step?: number; onBack?: () => void; onNext?: () => void; art: ReactNode; title: string; body: string; action: ReactNode; testID?: string }) {
  const p = usePalette();
  const inset = useSafeAreaInsets();
  const back = useRef(onBack);
  back.current = onBack;
  const fwd = useRef(onNext);
  fwd.current = onNext;
  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 2 && (g.dx > 0 ? !!back.current : !!fwd.current),
        onPanResponderRelease: (_, g) => {
          if (g.dx > 60 || (g.dx > 20 && g.vx > 0.5)) back.current?.();
          else if (g.dx < -60 || (g.dx < -20 && g.vx < -0.5)) fwd.current?.();
        },
      }),
    [],
  );
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[st.fill, { backgroundColor: p.canvas }]} testID={testID} {...pan.panHandlers}>
      <OnbTop onBack={onBack} />
      <OnbHead title={title} line={body} />
      <OnbArt>
        <OnbFit>{art}</OnbFit>
      </OnbArt>
      <OnbFoot index={step} total={FIRST_RUN_STEPS} bottom={inset.bottom}>
        {action}
      </OnbFoot>
    </SafeAreaView>
  );
}

export function StepHint({ children, testID }: { children: string; testID?: string }) {
  return (
    <View style={st.hint} testID={testID}>
      <T v="sub" c="ink3" center>
        {children}
      </T>
    </View>
  );
}

const st = StyleSheet.create({
  fill: { flex: 1 },
  splashMark: { width: 96, height: 96 },
  cover: { alignItems: 'center', justifyContent: 'center' },
  hint: { height: 56, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.s2 },
});
