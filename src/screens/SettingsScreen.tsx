import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, Linking, Platform, Switch, View } from 'react-native';
import SaxNative from '../../modules/sax-native/src/SaxNativeModule';
import { PUBLIC_ORIGIN } from '../config';
import { useSession } from '../session';
import { useBioInfo, type BioInfo } from '../biometry';
import { ulid, type VatDefault } from '@sax/remote';
import { chatCopyOf } from '../net/pcCopy';
import { changeVatPref, vatDefaultOf } from '../prefs';
import { offlineChat } from '../offline/device';
import { bioName } from '../biometryLabel';
import { DEFAULT_PREFS, wakeOn } from '../notify/events';
import { permission, type Permission } from '../notify/local';
import { space, usePalette, type TextSize } from '../theme';
import { deviceUnlockKey, unlockDesk } from '../unlock';
import { Button, Group, Row, Screen, Seg, T, Toast, success, tap } from '../ui/kit';
import { pcLine } from './HomeScreen';
import { kstParts } from '../kst';
import { FeedbackSheet } from './FeedbackSheet';
import { NotifyScreen } from './NotifyScreen';
import { useUnlockAsk } from './UnlockHost';

const HELP = {
  guide: `${PUBLIC_ORIGIN}/guide/`,
  privacy: `${PUBLIC_ORIGIN}/privacy/`,
  terms: `${PUBLIC_ORIGIN}/terms/`,
  mail: 'mailto:contact@laf-co.com?subject=%ED%83%9D%EC%8A%A4%EC%98%A4%ED%94%84%20%ED%8F%B0%20%EB%AC%B8%EC%9D%98',
} as const;

const open = (url: string) => () => void Linking.openURL(url).catch(() => {});

