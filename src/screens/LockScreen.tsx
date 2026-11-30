import { useEffect, useState } from 'react';
import { AppState, Image, Linking, StyleSheet, View, useColorScheme } from 'react-native';
import { useBioInfo, type BioInfo } from '../biometry';
import { unlockLabel } from '../biometryLabel';
import { KeyringError, createDevice, resetDevice, unlock, type DeviceKeys, type KeyringErrorCode } from '../keyring';
import markDark from '../../assets/splash-icon-dark.png';
import markLight from '../../assets/splash-icon.png';
import { space } from '../theme';
import { Button, Screen, T } from '../ui/kit';

const PASSCODE = '폰 암호로 열기';

const MARK = { light: markLight, dark: markDark };
const MARK_SIZE = 72;

const MESSAGES: Record<KeyringErrorCode, { line: string; sub?: string }> = {
  cancelled: { line: '확인하지 못했어요', sub: '다시 시도하거나 폰 암호로 열어 주세요.' },
  passcode_required: { line: '폰 화면 잠금을 켜면 열려요' },
  biometry_required: { line: '확인하지 못했어요', sub: '다시 시도하거나 폰 암호로 열어 주세요.' },
  corrupt: { line: '이 폰의 연결 정보가 지워졌어요', sub: '처음부터 다시 PC와 연결해 주세요.' },
  unavailable: { line: '지금은 열 수 없어요', sub: '잠시 뒤 다시 해 주세요.' },
};

interface LockPreview {
  bio: BioInfo;
  err?: KeyringErrorCode | null;
}

export function LockScreen({ firstRun, onUnlocked, onReset, preview }: { firstRun: boolean; onUnlocked: (k: DeviceKeys, created: boolean) => void; onReset: () => void; preview?: LockPreview }) {
  const dark = useColorScheme() === 'dark';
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
  }, []);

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
  };

  const m = shown ? MESSAGES[shown] : null;
  const action =
    shown === 'passcode_required' ? (
      <Button testID="lock-settings" label="설정 열기" onPress={() => void Linking.openSettings()} style={st.btn} />
    ) : shown === 'corrupt' ? (
      <Button testID="lock-reset" label="다시 시작" onPress={() => void reset()} style={st.btn} />
    ) : shown === 'cancelled' || shown === 'unavailable' ? (
      <Button testID="unlock" label="다시 시도" onPress={() => open(noBio)} busy={busy} style={st.btn} />
    ) : firstRun ? null : (
      <Button testID="unlock" label={noBio ? PASSCODE : unlockLabel(bio?.kind ?? 'none')} onPress={() => open(noBio)} busy={busy} style={st.btn} />
    );
  const showPasscode = !firstRun && shown === 'cancelled' && !noBio;

  return (
    <Screen scroll={false} testID="lock-screen">
      <View style={st.wrap}>
        {(m || firstRun) && <Image source={dark ? MARK.dark : MARK.light} style={st.mark} accessibilityIgnoresInvertColors accessible={false} />}
        {m && (
          <View style={{ gap: space.s1, alignItems: 'center' }} testID={`lock-err-${shown}`}>
            <T v="subStrong" center>
              {m.line}
            </T>
            {m.sub && (
              <T v="sub" c="ink2" center>
                {m.sub}
              </T>
            )}
            {detail && (
              <T v="meta" c="ink3" center>
                {detail}
              </T>
            )}
          </View>
        )}
        <View style={st.actions}>
          {action}
          {showPasscode && <Button testID="unlock-passcode" kind="quiet" label={PASSCODE} onPress={() => open(true)} disabled={busy} />}
        </View>
      </View>
    </Screen>
  );
}

const st = StyleSheet.create({
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.s5, paddingHorizontal: space.s3, paddingBottom: space.s7 },
  actions: { alignSelf: 'stretch', alignItems: 'center', gap: space.s2 },
  btn: { alignSelf: 'stretch' },
  mark: { width: MARK_SIZE, height: MARK_SIZE },
});
