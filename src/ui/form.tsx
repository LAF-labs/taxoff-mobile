import { forwardRef, useRef, useState, type ComponentRef } from 'react';
import { Image, Platform, Pressable, StyleSheet, Switch, TextInput, View, type KeyboardTypeOptions, type TextInputProps } from 'react-native';
import { MAX_FONT_SCALE, oneLine, radius, space, type, usePalette } from '../theme';
import { Glyph } from './glyph';
import { Check, T } from './kit';

const noOutline = { outlineStyle: 'none' } as object;

/**
 * 입력 칸의 면(2026-11-24 대표 승인 캔버스). 누른 칸은 어디서나 같다: 파란 테두리 없이 흰 면, 옅은 회색 선, 뒤 그림자, 커서(docs/design.md v3.0).
 * 그림자 색은 늘 둔다. React Native는 shadowColor가 생기거나 없어지면 안의 TextInput을 다른 네이티브 부모로 옮기고, iOS에서 포커스가 풀린다.
 */
export function useFieldFace(focus: boolean, rest: 'tint' | 'canvas' = 'tint') {
  const p = usePalette();
  const shadow = { shadowColor: p.ink, shadowRadius: 7, shadowOffset: { width: 0, height: 4 } };
  return focus
    ? { ...shadow, backgroundColor: p.overlay, borderColor: p.ink4, shadowOpacity: 0.12, elevation: 3 }
    : { ...shadow, backgroundColor: p[rest], borderColor: 'transparent', shadowOpacity: 0, elevation: 0 };
}

type Input = ComponentRef<typeof TextInput>;

/** 찾기 칸(기준판 ph-search, 문서함과 같은 부품): 높이 44, 모서리 12, 돋보기, 글이 있으면 지우기 단추. */
export const SearchField = forwardRef<Input, { value: string; onChange: (v: string) => void; placeholder: string; label: string; testID?: string; autoFocus?: boolean }>(function SearchField(
  { value, onChange, placeholder, label, testID, autoFocus },
  ref,
) {
  const p = usePalette();
  const [focus, setFocus] = useState(false);
  const face = useFieldFace(focus);
  return (
    <View style={[st.search, face]}>
      <Glyph kind="search" color={p.ink3} />
      <TextInput
        ref={ref}
        testID={testID}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={p.ink3}
        accessibilityLabel={label}
        maxFontSizeMultiplier={MAX_FONT_SCALE}
        returnKeyType="search"
        autoCorrect={false}
        autoFocus={autoFocus}
        onFocus={() => setFocus(true)}
        onBlur={() => setFocus(false)}
        selectionColor={p.accent}
        style={[oneLine(type.body), st.searchText, { color: p.ink }, noOutline]}
      />
      {value !== '' && (
        <Pressable testID={testID ? `${testID}-clear` : undefined} onPress={() => onChange('')} hitSlop={11} accessibilityRole="button" accessibilityLabel="지우기" style={[st.clear, { backgroundColor: p.ink4 }]}>
          <Glyph kind="close" color={p.canvas} size={10} />
        </Pressable>
      )}
    </View>
  );
});

