import { createContext, useContext, useEffect, useState } from 'react';
import { AccessibilityInfo, useColorScheme, useWindowDimensions, type TextStyle } from 'react-native';

const light = {
  canvas: '#FCFCFC',
  tint: '#F3F4F5',
  sunken: '#E9EAEB',
  overlay: '#FFFFFF',
  /** 시트(overlay) 위의 채움 면. 어두운 모드에서는 시트 면과 같은 색이라 한 단계 밝힌다. */
  raisedTint: '#F3F4F5',
  line: '#ECEDEE',
  lineStrong: '#8F9296',
  ink: '#111112',
  ink2: '#4B4D4F',
  ink3: '#686A6E',
  ink4: '#A1A4A8',
  onInk: '#FFFFFF',
  accent: '#0064D4',
  accentSoft: '#EBF3FD',
  onAccent: '#FFFFFF',
  /** 켠 스위치. iOS는 손잡이를 늘 흰색으로 그려, 어두운 모드의 ink(거의 흰색) 위에서는 보이지 않는다. */
  switchOn: '#111112',
  attention: '#8A5A0B',
  attentionSoft: '#FBF3E4',
  late: '#C8281C',
  /** 취소 아이콘(동그라미 X)에만 쓴다(v3.0 확정 기준). 글자, 면, 단추에는 쓰지 않는다. */
  danger: '#D92D20',
  scrim: '#11111233',
  dim: '#11111280',
  bubbleMe: '#CBE5FF',
  onBubbleMe: '#111112',
  bubbleThem: '#E9EAEB',
  stamp: '#00040996',
  typingDot: '#0007115E',
  typingDotDim: '#00071118',
  camera: '#000000',
  onCamera: '#FFFFFF',
  cameraVeil: '#00000099',
  /** 리포트 차트의 매출(파랑)과 매입(빨강). 차트 안에서만 쓴다(tex tokens.json data-*, 대표 승인 2026-11-28) */
  dataSale: '#0064D4',
  dataSaleMuted: '#8DB8EC',
  dataSaleSoft: '#E3EEFB',
  dataBuy: '#E5484D',
  dataBuyMuted: '#F3A3A5',
  dataBuySoft: '#FDECEC',
};
const dark: typeof light = {
  canvas: '#181819',
  tint: '#232425',
  sunken: '#2E2F31',
  overlay: '#232425',
  raisedTint: '#2E2F31',
  line: '#2A2B2D',
  lineStrong: '#76797D',
  ink: '#F3F4F5',
  ink2: '#C4C6C9',
  ink3: '#989B9E',
  ink4: '#5C5E61',
  onInk: '#111112',
  accent: '#4B93FF',
  accentSoft: '#17263D',
  onAccent: '#0B1226',
  switchOn: '#4B93FF',
  attention: '#E0AE55',
  attentionSoft: '#2E2410',
  late: '#FF6B5E',
  danger: '#FF6B5E',
  scrim: '#00000080',
  dim: '#000000B8',
  bubbleMe: '#0074E8',
  onBubbleMe: '#FFFFFF',
  bubbleThem: '#1F1F20',
  stamp: '#F2F7FF87',
  typingDot: '#F2F7FF5E',
  typingDotDim: '#F2F7FF18',
  camera: '#000000',
  onCamera: '#FFFFFF',
  cameraVeil: '#00000099',
  dataSale: '#4B93FF',
  dataSaleMuted: '#3D6FBF',
  dataSaleSoft: '#24426E',
  dataBuy: '#FF6B6F',
  dataBuyMuted: '#B44A4E',
  dataBuySoft: '#5C2C2F',
};
export type Palette = typeof light;
export type Ink = 'ink' | 'ink2' | 'ink3' | 'ink4' | 'onInk' | 'accent' | 'attention' | 'late' | 'onCamera';

export const space = { s0: 2, s1: 4, s2: 8, s3: 12, s4: 16, s6: 24, s7: 32, s8: 48 } as const;
export const radius = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, full: 9999 } as const;
export const size = { hit: 44, row: 52, button: 52, buttonSm: 44, header: 48 } as const;

