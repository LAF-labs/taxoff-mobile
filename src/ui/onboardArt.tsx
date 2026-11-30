import type { ReactNode } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { radius, space, usePalette, useReducedMotion, type Palette } from '../theme';
import { T } from './kit';
import { OnbChip, OnbIcon, OnbRow, OnbSurface, OnbTile, rise, stamp, useCycle, useOnce, useSwing } from './onboard';

type V = Animated.Value;
const clamp = 'clamp' as const;
const at = (v: V, input: number[], output: number[]) => v.interpolate({ inputRange: input, outputRange: output, extrapolate: clamp });
const atS = (v: V, input: number[], output: string[]) => v.interpolate({ inputRange: input, outputRange: output, extrapolate: clamp });

function Kv({ k, v, total }: { k: string; v: string; total?: boolean }) {
  return (
    <View style={st.kv}>
      <T v={total ? 'subStrong' : 'label'} c={total ? 'ink' : 'ink3'} style={!total && st.regular}>
        {k}
      </T>
      <T v={total ? 'figure' : 'label'} style={!total && st.regular}>
        {v}
      </T>
    </View>
  );
}

function CardHead({ icon, label, color }: { icon: 'doc' | 'done'; label: string; color: string }) {
  return (
    <View style={st.cardHead}>
      <OnbIcon kind={icon} color={color} />
      <T v="subStrong" style={st.semi}>
        {label}
      </T>
    </View>
  );
}

export function TalkArt({ active }: { active: boolean }) {
  const p = usePalette();
  const reduce = useReducedMotion();
  const t = useCycle(active, reduce, 8000, 0.3);
  const bubble = { opacity: at(t, [0, 0.06, 0.94, 1], [0, 1, 1, 0]), transform: [{ translateY: at(t, [0, 0.06], [12, 0]) }] };
  const pend = {
    opacity: at(t, [0, 0.12, 0.2, 0.6, 0.66], [0, 0, 1, 1, 0]),
    transform: [{ translateY: at(t, [0.12, 0.2], [20, 0]) }, { scale: at(t, [0.12, 0.2], [0.97, 1]) }],
  };
  const done = { opacity: at(t, [0, 0.62, 0.68, 0.94, 1], [0, 0, 1, 1, 0]), transform: [{ scale: at(t, [0.62, 0.68], [0.98, 1]) }] };
  const tapS = { opacity: at(t, [0, 0.36, 0.4, 0.46], [0, 0, 0.35, 0]), transform: [{ scale: at(t, [0.36, 0.4, 0.46], [0.4, 1, 1.4]) }] };
  const face = { opacity: at(t, [0, 0.42, 0.46, 0.58, 0.62], [0, 0, 1, 1, 0]), transform: [{ scale: at(t, [0.42, 0.46, 0.58, 0.62], [0.9, 1, 1, 0.96]) }] };
  return (
    <View style={st.stack} accessible accessibilityLabel="동네마트에 32만원 발급해 달라고 말하면, 폰에서 확인하고 승인해 발급해요">
      <Animated.View style={[st.bubbleWrap, bubble]}>
        <OnbSurface style={st.bubble}>
          <T v="sub">동네마트에 32만원 발급해 줘</T>
        </OnbSurface>
      </Animated.View>
      <View>
        <Animated.View style={pend}>
          <OnbSurface style={st.card}>
            <CardHead icon="doc" label="동네마트 세금계산서" color={p.accent} />
            <Kv k="공급가액" v="320,000원" />
            <Kv k="부가세" v="32,000원" />
            <Kv k="합계" v="352,000원" total />
            <View style={[st.approve, { backgroundColor: p.accent }]}>
              <T v="buttonSm" style={{ color: p.onAccent }}>
                승인하고 발급
              </T>
              <Animated.View style={[st.tap, { backgroundColor: p.onAccent }, tapS]} />
            </View>
          </OnbSurface>
        </Animated.View>
        <Animated.View style={[st.over, done]}>
          <OnbSurface style={st.card}>
            <CardHead icon="done" label="발급 완료" color={p.ink2} />
            <Kv k="동네마트" v="11월 30일" />
            <Kv k="합계" v="352,000원" total />
            <Kv k="메일" v="보냄" />
          </OnbSurface>
        </Animated.View>
        <Animated.View pointerEvents="none" style={[st.faceWrap, face]}>
          <View style={[st.face, { backgroundColor: p.overlay, shadowColor: p.camera }]}>
            <OnbIcon kind="faceid" color={p.ink} size={56} width={1.6} />
          </View>
        </Animated.View>
      </View>
    </View>
  );
}

