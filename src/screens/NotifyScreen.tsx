import { useCallback, useEffect, useState } from 'react';
import { AppState, Linking, Platform, Switch } from 'react-native';
import { DEFAULT_PREFS, wakeOn } from '../notify/events';
import { NOTICE_KINDS, NOTICE_SAMPLE, NOTICE_TITLE, type NoticeKind } from '../notify/inbox';
import { askPermission, permission, type Permission } from '../notify/local';
import { useSession } from '../session';
import { usePalette } from '../theme';
import { Button, Group, Row, Screen, tap } from '../ui/kit';

const PHONE_ROWS = [
  { k: 'gate', label: '승인할 일', sample: '승인이 필요해요' },
  { k: 'end', label: '발급 결과', sample: '세금계산서를 발급했어요' },
] as const;

export function NotifyScreen({ onDone, permPreview }: { onDone: () => void; permPreview?: Permission }) {
  const s = useSession();
  const p = usePalette();
  const prefs = s.data.notify ?? DEFAULT_PREFS;
  const off = new Set(s.data.noticeOff ?? []);
  const last = s.data.noticeLast ?? {};
  const [perm, setPerm] = useState<Permission | null>(permPreview ?? null);
  const refresh = useCallback(() => {
    if (permPreview) return;
    void permission().then(setPerm);
  }, [permPreview]);
  useEffect(() => {
    refresh();
    const sub = AppState.addEventListener('change', (st) => st === 'active' && refresh());
    return () => sub.remove();
  }, [refresh]);

  const setKind = (k: NoticeKind, on: boolean) => {
    tap();
    void s.update((d) => ({ ...d, noticeOff: on ? (d.noticeOff ?? []).filter((x) => x !== k) : [...new Set([...(d.noticeOff ?? []), k])] }));
  };
  const setPhone = (k: 'gate' | 'end', on: boolean) => {
    tap();
    void s.update((d) => ({ ...d, notify: { ...(d.notify ?? DEFAULT_PREFS), ...(k === 'gate' ? { wake: on } : { run: on }) } }));
  };
  const sw = (testID: string, label: string, value: boolean, onChange: (v: boolean) => void) => (
    <Switch
      testID={testID}
      value={value}
      onValueChange={onChange}
      trackColor={{ true: p.ink, false: p.sunken }}
      thumbColor={p.canvas}
      {...(Platform.OS === 'web' ? { activeThumbColor: p.canvas } : {})}
      ios_backgroundColor={p.sunken}
      accessibilityLabel={label}
    />
  );

  const denied = perm === 'denied';
  return (
    <Screen title="알림" onBack={onDone} testID="notify-settings">
      <Group title="알림함">
        {NOTICE_KINDS.map((k) => (
          <Row key={k} label={NOTICE_TITLE[k]} sub={last[k] ?? NOTICE_SAMPLE[k]} accessory={sw(`notify-${k}`, NOTICE_TITLE[k], !off.has(k), (v) => setKind(k, v))} />
        ))}
      </Group>
      <Group title="폰 알림">
        {denied && <Row testID="notify-permission" label="폰 설정" value="꺼짐" valueInk="attention" onPress={() => void Linking.openSettings()} chevron />}
        {PHONE_ROWS.map((r) => (
          <Row key={r.k} label={r.label} sub={last[r.k] ?? r.sample} accessory={sw(`notify-${r.k}`, r.label, r.k === 'gate' ? wakeOn(prefs) : prefs.run, (v) => setPhone(r.k, v))} />
        ))}
      </Group>
      {perm === 'undetermined' && (
        <Button kind="secondary" label="알림 허용하기" onPress={() => void askPermission().then(setPerm)} testID="notify-ask" />
      )}
    </Screen>
  );
}
