import { useEffect, useRef, type ComponentRef, type RefObject } from 'react';
import { Keyboard, TextInput, type View } from 'react-native';
import { FocusedInputEvents } from 'react-native-keyboard-controller';
import { space } from '../theme';

const LABEL_ROOM = space.s7;

export function useFieldInView({ frame, top, bottom, skip, scrollUpBy }: {
  frame: RefObject<ComponentRef<typeof View> | null>;
  top: number;
  bottom: number;
  skip: RefObject<unknown>;
  scrollUpBy: (px: number, animated: boolean) => void;
}) {
  const reveal = (animated: boolean) => {
    const field = TextInput.State.currentlyFocusedInput();
    if (!field || field === skip.current) return;
    frame.current?.measureInWindow((_x, frameY, _w, frameH) =>
      field.measureInWindow((_fx, fieldY, _fw, fieldH) => {
        const above = frameY + top + LABEL_ROOM - fieldY;
        const below = fieldY + fieldH + space.s3 - (frameY + frameH - bottom);
        if (above > 0) scrollUpBy(above, animated);
        else if (below > 0) scrollUpBy(-Math.min(below, -above), animated);
      }),
    );
  };
  const latest = useRef(reveal);
  latest.current = reveal;
  useEffect(() => {
    const later = () => void requestAnimationFrame(() => latest.current(true));
    const shown = Keyboard.addListener('keyboardDidShow', later);
    const moved = FocusedInputEvents.addListener('focusDidSet', later);
    return () => {
      shown.remove();
      moved.remove();
    };
  }, []);
  return reveal;
}
