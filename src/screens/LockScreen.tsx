import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBioInfo, type BioInfo } from '../biometry';
import { bioName, unlockLabel } from '../biometryLabel';
import { KeyringError, createDevice, resetDevice, unlock, type DeviceKeys, type KeyringErrorCode } from '../keyring';
import { BRAND } from '../config';
import { space, usePalette, useReducedMotion } from '../theme';
import { Button, T } from '../ui/kit';
import { OnbFoot, OnbMark, STEP_KEY, rise, useOnce } from '../ui/onboard';
import { KeyArt } from '../ui/onboardArt';
import { OnboardingStep } from './OnboardingScreen';

const PASSCODE = '폰 암호로 열기';


const MESSAGES: Record<KeyringErrorCode, { line: string; sub?: string }> = {
  cancelled: { line: '확인하지 못했어요', sub: '다시 하거나 폰 암호로 열어 주세요' },
  passcode_required: { line: '이 폰에 화면 잠금(암호)을 켜야 열 수 있어요', sub: '이 앱의 열쇠는 폰 암호가 켜져 있을 때만 보관돼요. 설정에서 켠 뒤 다시 열어 주세요.' },
  biometry_required: { line: '확인하지 못했어요', sub: '다시 하거나 폰 암호로 열어 주세요' },
  corrupt: { line: '이 폰의 열쇠를 찾을 수 없어요', sub: '초기화한 뒤 PC와 다시 연결해 주세요.' },
  unavailable: { line: '열쇠 저장소를 열 수 없어요', sub: '잠시 뒤 다시 시도해 주세요.' },
};

interface LockPreview {
  bio: BioInfo;
  err?: KeyringErrorCode | null;
}

export function LockScreen({ firstRun, onUnlocked, onReset, preview, onBack }: { firstRun: boolean; onUnlocked: (k: DeviceKeys, created: boolean) => void; onReset: () => void; preview?: LockPreview; onBack?: () => void }) {
  const p = usePalette();
  const inset = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const name = useOnce(true, reduce, 600, 100);
  const bio = useBioInfo(preview?.bio);
  const [err, setErr] = useState<KeyringErrorCode | null>(preview?.err ?? null);
  const [detail, setDetail] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const noBio = !!bio && (!bio.enrolled || bio.kind === 'none');
  // biometry_required는 이제 막는 이유가 아니다(폰 암호로 열 수 있다): 화면에서는 실패로만 다룬다
  const shown: KeyringErrorCode | null = err === 'biometry_required' ? 'cancelled' : err;

  const open = async (passcode = false) => {
    if (preview) return;
    setBusy(true);
    setErr(null);
    try {
      if (firstRun) onUnlocked(await createDevice(), true);
      else onUnlocked(await unlock({ passcode }), false);
    } catch (e) {
      setErr(e instanceof KeyringError ? e.code : 'unavailable');
      if (__DEV__) setDetail(String((e as Error)?.message ?? e).slice(0, 200));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!firstRun && !preview) void open();
  }, []);

  const retry = shown === 'cancelled' || shown === 'unavailable';
  const label = retry ? '다시 시도' : noBio ? PASSCODE : unlockLabel(bio?.kind ?? 'none');
  const showPasscode = !firstRun && shown === 'cancelled' && !noBio;
  const m = shown ? MESSAGES[shown] : null;

  const errBlock = m && <ErrBlock line={m.line} sub={m.sub} detail={detail} code={shown!} />;

  if (firstRun) return <FirstRun bio={bio} noBio={noBio} err={errBlock} busy={busy} onStart={() => open(noBio)} onBack={onBack} />;

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[st.fill, { backgroundColor: p.canvas }]} testID="lock-screen">
      <View style={st.mid}>
        <OnbMark waiting={!shown} />
        <Animated.View style={rise(name)}>
          <T v="hero">{BRAND}</T>
        </Animated.View>
        {errBlock}
      </View>
      <OnbFoot total={0} bottom={inset.bottom}>
        <View style={st.actions}>
          {shown !== 'passcode_required' && <Button testID="unlock" label={label} onPress={() => open(noBio)} busy={busy} />}
          {showPasscode && <Button testID="unlock-passcode" kind="quiet" label={PASSCODE} onPress={() => open(true)} disabled={busy} />}
          {shown === 'passcode_required' && <Button testID="unlock" kind="secondary" label="다시 확인" onPress={() => open()} busy={busy} />}
          {shown === 'corrupt' && (
            <Button
              kind="quiet"
              label="이 폰 초기화"
              onPress={async () => {
                try {
                  await resetDevice();
                } catch {
                  setErr('unavailable');
                  return;
                }
                setErr(null);
                setDetail(null);
                onReset();
              }}
            />
          )}
        </View>
      </OnbFoot>
    </SafeAreaView>
  );
}

function ErrBlock({ line, sub, detail, code }: { line: string; sub?: string; detail: string | null; code: KeyringErrorCode }) {
  const reduce = useReducedMotion();
  const shake = useRef(new Animated.Value(reduce ? 1 : 0)).current;
  useEffect(() => {
    if (reduce) return;
    shake.setValue(0);
    Animated.timing(shake, { toValue: 1, duration: 450, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [code, line, reduce, shake]);
  return (
    <Animated.View style={[st.err, { transform: [{ translateX: shake.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [0, -8, 6, -3, 0] }) }] }]} testID={`lock-err-${code}`}>
      <T v="subStrong" center>
        {line}
      </T>
      {sub && (
        <T v="sub" c="ink2" center>
          {sub}
        </T>
      )}
      {detail && (
        <T v="meta" c="ink3" center>
          {detail}
        </T>
      )}
    </Animated.View>
  );
}

function FirstRun({ bio, noBio, err, busy, onStart, onBack }: { bio: BioInfo | null; noBio: boolean; err: ReactNode; busy: boolean; onStart: () => void; onBack?: () => void }) {
  const how = !bio || noBio ? '폰 암호' : bioName(bio.kind);
  return (
    <OnboardingStep
      testID="lock-screen"
      step={STEP_KEY}
      onBack={onBack}
      title={'이 폰에만 있는\n열쇠를 만들어요'}
      body={`앱을 열 때 ${how}로 확인해요`}
      action={<Button testID="unlock" label="열쇠 만들기" onPress={onStart} busy={busy} />}
      art={<KeyArt active bio={how} note={err} />}
    />
  );
}

const st = StyleSheet.create({
  fill: { flex: 1 },
  mid: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.s4 + 2, paddingHorizontal: space.s5 + space.s1 },
  actions: { gap: space.s1 },
  err: { gap: space.s1, alignItems: 'center' },
});