const MONTHS: Array<[string, number, number]> = [
  ['6월', 52, 28],
  ['7월', 62, 36],
  ['8월', 56, 32],
  ['9월', 70, 42],
  ['10월', 72, 44],
  ['11월', 84, 40],
];

export function MoneyArt({ active }: { active: boolean }) {
  const p = usePalette();
  const reduce = useReducedMotion();
  const grow = useOnce(active, reduce, 1500, 300);
  const r1 = useOnce(active, reduce, 600, 1050);
  const r2 = useOnce(active, reduce, 600, 1250);
  return (
    <View style={st.stackTight} accessible accessibilityLabel="11월 매출 1,240만원, 받을 돈 420만원. 영수증도 찍어서 남겨요">
      <OnbSurface style={[st.card, st.gap12]}>
        <View>
          <T v="label" c="ink2" style={st.regular}>
            11월 매출
          </T>
          <T v="heading" style={st.tnum}>
            1,240만원
          </T>
        </View>
        <View style={st.bars}>
          {MONTHS.map(([m, sale, buy], i) => {
            const last = i === MONTHS.length - 1;
            const s0 = i * 0.08;
            return (
              <View key={m} style={st.month}>
                <View style={st.pair}>
                  <Bar h={sale} c={last ? p.dataSale : p.dataSaleMuted} g={at(grow, [s0, s0 + 0.4], [0.001, 1])} />
                  <Bar h={buy} c={last ? p.dataBuy : p.dataBuyMuted} g={at(grow, [s0 + 0.03, s0 + 0.43], [0.001, 1])} />
                </View>
                <T v="meta" c={last ? 'ink' : 'ink2'} style={last ? st.semi : undefined}>
                  {m}
                </T>
              </View>
            );
          })}
        </View>
      </OnbSurface>
      <OnbRow style={rise(r1)} icon="card" tone="accent" title="받을 돈" sub="3곳에서 안 들어왔어요" side={<T v="figure" style={st.bold}>420만원</T>} />
      <OnbRow style={rise(r2)} icon="camera" title="영수증 찍어 남기기" />
    </View>
  );
}

function Bar({ h, c, g }: { h: number; c: string; g: Animated.AnimatedInterpolation<number> }) {
  return <Animated.View style={[st.bar, { height: h, backgroundColor: c, transform: [{ scaleY: g }] }]} />;
}

const DOCS: Array<[string, string]> = [
  ['납세증명서', '11월 12일'],
  ['동네마트 세금계산서', '11월 8일'],
];

