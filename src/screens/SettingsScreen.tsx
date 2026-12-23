import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, Linking, Platform, View } from 'react-native';
import SaxNative from '../../modules/sax-native/src/SaxNativeModule';
import { freeState, type FreeState } from '../billing';
import { PUBLIC_ORIGIN } from '../config';
import { accountOrigin } from '../net/account';
import { deviceAuthFor, fetchJson } from '../net/devauth';
import { useSession } from '../session';
import { useBioInfo, type BioInfo } from '../biometry';
import { ulid, type VatDefault } from '@sax/remote';
import { changeVatPref, vatDefaultOf } from '../prefs';
import { bioName } from '../biometryLabel';
import { DEFAULT_PREFS, wakeOn } from '../notify/events';
import { permission, type Permission } from '../notify/local';
import { space, type TextSize } from '../theme';
import { Toggle } from '../ui/form';
import { Group, Row, Screen, Seg, T, Toast, success, tap } from '../ui/kit';
import { pcLine } from './HomeScreen';
import { kstParts } from '../kst';
import { FeedbackSheet } from './FeedbackSheet';
import { NotifyScreen } from './NotifyScreen';
import { openCard } from './billingCard';

const HELP = {
  privacy: `${PUBLIC_ORIGIN}/privacy/`,
  terms: `${PUBLIC_ORIGIN}/terms/`,
} as const;

const open = (url: string) => () => void Linking.openURL(url).catch(() => {});

/** 주간 한도가 다시 채워지는 날(한국 시간), 예: "12월 1일 월요일". */
export function resetDay(ms: number): string {
  return `${monthDay(ms)} ${'일월화수목금토'[kstParts(ms).getUTCDay()]}요일`;
}

const monthDay = (ms: number): string => `${kstParts(ms).getUTCMonth() + 1}월 ${kstParts(ms).getUTCDate()}일`;

export function SettingsScreen({
  onDone, onPair, onDevices, bioPreview, permPreview, usagePreview, freePreview, sub: initialSub = null,
}: { onDone?: () => void; onPair: () => void; onDevices: () => void; bioPreview?: BioInfo; permPreview?: Permission; usagePreview?: { percent: number; resetAt: number }; freePreview?: FreeState; sub?: 'notify' | null }) {
  const s = useSession();
  const bio = useBioInfo(bioPreview);
  const version = useMemo(() => {
    const v = SaxNative?.appVersion?.();
    return v?.version ? `택스오프 ${v.version}${v.build ? ` (${v.build})` : ''}` : null;
  }, []);
  const [sub, setSub] = useState<'notify' | null>(initialSub);
  const [feedback, setFeedback] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const hideToast = useCallback(() => setToast(null), []);
  const [perm, setPerm] = useState<Permission | null>(permPreview ?? null);
  const [usage, setUsage] = useState<{ percent: number; resetAt: number } | null>(usagePreview ?? null);
  const [free, setFree] = useState<FreeState | null>(freePreview ?? null);
  const pairId = s.data.pair?.pairId;
  useEffect(() => {
    if (!pairId || s.tour || freePreview) return;
    let live = true;
    const load = () => void freeState(fetchJson, accountOrigin(), deviceAuthFor(pairId, s.keys.deviceId, s.keys.vm)).then((f) => live && setFree(f)).catch(() => undefined);
    load();
    const x = AppState.addEventListener('change', (st) => st === 'active' && load());
    return () => {
      live = false;
      x.remove();
    };
  }, [pairId]);
  const chat = s.chat;
  useEffect(() => {
    if (!chat || usagePreview) return;
    let live = true;
    void chat.usage().then((u) => live && setUsage(u)).catch(() => undefined);
    return () => { live = false; };
  }, [chat]);
  useEffect(() => {
    if (permPreview || sub) return;
    void permission().then(setPerm);
    const x = AppState.addEventListener('change', (st) => st === 'active' && void permission().then(setPerm));
    return () => x.remove();
  }, [permPreview, sub]);

  if (sub === 'notify') return <NotifyScreen onDone={() => setSub(null)} permPreview={permPreview} />;

  const pair = s.data.pair;
  const biz = s.data.pcCopy?.report?.biz ?? null;
  const line = pcLine(s.pc, s.data.lastSeenPc);
  const prefs = s.data.notify ?? DEFAULT_PREFS;
  const anyOn = prefs.run || prefs.money || wakeOn(prefs);
  const notifyValue = perm === 'granted' && anyOn ? '켜짐' : '꺼짐';
  const lockValue = bio && bio.enrolled && bio.kind !== 'none' ? bioName(bio.kind) : '폰 암호';

  return (
    <View style={{ flex: 1 }}>
      <Screen title="설정" onBack={onDone} shell={!onDone} testID="settings">
        {(biz || pair) && (
          <Group title="내 사업장" testID="settings-biz">
            {biz && <Row testID="settings-biz-name" label={biz.name} value={biz.bizNo ?? undefined} />}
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
          </Group>
        )}

        <Group title="기기">
          {pair ? (
            <Row testID="settings-pc" label={pair.desktopName ?? '내 PC'} value={line.label} valueInk={line.tone === 'attention' ? 'attention' : 'ink2'} onPress={s.tour ? undefined : onDevices} chevron={!s.tour} />
          ) : (
            <Row testID="settings-pair" label="PC와 연결" onPress={onPair} />
          )}
        </Group>

        {free && (
          <Group title="구독" testID="settings-billing">
            <Row testID="settings-free" label={free.until === null && free.canceled ? '구독' : '무료'} value={free.until === null ? '끝났어요' : `${monthDay(free.until)}까지`} />
            {free.ask && pairId && Platform.OS === 'android' && <Row testID="settings-continue" label="계속 쓰기" onPress={() => void openCard(pairId, s.keys)} />}
          </Group>
        )}

        <Group title="일반">
          <Row testID="settings-notify" label="알림" value={perm === null ? '' : notifyValue} valueInk={perm === 'denied' ? 'attention' : 'ink2'} onPress={() => setSub('notify')} />
          <Row label="앱 잠금" value={lockValue} testID="settings-lock" />
          <Row
            testID="settings-text-size"
            label="글자 크기"
            accessory={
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
            }
          />
          {pair && (
            <Row
              testID="settings-ai"
              label="AI 대화"
              accessory={
                <Toggle
                  testID="settings-ai-switch"
                  label="AI 대화"
                  value={!!s.data.aiConsentAt}
                  onChange={(on) => {
                    tap();
                    void s.update((d) => ({ ...d, aiConsentAt: on ? Date.now() : undefined }));
                  }}
                />
              }
            />
          )}
          {usage && <Row testID="settings-usage" label="이번 주 남은 대화" value={`${100 - usage.percent}%`} />}
          {usage && <Row testID="settings-usage-reset" label="다시 채워지는 날" value={resetDay(usage.resetAt)} />}
        </Group>

        <Group title="도움말">
          <Row testID="settings-feedback" label="의견 보내기" onPress={() => setFeedback(true)} />
          <Row testID="settings-terms" label="이용약관" onPress={open(HELP.terms)} />
          <Row testID="settings-privacy" label="개인정보 처리방침" onPress={open(HELP.privacy)} />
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