const tnum = ['tabular-nums' as const];
export const type = {
  title: { fontSize: 17, lineHeight: 24, fontWeight: '600' as const },
  body: { fontSize: 17, lineHeight: 24, fontWeight: '400' as const },
  strong: { fontSize: 17, lineHeight: 24, fontWeight: '600' as const },
  figure: { fontSize: 17, lineHeight: 24, fontWeight: '600' as const, fontVariant: tnum },
  value: { fontSize: 17, lineHeight: 24, fontWeight: '400' as const, fontVariant: tnum },
  sub: { fontSize: 15, lineHeight: 22, fontWeight: '400' as const },
  subStrong: { fontSize: 15, lineHeight: 22, fontWeight: '600' as const },
  /** 카드 값 줄의 값(15, 숫자 폭 고정)과 합계(굵게). */
  subValue: { fontSize: 15, lineHeight: 22, fontWeight: '400' as const, fontVariant: tnum },
  subFigure: { fontSize: 15, lineHeight: 22, fontWeight: '600' as const, fontVariant: tnum },
  label: { fontSize: 15, lineHeight: 22, fontWeight: '400' as const },
  meta: { fontSize: 15, lineHeight: 22, fontWeight: '400' as const, fontVariant: tnum },
  button: { fontSize: 17, lineHeight: 24, fontWeight: '600' as const },
  /** 카드 안 작은 단추(44)의 주 단추 글. 보조 단추는 subStrong. */
  buttonSm: { fontSize: 15, lineHeight: 22, fontWeight: '600' as const },
  /** 자세히 화면 맨 위 이름(거래처 이름 등). 큰 글씨는 이것과 큰 금액, 리포트의 달, 시트의 묻는 말, 페어링 6자리뿐이다. */
  heading: { fontSize: 28, lineHeight: 36, fontWeight: '700' as const, letterSpacing: -0.56 },
  hero: { fontSize: 28, lineHeight: 36, fontWeight: '700' as const, letterSpacing: -0.56 },
  /** 리포트 맨 위 달(‹ 11월 ›, 기준판 .ph .rp-month > .t). */
  month: { fontSize: 22, lineHeight: 30, fontWeight: '700' as const, fontVariant: tnum, letterSpacing: -0.22 },
  /** 시트에서 한 단계씩 묻는 말과 그 답(밑줄 칸). */
  ask: { fontSize: 22, lineHeight: 30, fontWeight: '700' as const, letterSpacing: -0.22 },
  askValue: { fontSize: 22, lineHeight: 30, fontWeight: '700' as const, fontVariant: tnum, letterSpacing: -0.22 },
  sas: { fontSize: 40, lineHeight: 48, fontWeight: '600' as const, fontVariant: tnum, letterSpacing: 8 },
};
export type TypeName = keyof typeof type;

/** 한 줄 입력칸의 글. iOS는 입력칸 글의 줄 높이를 가운데로 맞추지 않아(RCTApplyBaselineOffset은 Text만), 줄 높이를 주면 글이 아래로 처진다. */
export const oneLine = ({ lineHeight: _, ...t }: TextStyle): TextStyle => t;

export const MAX_FONT_SCALE = 1.6;
export const textScale = { web: 1 };
export type TextSize = 'small' | 'medium' | 'large';
export const TEXT_SIZE_FACTOR: Record<TextSize, number> = { small: 0.88, medium: 1, large: 1.15 };
export const TextSizeContext = createContext<number>(1);
export const TextCapContext = createContext<number | null>(null);
export const LARGE_TEXT = 1.3;

/** 지금 글이 기본의 몇 배로 그려지는지(아이폰 글자 크기 × 앱 글자 크기). */
export function useDrawnScale(): number {
  const { fontScale } = useWindowDimensions();
  return Math.min(fontScale, MAX_FONT_SCALE) * useContext(TextSizeContext);
}

export const motion = { fast: 120, base: 160, slow: 220, pulse: 2400 } as const;

export function usePalette(): Palette {
  return useColorScheme() === 'dark' ? dark : light;
}

let reduceMotion = false;
AccessibilityInfo.isReduceMotionEnabled().then((v) => (reduceMotion = v), () => {});
AccessibilityInfo.addEventListener('reduceMotionChanged', (v) => (reduceMotion = v));

export function useReducedMotion(): boolean {
  const [r, setR] = useState(reduceMotion);
  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => live && setR(v), () => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setR);
    return () => {
      live = false;
      sub.remove();
    };
  }, []);
  return r;
}