export function DocsArt({ active }: { active: boolean }) {
  const p = usePalette();
  const reduce = useReducedMotion();
  const t = useCycle(active, reduce, 6000, 0.5);
  const note = { opacity: at(t, [0, 0.08, 0.16, 0.84, 0.92], [0, 0, 1, 1, 0]), transform: [{ translateY: at(t, [0.08, 0.16, 0.84, 0.92], [-24, 0, 0, -24]) }] };
  const fresh = { opacity: at(t, [0, 0.2, 0.3], [0, 0, 1]), transform: [{ translateY: at(t, [0.2, 0.3], [-8, 0]) }] };
  const glow = { opacity: at(t, [0, 0.2, 0.3, 0.8, 0.92], [0, 0, 1, 1, 0]) };
  return (
    <View style={st.fill} accessible accessibilityLabel="사업자등록증명이 문서함에 들어왔다는 알림">
      <Animated.View style={[st.note, { backgroundColor: p.overlay, shadowColor: p.camera }, note]}>
        <OnbTile kind="mark" tone="ink" size={32} />
        <View style={st.grow}>
          <T v="label" style={st.semi}>
            사업자등록증명이 왔어요
          </T>
          <T v="label" c="ink2" style={st.regular}>
            문서함에 넣어 뒀어요
          </T>
        </View>
      </Animated.View>
      <OnbSurface style={st.list}>
        <T v="strong" style={st.listTitle}>
          문서함
        </T>
        <Animated.View style={[st.li, fresh]}>
          <Animated.View style={[StyleSheet.absoluteFill, st.liGlow, { backgroundColor: p.accentSoft }, glow]} />
          <OnbIcon kind="doc" color={p.ink2} />
          <View>
            <T v="label" style={st.semi}>
              사업자등록증명
            </T>
            <T v="meta" c="ink3">
              11월 30일
            </T>
          </View>
        </Animated.View>
        {DOCS.map(([n, d]) => (
          <View key={n} style={st.li}>
            <OnbIcon kind="doc" color={p.ink2} />
            <View>
              <T v="label" style={st.regular}>
                {n}
              </T>
              <T v="meta" c="ink3">
                {d}
              </T>
            </View>
          </View>
        ))}
      </OnbSurface>
    </View>
  );
}

export function SafeArt({ active }: { active: boolean }) {
  const p = usePalette();
  const reduce = useReducedMotion();
  const lock = useOnce(active, reduce, 600, 200);
  const r = [useOnce(active, reduce, 550, 450), useOnce(active, reduce, 550, 700), useOnce(active, reduce, 550, 950)];
  return (
    <View style={st.stackWide}>
      <Animated.View style={[st.lock, { backgroundColor: p.ink }, stamp(lock)]}>
        <Svg width={32} height={38} viewBox="0 0 44 52">
          <Path d="M10 24V16a12 12 0 0 1 24 0v8" fill="none" stroke={p.canvas} strokeWidth={5} />
          <Rect x={4} y={22} width={36} height={28} rx={8} fill={p.canvas} />
          <Rect x={19.5} y={30} width={5} height={11} rx={2.5} fill={p.ink} />
        </Svg>
      </Animated.View>
      <View style={st.stackTight}>
        <OnbRow style={rise(r[0]!)} icon="pc" tone="accent" title="홈택스 비밀번호와 인증서" sub="내 PC에만 있어요" />
        <OnbRow style={rise(r[1]!)} icon="lock" title="폰과 PC 사이는 잠가서" sub="중간 서버도 열어 볼 수 없어요" />
        <OnbRow style={rise(r[2]!)} icon="faceid" title="발급 승인은 매번 Face ID로" sub="승인 전에 내용을 다시 보여 줘요" />
      </View>
    </View>
  );
}

export function KeyArt({ active, bio = 'Face ID', note }: { active: boolean; bio?: string; note?: ReactNode }) {
  const p = usePalette();
  const reduce = useReducedMotion();
  const ring = useCycle(active, reduce, 2600, 0.5);
  const sweep = useSwing(active, reduce, 2600);
  const chip = useOnce(active, reduce, 550, 600);
  return (
    <View style={st.stackKey} accessible accessibilityLabel={`${bio}로 확인하는 열쇠. 이 폰 밖으로 나가지 않아요`}>
      <View style={[st.scan, { backgroundColor: p.canvas, borderColor: p.line }]}>
        <Animated.View style={[st.scanRing, { borderColor: p.accent, opacity: at(ring, [0, 1], [0.9, 0]), transform: [{ scale: at(ring, [0, 1], [0.92, 1.08]) }] }]} />
        <OnbIcon kind="faceid" color={p.ink} size={92} width={1.3} />
        <Animated.View style={[st.sweep, { backgroundColor: p.accent, shadowColor: p.accent, transform: [{ translateY: at(sweep, [0, 1], [-52, 50]) }] }]} />
      </View>
      <OnbChip style={rise(chip)} icon="key" label="이 폰 밖으로 나가지 않아요" />
      {note}
    </View>
  );
}

