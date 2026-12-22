import { createContext, useEffect, useRef, type ComponentRef, type RefObject } from 'react';
import { Keyboard, TextInput, type View } from 'react-native';
import { space } from '../theme';

const LABEL_ROOM = space.s7;

/** 카드 안 칸이 눌리거나 글자가 바뀌었다고 목록에 알린다. */
export const FieldTouched = createContext<() => void>(() => undefined);

export function useFieldInView({ frame, top, bottom, skip, at, scrollTo }: {
  frame: RefObject<ComponentRef<typeof View> | null>;
  top: number;
  bottom: number;
  skip: RefObject<unknown>;
  /** 뒤집힌 목록의 위치: 맨 아래가 0이고 위로 갈수록 커진다. */
  at: () => number;
  scrollTo: (y: number, animated: boolean) => void;
}) {
  const readingElsewhere = useRef(false);
  /** 칸을 보이려고 옮기기 전 자리. 자판이 내려가면 여기로 돌아와 금액 아래 합계와 단추가 다시 보인다. */
  const before = useRef<number | null>(null);
  const scrollUpBy = (px: number, animated: boolean) => {
    before.current ??= at();
    scrollTo(at() + px, animated);
  };
  const back = () => {
    if (before.current !== null) scrollTo(before.current, true);
    before.current = null;
  };
  const reveal = (animated: boolean) => {
    const field = TextInput.State.currentlyFocusedInput();
    if (!field || field === skip.current || readingElsewhere.current) return;
    frame.current?.measureInWindow((_x, frameY, _w, frameH) =>
      field.measureInWindow((_fx, fieldY, _fw, fieldH) => {
        // 자판이 오르는 동안 목록은 줄지 않고 화면 위로 밀려 있다. 줄어든 뒤 onLayout에서 다시 맞춘다.
        if (frameY < 0) return;
        const above = frameY + top + LABEL_ROOM - fieldY;
        const below = fieldY + fieldH + space.s3 - (frameY + frameH - bottom);
        if (above > 0) scrollUpBy(above, animated);
        else if (below > 0) scrollUpBy(-Math.min(below, -above), animated);
      }),
    );
  };
  const latest = useRef(reveal);
  latest.current = reveal;
  const latestBack = useRef(back);
  latestBack.current = back;
  const later = useRef(() => void requestAnimationFrame(() => latest.current(true))).current;
  const touched = useRef(() => {
    readingElsewhere.current = false;
    later();
  }).current;
  const moved = useRef(() => {
    readingElsewhere.current = true;
    before.current = null;
  }).current;
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', later);
    const hidden = Keyboard.addListener('keyboardDidHide', () => latestBack.current());
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, [later]);
  return { reveal, later, touched, moved };
}