/** 고치기 화면의 칸: 라벨 위, 테두리 없는 채움 칸(높이 52). 바꿀 수 없는 칸은 흐린 글과 자물쇠. */
export function FormField({
  label, value, onChange, placeholder, locked, keyboardType, autoCapitalize = 'none', maxLength, testID, returnKeyType, onSubmit, onLeave, bad,
}: {
  label: string; value: string; onChange?: (v: string) => void; placeholder?: string; locked?: boolean; keyboardType?: KeyboardTypeOptions;
  autoCapitalize?: TextInputProps['autoCapitalize']; maxLength?: number; testID?: string; returnKeyType?: TextInputProps['returnKeyType']; onSubmit?: () => void; onLeave?: () => void;
  /** 틀린 이유. 아래 칸을 밀지 않게 라벨 줄 오른쪽에 둔다. */
  bad?: string;
}) {
  const p = usePalette();
  const [focus, setFocus] = useState(false);
  const face = useFieldFace(focus);
  return (
    <View style={st.field}>
      <View style={st.labelRow}>
        <T v="label" c="ink3">
          {label}
        </T>
        {bad && (
          <T v="label" c="attention" testID={testID && `${testID}-bad`}>
            {bad}
          </T>
        )}
      </View>
      {locked ? (
        <View testID={testID} style={[st.box, { backgroundColor: p.tint, borderColor: 'transparent' }]} accessible accessibilityLabel={`${label} ${value}, 바꿀 수 없어요`}>
          <T v="value" c="ink3" lines={1} style={{ flex: 1 }}>
            {value}
          </T>
          <Glyph kind="lock" color={p.ink4} size={16} />
        </View>
      ) : (
        <View style={[st.box, face]}>
          <TextInput
            testID={testID}
            value={value}
            onChangeText={onChange}
            placeholder={placeholder}
            placeholderTextColor={p.ink3}
            accessibilityLabel={label}
            maxFontSizeMultiplier={MAX_FONT_SCALE}
            keyboardType={keyboardType}
            autoCapitalize={autoCapitalize}
            autoCorrect={false}
            maxLength={maxLength}
            returnKeyType={returnKeyType}
            onSubmitEditing={onSubmit}
            onFocus={() => setFocus(true)}
            onBlur={() => {
              setFocus(false);
              onLeave?.();
            }}
            selectionColor={p.accent}
            style={[oneLine(type.body), st.boxText, { color: p.ink }, noOutline]}
          />
        </View>
      )}
    </View>
  );
}

/** 시트 안 한 단계 입력: 묻는 말(22/700), 밑줄 하나에 크게 쓴 값, 틀리면 황토 밑줄과 한 줄. */
export const BigInput = forwardRef<
  Input,
  {
    label: string; value: string; onChange: (v: string) => void; placeholder?: string; bad?: string | null; pad?: boolean; maxLength?: number; onSubmit?: () => void; testID?: string;
    /** pad보다 앞선다(전화번호 phone-pad 등). */
    keyboardType?: KeyboardTypeOptions;
    autoComplete?: TextInputProps['autoComplete'];
    /** 다음 단계가 있으면 'next'. */
    returnKey?: 'done' | 'next';
  }
>(function BigInput({ label, value, onChange, placeholder, bad, pad, maxLength, onSubmit, testID, keyboardType, autoComplete, returnKey }, ref) {
  const p = usePalette();
  return (
    <View style={st.big}>
      <T v="ask" role="header">
        {label}
      </T>
      <View style={[st.under, { borderColor: bad ? p.attention : p.ink }]}>
        <TextInput
          ref={ref}
          testID={testID}
          value={value}
          onChangeText={onChange}
          placeholder={placeholder}
          placeholderTextColor={p.ink4}
          accessibilityLabel={label}
          accessibilityHint={bad ?? undefined}
          maxFontSizeMultiplier={MAX_FONT_SCALE}
          keyboardType={keyboardType ?? (pad ? 'number-pad' : 'default')}
          returnKeyType={returnKey ?? (pad ? undefined : 'done')}
          autoComplete={autoComplete}
          autoCorrect={false}
          maxLength={maxLength}
          onSubmitEditing={onSubmit}
          selectionColor={p.accent}
          style={[oneLine(type.askValue), st.underText, { color: p.ink }, noOutline]}
        />
      </View>
      {bad ? (
        <T v="sub" c="attention" testID={testID ? `${testID}-bad` : undefined}>
          {bad}
        </T>
      ) : null}
    </View>
  );
});