const QR = 'M0 0h7v7H0zM2 2v3h3V2zM14 0h7v7h-7zm2 2v3h3V2zM0 14h7v7H0zm2 2v3h3v-3zM9 0h2v2H9zm0 3h3v2H9zm1 3h2v3h-2zM8 9h2v2H8zm4 0h3v2h-3zm4 0h2v3h-2zm-7 3h2v2H9zm4 1h2v2h-2zm3 2h3v2h-3zm-6 2h3v2h-3zm9 1h2v3h-2zM0 9h2v2H0zm3 0h3v2H3zM14 18h2v3h-2z';

export function PairArt({ active, camera, note }: { active: boolean; camera?: ReactNode; note?: ReactNode }) {
  const p = usePalette();
  const reduce = useReducedMotion();
  const s = useSwing(active, reduce, 4000);
  const chip = useOnce(active, reduce, 550, 300);
  const corner = { transform: [{ scale: at(s, [0, 1], [1.08, 1]) }] };
  return (
    <View style={st.stackPair}>
      <View style={[st.finder, { backgroundColor: camera ? p.camera : p.ink }]}>
        {camera ?? (
          <Animated.View style={[st.qr, { backgroundColor: p.canvas, transform: [{ scale: at(s, [0, 1], [0.86, 1]) }, { rotate: atS(s, [0, 1], ['-4deg', '0deg']) }] }]}>
            <Svg width={100} height={100} viewBox="0 0 21 21">
              <Path d={QR} fill={p.ink} />
            </Svg>
          </Animated.View>
        )}
        {(['tl', 'tr', 'bl', 'br'] as const).map((c) => (
          <Animated.View key={c} pointerEvents="none" style={[st.corner, st[c], { borderColor: camera ? p.onCamera : p.onInk }, corner]} />
        ))}
      </View>
      {note ?? <OnbChip style={rise(chip)} icon="pc" label="PC 설정, 기기 연결에서도 열려요" />}
    </View>
  );
}

export function LinkedArt({ active, pcName }: { active: boolean; pcName: string }) {
  const p = usePalette();
  const reduce = useReducedMotion();
  const flow = useCycle(active, reduce, 1600, 0.5);
  const ok = useOnce(active, reduce, 600, 500);
  return (
    <View style={st.link} accessible accessibilityLabel={`${pcName}와 이 폰이 연결됐어요`}>
      <Device kind="pc" name={pcName} sub="PC" p={p} />
      <View style={[st.wire, { backgroundColor: p.line }]}>
        <Animated.View style={[st.flow, { backgroundColor: p.accent, transform: [{ translateX: at(flow, [0, 1], [-24, 60]) }] }]} />
      </View>
      <Device kind="phone" name="이 폰" sub="iPhone" p={p} />
      <Animated.View style={[st.ok, { backgroundColor: p.ink }, stamp(ok)]}>
        <Svg width={18} height={18} viewBox="0 0 24 24">
          <Path d="M6.5 12.5l3.6 3.6L17.5 8.7" fill="none" stroke={p.canvas} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      </Animated.View>
    </View>
  );
}

function Device({ kind, name, sub, p }: { kind: 'pc' | 'phone'; name: string; sub: string; p: Palette }) {
  return (
    <View style={st.dev}>
      <View style={[st.devBox, { backgroundColor: p.canvas, borderColor: p.line }]}>
        <OnbIcon kind={kind} color={p.ink} size={40} width={1.3} />
      </View>
      <T v="label" center style={st.semi} lines={2}>
        {name}
      </T>
      <T v="meta" c="ink3" center style={st.devSub}>
        {sub}
      </T>
    </View>
  );
}