/** 주간 한도가 다시 채워지는 날(한국 시간), 예: "12월 1일 월요일". */
export function resetDay(ms: number): string {
  const d = kstParts(ms);
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${'일월화수목금토'[d.getUTCDay()]}요일`;
}

export function SettingsScreen({
  onDone, onConnection, onPair, onDevices, bioPreview, permPreview, usagePreview, sub: initialSub = null,
}: { onDone?: () => void; onConnection: () => void; onPair: () => void; onDevices: () => void; bioPreview?: BioInfo; permPreview?: Permission; usagePreview?: { percent: number; resetAt: number }; sub?: 'notify' | null }) {
  const s = useSession();
  const p = usePalette();
  const bio = useBioInfo(bioPreview);
  const ux = useMemo(() => deviceUnlockKey(SaxNative), []);
  const version = useMemo(() => {
    const v = SaxNative?.appVersion?.();
    return v?.version ? `택스오프 ${v.version}${v.build ? ` (${v.build})` : ''}` : null;
  }, []);
  const ask = useUnlockAsk();
  const [sub, setSub] = useState<'notify' | null>(initialSub);
  const [feedback, setFeedback] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const hideToast = useCallback(() => setToast(null), []);
  const [perm, setPerm] = useState<Permission | null>(permPreview ?? null);
  const [usage, setUsage] = useState<{ percent: number; resetAt: number } | null>(usagePreview ?? null);
  const pairNow = s.data.pair;
  useEffect(() => {
    if (!pairNow || usagePreview) return;
    let live = true;
    void offlineChat(pairNow, s.keys, () => chatCopyOf(s.data.pcCopy))?.usage().then((u) => live && setUsage(u)).catch(() => undefined);
    return () => { live = false; };
  }, [pairNow, s.keys]);
  useEffect(() => {
    if (permPreview || sub) return;
    void permission().then(setPerm);
    const x = AppState.addEventListener('change', (st) => st === 'active' && void permission().then(setPerm));
    return () => x.remove();
  }, [permPreview, sub]);

  if (sub === 'notify') return <NotifyScreen onDone={() => setSub(null)} permPreview={permPreview} />;

  const pair = s.data.pair;
  const line = pcLine(s.pc, s.data.lastSeenPc);
  const prefs = s.data.notify ?? DEFAULT_PREFS;
  const anyOn = prefs.run || prefs.money || wakeOn(prefs);
  const notifyValue = perm === 'granted' && anyOn ? '켜짐' : '꺼짐';
  const lockValue = bio && bio.enrolled && bio.kind !== 'none' ? bioName(bio.kind) : '폰 암호';

  return (
    <View style={{ flex: 1 }}>
      <Screen title="설정" onBack={onDone} shell={!onDone} testID="settings">
        <Group title="연결">
          {pair ? (
            <Row
              testID="settings-pc"
              label={pair.desktopName ?? '내 PC'}
              value={ask ? '잠겨 있어요' : line.label}
              valueInk={!ask && line.tone === 'attention' ? 'attention' : 'ink2'}
              onPress={onConnection}
              chevron={!ask}
              accessory={ask ? <Button small label="열기" onPress={() => unlockDesk.hide(ask.unlockId, false)} testID="settings-pc-unlock" /> : undefined}
            />
          ) : (
            <Row testID="settings-pair" label="PC와 연결" sub="아직 연결한 PC가 없어요" onPress={onPair} />
          )}
          {pair?.accountEmail && <Row testID="settings-account" label="계정" value={pair.accountEmail} />}
          <Row testID="settings-devices" label="연결된 기기" onPress={onDevices} />
        </Group>

        {usage && (
          <Group title="대화">
            <Row testID="settings-usage" label="이번 주 남은 대화" value={`${100 - usage.percent}%`} />
            <Row testID="settings-usage-reset" label="다시 채워지는 날" value={resetDay(usage.resetAt)} />
          </Group>
        )}

        <Group title="알림">
          <Row testID="settings-notify" label="알림" value={perm === null ? '' : notifyValue} valueInk={perm === 'denied' ? 'attention' : 'ink2'} onPress={() => setSub('notify')} />
        </Group>

        <View style={{ gap: space.s2 }} testID="settings-text-size">
          <T v="label" c="ink3" style={{ paddingHorizontal: space.s1 }}>
            글자 크기
          </T>
          <Seg<TextSize>
            testID="text-size"
            options={[
              { key: 'small', label: '작게' },
              { key: 'medium', label: '중간' },
              { key: 'large', label: '크게' },
            ]}
            value={s.data.textSize ?? 'medium'}
            onChange={(k) => void s.update((d) => ({ ...d, textSize: k }))}
          />
        </View>

        <Group title="보안">
          <Row label="앱 잠금" value={lockValue} testID="settings-lock" />
          {pair && ux && (
            <Row
              label="이 폰으로 PC 열기"
              testID="settings-pc-opener"
              accessory={
                <Switch
                  testID="settings-pc-opener-switch"
                  value={!s.data.uxOff}
                  onValueChange={(on) => {
                    tap();
                    if (on) void s.update((d) => ({ ...d, uxOff: false })).then(() => s.sync());
                    else void ux.remove().then(() => s.update((d) => ({ ...d, uxOff: true, ux: undefined })));
                  }}
                  trackColor={{ true: p.ink, false: p.sunken }}
                  thumbColor={p.canvas}
                  {...(Platform.OS === 'web' ? { activeThumbColor: p.canvas } : {})}
                  ios_backgroundColor={p.sunken}
                  accessibilityLabel="이 폰으로 PC 열기"
                />
              }
            />
          )}
        </Group>

        <Group title="도움말">
          <Row testID="settings-guide" label="사용 안내" onPress={open(HELP.guide)} />
          <Row testID="settings-mail" label="문의하기" sub="contact@laf-co.com" onPress={open(HELP.mail)} />
        </Group>

        <Group title="일반">
          {pair && (
            <Row
              testID="settings-vat"
              label="기본 부가세"
              sub={s.data.vatPref?.failed ? '바꾸지 못했어요' : undefined}
              subInk="attention"
              accessory={
                <Seg<VatDefault>
                  testID="settings-vat-seg"
                  options={[
                    { key: 'separate', label: '별도' },
                    { key: 'included', label: '포함' },
                  ]}
                  value={vatDefaultOf(s.data.vatPref, s.data.pcCopy)}
                  onChange={(k) => void s.update((d) => ({ ...d, vatPref: changeVatPref(d.vatPref, d.pcCopy, k, ulid()) })).then(() => s.sync())}
                />
              }
            />
          )}
          <Row testID="settings-privacy" label="개인정보 처리방침" onPress={open(HELP.privacy)} />
          <Row testID="settings-terms" label="이용약관" onPress={open(HELP.terms)} />
          <Row testID="settings-feedback" label="의견 보내기" onPress={() => setFeedback(true)} />
        </Group>
        {version ? (
          <View style={{ paddingHorizontal: space.s1, paddingTop: space.s2 }}>
            <T v="meta" c="ink3" testID="settings-version">
              {version}
            </T>
          </View>
        ) : null}
      </Screen>
      {feedback && (
        <FeedbackSheet
          onClose={() => setFeedback(false)}
          onSent={(text) => {
            success();
            setFeedback(false);
            setToast(text);
          }}
        />
      )}
      {toast && <Toast text={toast} onDone={hideToast} testID="settings-toast" />}
    </View>
  );
}