/** 여러 줄로 쓰는 칸(의견 보내기): 라벨 없이 자리 글만, 테두리 없는 채움 칸. 누르면 다른 칸과 같은 눌린 면. */
export function NoteField({ value, onChange, placeholder, label, maxLength, testID }: { value: string; onChange: (v: string) => void; placeholder: string; label: string; maxLength?: number; testID?: string }) {
  const p = usePalette();
  const [focus, setFocus] = useState(false);
  const face = useFieldFace(focus);
  const ref = useRef<Input>(null);
  return (
    <Pressable onPress={() => ref.current?.focus()} accessibilityRole="none" style={[st.note, face]}>
      <TextInput
        ref={ref}
        testID={testID}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={p.ink3}
        accessibilityLabel={label}
        maxFontSizeMultiplier={MAX_FONT_SCALE}
        maxLength={maxLength}
        multiline
        textAlignVertical="top"
        onFocus={() => setFocus(true)}
        onBlur={() => setFocus(false)}
        selectionColor={p.accent}
        style={[type.body, st.noteText, { color: p.ink }, noOutline]}
      />
    </Pressable>
  );
}

export function Toggle({ label, value, onChange, testID }: { label: string; value: boolean; onChange: (v: boolean) => void; testID?: string }) {
  const p = usePalette();
  return (
    <Switch
      testID={testID}
      value={value}
      onValueChange={onChange}
      trackColor={{ true: p.switchOn, false: p.sunken }}
      thumbColor={p.onCamera}
      {...(Platform.OS === 'web' ? { activeThumbColor: p.onCamera } : {})}
      ios_backgroundColor={p.sunken}
      accessibilityLabel={label}
    />
  );
}

/** 켜고 끄는 줄: 앞 체크 상자, 글, 뒤에 작은 화면 미리보기(꺼지면 흐리게). 줄 어디를 눌러도 바뀐다. */
export function CheckRow({ label, on, onChange, thumb, testID }: { label: string; on: boolean; onChange: (v: boolean) => void; thumb?: string; testID?: string }) {
  const p = usePalette();
  return (
    <Pressable testID={testID} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={label} onPress={() => onChange(!on)} style={st.check}>
      <View style={[st.box20, on ? { backgroundColor: p.ink } : { borderWidth: 1.5, borderColor: p.ink4 }]}>{on && <Check color={p.onInk} />}</View>
      <T v="body" style={{ flex: 1 }}>
        {label}
      </T>
      {thumb && <Image source={{ uri: thumb }} style={[st.thumb, { borderColor: p.line, opacity: on ? 1 : 0.4 }]} accessibilityIgnoresInvertColors />}
    </Pressable>
  );
}

const st = StyleSheet.create({
  note: { minHeight: 160, paddingHorizontal: space.s4, paddingVertical: space.s3 + 2, borderRadius: radius.md, borderWidth: 1 },
  noteText: { minHeight: 130, padding: 0, paddingTop: 0 },
  check: { flexDirection: 'row', alignItems: 'center', gap: space.s3, minHeight: 64 },
  thumb: { width: 40, height: 64, borderRadius: radius.sm, borderWidth: 1 },
  box20: { width: 20, height: 20, borderRadius: radius.xs + 2, alignItems: 'center', justifyContent: 'center' },
  search: { flexDirection: 'row', alignItems: 'center', gap: space.s2, height: 44, paddingHorizontal: space.s3 + 2, borderRadius: radius.md, borderWidth: 1 },
  searchText: { flex: 1, minWidth: 0, paddingVertical: 0, height: 42 },
  clear: { width: 22, height: 22, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center' },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', gap: space.s2 },
  field: { gap: space.s1 + 2 },
  box: { flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingHorizontal: space.s4, borderRadius: radius.md, borderWidth: 1 },
  boxText: { flex: 1, minHeight: 50, paddingVertical: 0 },
  big: { gap: space.s2 },
  under: { minHeight: 56, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1.5 },
  underText: { flex: 1, paddingVertical: space.s3 },
});
