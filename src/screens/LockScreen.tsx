import { useEffect, useRef, useState } from 'react';
import { Animated, AppState, Easing, Linking, StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBioInfo, type BioInfo } from '../biometry';
import { unlockLabel } from '../biometryLabel';
import { BRAND } from '../config';
import { KeyringError, createDevice, resetDevice, unlock, type DeviceKeys, type KeyringErrorCode } from '../keyring';
import { space, usePalette, useReducedMotion } from '../theme';
import { Button, T } from '../ui/kit';
import { OnbFoot, OnbMark, rise, useOnce } from '../ui/onboard';

const PASSCODE = '폰 암호로 열기';

const MESSAGES: Record<KeyringErrorCode, { line: string; sub?: string }> = {
  cancelled: { line: '확인하지 못했어요', sub: '다시 하거나 폰 암호로 열어 주세요' },
  passcode_required: { line: '폰 화면 잠금을 켜면 열려요' },
  biometry_required: { line: '확인하지 못했어요', sub: '다시 하거나 폰 암호로 열어 주세요' },
  corrupt: { line: '이 폰의 연결 정보가 지워졌어요', sub: '처음부터 다시 PC와 연결해 주세요.' },
  unavailable: { line: '지금은 열 수 없어요', sub: '잠시 뒤 다시 해 주세요.' },
};

interface LockPreview {
  bio: BioInfo;
  err?: KeyringErrorCode | null;
}

export function LockScreen({ firstRun, onUnlocked, onReset, preview }: { firstRun: boolean; onUnlocked: (k: DeviceKeys, created: boolean) => void; onReset: () => void; preview?: LockPreview }) {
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

  /** 처음 실행은 묻지 않고 키를 만든다. 만들 때는 생체 확인이 뜨지 않는다(vaultSet). */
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
    if (!preview) void open();
  }, [firstRun]);

  /** 설정에서 화면 잠금을 켜고 돌아오면 다시 연다 */
  useEffect(() => {
    if (preview || shown !== 'passcode_required') return;
    const sub = AppState.addEventListener('change', (st) => st === 'active' && void open());
    return () => sub.remove();
  }, [shown]);

  const reset = async () => {
    try {
      await resetDevice();
    } catch {
      setErr('unavailable');
      return;
    }
    setErr(null);
    setDetail(null);
    onReset();
    if (firstRun) void open();
  };

  const m = shown ? MESSAGES[shown] : null;
  const action =
    shown === 'passcode_required' ? (
      <Button testID="lock-settings" label="설정 열기" onPress={() => void Linking.openSettings()} />
    ) : shown === 'corrupt' ? (
      <Button testID="lock-reset" label="다시 시작" onPress={() => void reset()} />
    ) : shown === 'cancelled' || shown === 'unavailable' ? (
      <Button testID="unlock" label="다시 시도" onPress={() => open(noBio)} busy={busy} />
    ) : firstRun ? null : (
      <Button testID="unlock" label={noBio ? PASSCODE : unlockLabel(bio?.kind ?? 'none')} onPress={() => open(noBio)} busy={busy} />
    );
  const showPasscode = !firstRun && shown === 'cancelled' && !noBio;

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[st.fill, { backgroundColor: p.canvas }]} testID="lock-screen">
      <View style={st.mid}>
        <OnbMark waiting={!shown} />
        <Animated.View style={rise(name)}>
          <T v="hero">{BRAND}</T>
        </Animated.View>
        {m && <ErrBlock line={m.line} sub={m.sub} detail={detail} code={shown!} />}
      </View>
      <OnbFoot total={0} bottom={inset.bottom}>
        <View style={st.actions}>
          {action}
          {showPasscode && <Button testID="unlock-passcode" kind="quiet" label={PASSCODE} onPress={() => open(true)} disabled={busy} />}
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

const st = StyleSheet.create({
  fill: { flex: 1 },
  mid: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.s4 + 2, paddingHorizontal: space.s5 + space.s1 },
  actions: { gap: space.s1 },
  err: { gap: space.s1, alignItems: 'center' },
});
