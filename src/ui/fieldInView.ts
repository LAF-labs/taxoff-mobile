import { createContext, useEffect, useRef, type ComponentRef, type RefObject } from 'react';
import { Keyboard, TextInput, type View } from 'react-native';
import { space } from '../theme';

const LABEL_ROOM = space.s7;

/** 카드 안 칸이 눌리거나 글자가 바뀌었다고 목록에 알린다. */
export const FieldTouched = createContext<() => void>(() => undefined);

export function useFieldInView({ frame, top, bottom, skip, scrollUpBy }: {
  frame: RefObject<ComponentRef<typeof View> | null>;
  top: number;
  bottom: number;
  skip: RefObject<unknown>;
  scrollUpBy: (px: number, animated: boolean) => void;
}) {
  const readingElsewhere = useRef(false);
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
  const later = useRef(() => void requestAnimationFrame(() => latest.current(true))).current;
  const touched = useRef(() => {
    readingElsewhere.current = false;
    later();
  }).current;
  const dragged = useRef(() => {
    readingElsewhere.current = true;
  }).current;
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', later);
    return () => shown.remove();
  }, [later]);
  return { reveal, later, touched, dragged };
}