const CORNER = 34;
const st = StyleSheet.create({
  fill: { flex: 1 },
  grow: { flex: 1 },
  regular: { fontWeight: '400' },
  semi: { fontWeight: '600' },
  bold: { fontWeight: '700' },
  tnum: { fontVariant: ['tabular-nums'] },
  stack: { gap: space.s3 },
  stackTight: { gap: space.s2 + 2 },
  stackWide: { gap: space.s4 + 2 },
  stackKey: { gap: space.s6, alignItems: 'center' },
  stackPair: { gap: space.s5, alignItems: 'center' },
  bubbleWrap: { alignSelf: 'flex-end' },
  bubble: { paddingHorizontal: space.s4, paddingVertical: space.s2 + 2, borderRadius: radius.xl },
  card: { padding: space.s4, gap: space.s2 + 2 },
  gap12: { gap: space.s3 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: space.s2 },
  kv: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  approve: { height: 46, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  tap: { position: 'absolute', width: 44, height: 44, borderRadius: radius.full },
  over: { position: 'absolute', top: 0, left: 0, right: 0 },
  faceWrap: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, alignItems: 'center', justifyContent: 'center' },
  face: { width: 110, height: 110, borderRadius: radius.xl, alignItems: 'center', justifyContent: 'center', shadowOpacity: 0.12, shadowRadius: 16, shadowOffset: { width: 0, height: 12 }, elevation: 8 },
  bars: { height: 108, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  month: { flex: 1, alignItems: 'center', gap: 6 },
  pair: { flexDirection: 'row', alignItems: 'flex-end', gap: 3, height: 86 },
  bar: { width: 10, borderTopLeftRadius: radius.xs, borderTopRightRadius: radius.xs, transformOrigin: 'bottom' },
  note: { position: 'absolute', zIndex: 3, top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', gap: space.s3 - 2, paddingVertical: space.s3, paddingHorizontal: space.s3 + 2, borderRadius: radius.xl, shadowOpacity: 0.1, shadowRadius: 15, shadowOffset: { width: 0, height: 10 }, elevation: 6 },
  list: { marginTop: 64, padding: space.s3 - 2, gap: 2, borderRadius: radius.xl },
  listTitle: { fontWeight: '700', paddingHorizontal: space.s2, paddingTop: space.s1 + 2, paddingBottom: space.s2 },
  li: { flexDirection: 'row', alignItems: 'center', gap: space.s3, paddingVertical: space.s3 - 2, paddingHorizontal: space.s2, borderRadius: radius.md, overflow: 'hidden' },
  liGlow: { borderRadius: radius.md },
  lock: { alignSelf: 'center', width: 72, height: 72, borderRadius: radius.xl, alignItems: 'center', justifyContent: 'center' },
  scan: { width: 180, height: 180, borderRadius: radius.xl * 2, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  scanRing: { position: 'absolute', top: -10, left: -10, right: -10, bottom: -10, borderRadius: radius.xl * 2 + 8, borderWidth: 2 },
  sweep: { position: 'absolute', left: 34, right: 34, height: 2, borderRadius: radius.full, shadowOpacity: 1, shadowRadius: 6, shadowOffset: { width: 0, height: 0 } },
  finder: { width: 230, height: 230, borderRadius: radius.xl + 6, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  qr: { width: 120, height: 120, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  corner: { position: 'absolute', width: CORNER, height: CORNER },
  tl: { top: 24, left: 24, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: radius.md },
  tr: { top: 24, right: 24, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: radius.md },
  bl: { bottom: 24, left: 24, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: radius.md },
  br: { bottom: 24, right: 24, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: radius.md },
  link: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  dev: { width: 112, alignItems: 'center', gap: space.s2 + 2 },
  devBox: { width: 88, height: 88, borderRadius: radius.xl + 4, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  devSub: { marginTop: -space.s2 },
  wire: { width: 60, height: 4, marginBottom: 52, borderRadius: radius.full, overflow: 'hidden' },
  flow: { width: 24, height: 4, borderRadius: radius.full },
  ok: { position: 'absolute', top: '50%', left: '50%', width: 36, height: 36, marginTop: -46, marginLeft: -18, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center' },
});
