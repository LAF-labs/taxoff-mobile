import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { DevicesError, devicesClient, devicesErrorText, devicesView, isStopped, stopConfirm, type AccountDevice, type DeviceRow } from '../devices';
import { accountOrigin } from '../net/account';
import { deviceAuthFor, fetchJson } from '../net/devauth';
import { useSession } from '../session';
import { space, usePalette } from '../theme';
import { sp1Report, type Sp1Report } from '../diag';
import { pcWhyText } from '../net/pcWhy';
import { pcLine } from './HomeScreen';
import { Button, Empty, Group, Notice, Pill, Row, Screen, StatusDot, T } from '../ui/kit';
import { confirmLeaveThisPhone } from './leavePhone';


type DevicesLoad = { kind: 'loading' } | { kind: 'ready'; devices: AccountDevice[] } | { kind: 'error'; code: string };

export interface DevicesPreview {
  load: DevicesLoad;
  selfId: string;
  now?: number;
}

export function DevicesScreen({ onDone, onReset, onPair, preview }: { onDone: () => void; onReset: () => void; onPair: () => void; preview?: DevicesPreview }) {
  const s = useSession();
  const p = usePalette();
  const pair = s.data.pair;
  const [showLog, setShowLog] = useState(false);
  const [load, setLoad] = useState<DevicesLoad>(preview?.load ?? { kind: 'loading' });
  const client = useMemo(
    () => (pair && !preview ? devicesClient(fetchJson, accountOrigin(), deviceAuthFor(pair.pairId, s.keys.deviceId, s.keys.vm)) : null),
    [pair, preview, s.keys],
  );

  const reload = useCallback(async () => {
    if (!client) return;
    setLoad({ kind: 'loading' });
    try {
      setLoad({ kind: 'ready', devices: await client.list() });
    } catch (e) {
      setLoad({ kind: 'error', code: e instanceof DevicesError ? e.code : 'devices.failed' });
    }
  }, [client]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const leave = pair ? () => confirmLeaveThisPhone({ pair, keys: s.keys, onReset }) : undefined;

  const press = (row: DeviceRow) => {
    if (row.stopBlocked === 'last_pc') {
      Alert.alert(stopConfirm(row).title, devicesErrorText('account.last_desktop'));
      return;
    }
    if (!row.canStop || !client) return;
    const c = stopConfirm(row);
    Alert.alert(c.title, c.body, [
      { text: '취소', style: 'cancel' },
      {
        text: c.action,
        style: 'destructive',
        onPress: async () => {
          try {
            await client.stop(row.deviceId);
          } catch (e) {
            Alert.alert(c.title, devicesErrorText(e instanceof DevicesError ? e.code : 'devices.failed'));
          }
          await reload();
        },
      },
    ]);
  };

  const line = pcLine(s.pc, s.data.lastSeenPc);
  const lastWhy = s.data.pcLog?.[s.data.pcLog.length - 1] ?? null;
  const whyLine = pair && (s.pc === 'offline' || s.pc === 'queued' || s.pc === 'stale' || s.pc === 'relink') ? pcWhyText(lastWhy?.code) : null;
  const pending = s.pending.receipts + s.pending.cash;

  const deviceRow = (r: DeviceRow) => (
    <Row
      key={r.deviceId}
      testID={`device-${r.deviceId.slice(0, 8)}`}
      label={r.label}
      sub={r.sub}
      subInk={r.attention ? 'attention' : undefined}
      chevron={false}
      onPress={r.canStop || r.stopBlocked === 'last_pc' ? () => press(r) : undefined}
      accessory={r.canStop ? <Pill label="연결 끊기" onPress={() => press(r)} /> : r.stopBlocked === 'last_pc' ? <Pill quiet label="연결 끊기" onPress={() => press(r)} /> : undefined}
    />
  );

  if (!pair) {
    return (
      <Screen title="기기" onBack={onDone} scroll={false} testID="devices-screen">
        <Empty testID="devices-unpaired" title="PC와 연결하면 보여요" action={<Button label="PC와 연결" onPress={onPair} />} />
      </Screen>
    );
  }

  const paired = new Date(pair.pairedAt);
  const others = load.kind === 'ready' ? devicesView(load.devices, { selfId: preview?.selfId ?? s.keys.deviceId, pairedPcId: pair.desktopDeviceId, now: preview?.now ?? Date.now() }) : null;
  const rest = others ? [...others.pcs, ...others.phones].filter((r) => !r.self && !r.paired) : [];

  return (
    <Screen
      title="기기"
      onBack={onDone}
      testID="devices-screen"
      footer={pending > 0 ? <Button label={`지금 보내기 ${pending}건`} onPress={() => void s.sync()} busy={s.syncing} /> : undefined}
    >
      <View style={{ gap: space.s6 }}>
        {load.kind === 'error' && isStopped(load.code) && (
          <Notice testID="devices-stopped" sub="다시 쓰려면 이 폰 연결을 끊고 PC와 다시 연결해 주세요.">
            {devicesErrorText(load.code)}
          </Notice>
        )}
        <Group title="연결한 PC" note={whyLine ?? undefined} testID="devices-pc">
          <Row label={pair.desktopName ?? '알려 준 이름 없음'} strong value={<StatusDot tone={line.tone} label={line.sub ? `${line.label} ${line.sub}` : line.label} busy={line.busy} testID="conn-state" />} testID="conn-pc-name" />
          {pair.accountEmail && <Row label="계정" value={pair.accountEmail} testID="conn-account" />}
          <Row label="연결한 날" value={`${paired.getMonth() + 1}월 ${paired.getDate()}일`} />
          <Row label="다시 연결" onPress={onPair} testID="re-pair" />
          {!!s.data.pcLog?.length && <Row label="연결 기록" onPress={() => setShowLog((v) => !v)} testID="pc-log" />}
        </Group>
        {showLog && s.data.pcLog && (
          <Group title="연결 기록" testID="pc-log-list">
            {[...s.data.pcLog].reverse().map((w) => (
              <Row key={`${w.at}:${w.code}`} label={pcWhyText(w.code) ?? '이유를 알 수 없어요'} sub={new Date(w.at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })} />
            ))}
          </Group>
        )}
        {load.kind === 'loading' && <StatusDot busy label="다른 기기 불러오는 중" testID="devices-loading" />}
        {load.kind === 'error' && !isStopped(load.code) && (
          <Group title="다른 기기" testID="devices-error">
            <Row label="기기 목록을 불러오지 못했어요" sub={devicesErrorText(load.code)} onPress={() => void reload()} accessory={<Pill label="다시 불러오기" onPress={() => void reload()} />} chevron={false} />
          </Group>
        )}
        {rest.length > 0 && (
          <Group title="다른 기기" testID="devices-others">
            {rest.map(deviceRow)}
          </Group>
        )}
        {__DEV__ && <DevProtection />}
        <Group>
          <Pressable testID="devices-leave" accessibilityRole="button" onPress={leave} style={({ pressed }) => [st.leave, pressed && { backgroundColor: p.sunken }]}>
            <T v="body" c="attention">
              이 폰 연결 끊기
            </T>
          </Pressable>
        </Group>
      </View>
    </Screen>
  );
}

function DevProtection() {
  const [sp1, setSp1] = useState<Sp1Report | null>(null);
  return (
    <Group title="보호 상태" testID="sp1-result">
      <Row label="보호 상태" onPress={async () => setSp1(await sp1Report())} testID="sp1" />
      {sp1 && <Row label={sp1.ok ? '열쇠와 파일 보호 정상' : '보호가 약한 항목이 있어요'} valueInk={sp1.ok ? 'ink2' : 'attention'} value={sp1.ok ? '정상' : '확인'} />}
      {sp1 && <Row label="열쇠" value={sp1.keychain.accessible} sub={sp1.keychain.auth === 'none' ? '인증 없음(시뮬레이터 개발)' : sp1.keychain.auth === 'missing' ? '열쇠 보호 방식을 확인하지 못했어요' : '열 때 얼굴이나 지문, 안 되면 폰 암호'} />}
      {sp1?.files.slice(0, 8).map((f, i) => (
        <Row key={`${i}:${f.path}`} label={f.path} value={f.excludedFromBackup ? '백업 제외' : '백업 포함'} valueInk={f.excludedFromBackup ? 'ink3' : 'attention'} sub={f.protection} />
      ))}
    </Group>
  );
}

const st = StyleSheet.create({
  leave: { minHeight: 52, justifyContent: 'center', paddingHorizontal: space.s4 },
});
