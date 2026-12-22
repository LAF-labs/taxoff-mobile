import { CameraView } from 'expo-camera';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { MobilePairing, b64, softNoiseStatic, type MobilePairFailure, type MobilePairResult } from '@sax/remote';
import { BRAND, DEV_LOCAL, relayAllowlist } from '../config';
import { deviceModel } from '../deviceModel';
import { inflight } from '../inflight';
import { devFetchQr } from '../net/account';
import { checkPairedPc } from '../net/devauth';
import { identityLines } from '../pairing/identity';
import { confirmLeaveThisPhone } from './leavePhone';
import { leavePc, relayFor } from '../net/pc';
import { carryToNewPc } from '../net/pcSwitch';
import { useSession } from '../session';
import { radius, space, usePalette } from '../theme';
import { useCameraAccess } from '../ui/cameraAccess';
import { Button, Notice, Screen, StatusDot, T, success } from '../ui/kit';
import { STEP_PAIR } from '../ui/onboard';
import { LinkedArt, PairArt } from '../ui/onboardArt';
import { Sheet } from '../ui/sheet';
import { OnboardingStep, StepHint } from './OnboardingScreen';

type Phase = 'scan' | 'warn' | 'switch' | 'working' | 'sas' | 'done' | 'failed';

const FAIL: Record<MobilePairFailure | 'account_mismatch' | 'desktop_unknown' | 'relay' | 'save', string> = {
  qr_invalid: `${BRAND}의 연결 QR이 아니에요. PC 화면의 QR을 다시 찍어 주세요.`,
  qr_expired: 'QR 시간이 지났어요. PC에서 [새 QR]을 눌러 주세요.',
  relay_not_allowed: `${BRAND}가 아닌 곳으로 연결하려 해서 멈췄어요. PC에서 [새 QR]을 눌러 다시 해 주세요.`,
  desktop_unknown: '계정에 등록된 PC가 아니에요. 직접 설치한 PC가 아니면 연결하지 마세요.',
  handshake: 'PC와 연결하지 못했어요. PC에서 [새 QR]을 눌러 다시 해 주세요.',
  pair_ok_invalid: 'PC가 보낸 연결 정보가 맞지 않아 멈췄어요. PC에서 [새 QR]을 눌러 다시 해 주세요.',
  account_mismatch: '폰과 PC의 계정이 서로 달라 멈췄어요. PC에서 [새 QR]을 눌러 다시 해 주세요.',
  timeout: '시간이 지났거나 숫자가 맞지 않아 PC가 멈췄어요. PC에서 [새 QR]을 눌러 다시 해 주세요.',
  relay: 'PC에 닿지 못했어요. 인터넷을 확인하고, 그래도 안 되면 PC에서 [새 QR]을 눌러 주세요.',
  save: '연결 정보를 이 폰에 저장하지 못했어요. PC에서 [새 QR]을 눌러 다시 연결해 주세요.',
};

interface PairOnboarding {
  onBack: () => void;
  onTour: () => void;
}

export function PairScreen({ onDone, onReset, onboarding, previewPhase }: { onDone: () => void; onReset: () => void; onboarding?: PairOnboarding; previewPhase?: 'scan' | 'done' }) {
  const s = useSession();
  const p = usePalette();
  const camera = useCameraAccess();
  const [phase, setPhase] = useState<Phase>(previewPhase ?? 'scan');
  const [fail, setFail] = useState<keyof typeof FAIL | null>(null);
  const [sas, setSas] = useState<string | null>(null);
  const pairing = useRef<MobilePairing | null>(null);
  const noiseRef = useRef<ReturnType<typeof softNoiseStatic> | null>(null);
  const scanned = useRef(false);
  const linkRef = useRef<{ close(): void } | null>(null);
  const pendingRef = useRef<MobilePairResult | null>(null);
  const gone = useRef(false);
  /** 이미 연결한 폰의 다시 연결: 지금 화면 위 바텀시트 하나에서 QR, 숫자, 끝. 먼저 끊지 않는다. */
  const prev = useRef(s.data.pair).current;
  const relink = !onboarding && !!prev;

  useEffect(
    () => () => {
      gone.current = true;
      linkRef.current?.close();
      noiseRef.current?.destroy();
    },
    [],
  );

  const failWith = (f: keyof typeof FAIL) => {
    if (gone.current) return;
    setFail(f);
    setPhase('failed');
  };

  async function onQr(text: string) {
    if (scanned.current) return;
    scanned.current = true;
    noiseRef.current?.destroy();
    const noise = softNoiseStatic(s.keys.sm);
    noiseRef.current = noise;
    const mp = new MobilePairing({
      keys: {
        noise, vmPub: s.keys.vmPub, kmPub: s.keys.kmPub, deviceId: s.keys.deviceId,
        name: deviceModel(),
        platform: Platform.OS === 'ios' ? 'ios' : 'android',
      },
      relayAllowlist: relayAllowlist(),
    });
    pairing.current = mp;
    mp.onState((st) => {
      if (st === 'show_sas') {
        setSas(mp.sas);
        setPhase('sas');
      }
    });
    if (!mp.scan(text)) return failWith(mp.failure ?? 'qr_invalid');
    await run(mp);
  }

  async function run(mp: MobilePairing) {
    setPhase('working');
    let link;
    try {
      link = await relayFor(mp.relayHost).joinRoom(mp.roomId, 'mobile');
    } catch {
      return failWith('relay');
    }
    linkRef.current = link;
    if (gone.current) return link.close();
    let r: Awaited<ReturnType<MobilePairing['run']>>;
    try {
      r = await mp.run(link);
    } catch {
      r = null;
    }
    if (!r) {
      link.close();
      return failWith(mp.failure ?? 'handshake');
    }
    r.channel.close();
    if (gone.current) return;
    let check: Awaited<ReturnType<typeof checkPairedPc>>;
    try {
      check = await checkPairedPc({
        deviceId: s.keys.deviceId, vm: s.keys.vm, accountId: r.identity.accountId, desktopDeviceId: r.desktopDeviceId,
        desktopStatic: b64(r.desktopStatic), desktopVd: b64(r.desktopVd),
      });
    } catch (e) {
      return failWith(e instanceof TypeError ? 'relay' : 'handshake');
    }
    if (gone.current) return;
    if (!check.ok) return failWith(check.why);
    pendingRef.current = r;
    setPhase(check.newDesktop ? 'warn' : afterCheck(r));
  }

  /** 계정은 완료 화면에 보여 주고 [내 계정이 아니에요]로 바로 끊는다(D08 4.2 7단계). 다른 PC로 다시 연결이면 바꿀지만 묻는다. */
  function afterCheck(r: MobilePairResult): Phase {
    if (relink && prev && r.desktopDeviceId !== prev.desktopDeviceId) return 'switch';
    void save(r);
    return 'working';
  }

  const stop = () => {
    pendingRef.current = null;
    (onboarding?.onBack ?? onDone)();
  };

  async function save(r: MobilePairResult) {
    pendingRef.current = null;
    if (gone.current) return;
    try {
      await inflight(() => s.update((d) => ({
        ...(d.pair?.desktopDeviceId === r.desktopDeviceId ? d : carryToNewPc(d)),
        pair: {
          pairId: r.pairId, desktopStatic: b64(r.desktopStatic), desktopVd: b64(r.desktopVd), desktopDeviceId: r.desktopDeviceId,
          accountId: r.identity.accountId, desktopName: r.identity.desktopName,
          kvPub: b64(r.kvPub), mbxId: r.mbxId, tokRead: r.tokRead, tokWrite: r.tokWrite,
          mbxEpoch: r.mbxEpoch, relayHost: r.relayHost, pairedAt: Date.now(),
        },
        qbundleSeq: 0,
      })));
    } catch {
      await s.update((d) => ({ ...d, pair: null, px: undefined })).catch(() => undefined);
      return failWith('save');
    }
    if (prev && prev.desktopDeviceId !== r.desktopDeviceId) void leavePc({ keys: s.keys, data: () => s.data, update: s.update }, prev);
    setPhase('done');
  }

  /** 완료 화면을 본 뒤에야 보낸다. 내 계정이 아니면 아무것도 보내지 않고 끊는다. */
  const finish = () => {
    void s.sync();
    onDone();
  };

  if (phase === 'scan' && onboarding) {
    return (
      <OnboardingStep
        testID="pair-scan"
        step={STEP_PAIR}
        onBack={onboarding.onBack}
        onTour={onboarding.onTour}
        title={'마지막으로\nPC와 연결해요'}
        body={`PC ${BRAND}에 뜬 QR을 비춰 주세요`}
        action={
          camera.granted ? (
            DEV_LOCAL ? (
              <Button testID="dev-qr" kind="secondary" label="개발: 더미 PC의 QR 받기" onPress={async () => void onQr(await devFetchQr())} />
            ) : (
              <StepHint testID="pair-hint">QR이 보이면 저절로 넘어가요</StepHint>
            )
          ) : (
            <Button testID="pair-camera" label={camera.label('카메라 켜기')} onPress={camera.open} />
          )
        }
        art={<PairArt active camera={camera.granted ? <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={(e) => void onQr(e.data)} /> : undefined} />}
      />
    );
  }

  if (phase === 'scan') {
    return (
      <Frame sheet={relink} step={1} title={relink ? '다시 연결' : 'PC와 연결'} onBack={onDone} backLabel="취소" scroll={false} testID="pair-scan">
        {relink ? (
          <T v="body">PC의 [폰 연결]을 누르고 뜬 QR을 찍어 주세요.</T>
        ) : (
          <View style={{ gap: space.s2 }}>
            <T v="strong">PC 화면의 QR을 찍어 주세요</T>
            <T v="sub" c="ink2">QR이 안 보이면 PC의 {BRAND} 왼쪽 아래 [폰 연결]을 눌러 주세요.</T>
          </View>
        )}
        {camera.granted ? (
          <View style={[st.scanner, relink && st.scannerFill, { backgroundColor: p.camera }]}>
            <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={(e) => void onQr(e.data)} />
            <View pointerEvents="none" style={st.reticle}>
              {(['tl', 'tr', 'bl', 'br'] as const).map((c) => (
                <View key={c} style={[st.corner, st[c], { borderColor: p.onCamera }]} />
              ))}
            </View>
          </View>
        ) : (
          <View style={[st.scanner, relink && st.scannerFill, st.center, { backgroundColor: p.tint, gap: space.s4, padding: space.s6 }]}>
            <T v="sub" c="ink2" center>
              QR을 찍으려면 카메라가 필요해요. 찍은 화면은 저장하지 않아요.
            </T>
            <Button small label={camera.label('카메라 허용')} onPress={camera.open} />
          </View>
        )}
        {DEV_LOCAL && <Button testID="dev-qr" kind="quiet" label="개발: 더미 PC의 QR 받기" onPress={async () => void onQr(await devFetchQr())} />}
      </Frame>
    );
  }

  if (phase === 'warn') {
    return (
      <Frame
        sheet={relink}
        step={1}
        title={relink ? '다시 연결' : 'PC와 연결'}
        footer={
          <>
            <Button testID="warn-stop" label="중단" onPress={stop} />
            <Button testID="warn-continue" kind="quiet" label="내가 등록한 PC예요. 계속" onPress={() => pendingRef.current && setPhase(afterCheck(pendingRef.current))} />
          </>
        }
      >
        <View style={{ gap: space.s3 }}>
          <StatusDot tone="attention" label="오늘 등록된 PC예요" />
          <T v="body">직접 등록한 PC가 아니면 여기서 중단하세요.</T>
          <T v="sub" c="ink2">
            중단하면 이 폰에 연결 정보를 남기지 않아요. 계정에 다른 기기가 있으면 그 기기와 메일로도 알려요.
          </T>
        </View>
      </Frame>
    );
  }

  if (phase === 'sas' && sas) {
    return (
      <Frame sheet step={2} title={relink ? '다시 연결' : 'PC와 연결'} testID="pair-sas" onBack={onboarding?.onBack ?? onDone}>
        <View style={{ gap: space.s2 }}>
          <T v="strong">PC 화면에 이 숫자를 넣어 주세요</T>
          <T v="sub" c="ink2">
            넣으면 이 화면이 저절로 넘어가요.
          </T>
        </View>
        <View style={[st.sasBox, { backgroundColor: p.tint }]} accessible accessibilityLabel={`확인 숫자 ${sas.split('').join(' ')}`}>
          <T v="sas" testID="sas-code">
            {sas.slice(0, 3)} {sas.slice(3)}
          </T>
        </View>
        <Notice>이 숫자는 PC 화면에만 넣어 주세요. 전화나 문자로 묻는 사람에게는 알려 주지 마세요.</Notice>
      </Frame>
    );
  }


  if (phase === 'switch' && pendingRef.current) {
    const next = pendingRef.current.identity.desktopName ?? 'PC';
    return (
      <Frame
        sheet
        title="다시 연결"
        step={1}
        testID="pair-switch"
        onBack={stop}
        footer={
          <>
            <Button testID="switch-yes" label="바꾸기" onPress={() => pendingRef.current && void save(pendingRef.current)} />
            <Button testID="switch-no" kind="quiet" label="그대로 두기" onPress={stop} />
          </>
        }
      >
        <T v="strong">{next}로 바꿀까요?</T>
        <T v="sub" c="ink2">
          폰은 PC 하나와만 이어져요. 바꾸면 {prev?.desktopName ?? '지금 PC'}와는 끊겨요.
        </T>
      </Frame>
    );
  }

  if (phase === 'done' && relink) return <RelinkDone onDone={finish} />;

  if (phase === 'done') {
    const pair = s.data.pair;
    const notMine = pair ? () => confirmLeaveThisPhone({ pair, keys: s.keys, onReset }) : undefined;
    return <PairedScene onStart={finish} onNotMine={notMine} account={pair?.accountEmail ?? null} pcName={pair?.desktopName ?? null} />;
  }

  if (phase === 'failed') {
    return (
      <Frame
        sheet={relink}
        step={1}
        title={relink ? '다시 연결' : 'PC와 연결'}
        footer={
          <>
            <Button
              label="다시 찍기"
              onPress={() => {
                scanned.current = false;
                setFail(null);
                setPhase('scan');
              }}
            />
            {!onboarding && <Button kind="quiet" label="닫기" onPress={onDone} />}
          </>
        }
      >
        <View style={{ gap: space.s3 }}>
          <T v="strong">연결하지 못했어요</T>
          <Notice>{FAIL[fail ?? 'handshake']}</Notice>
        </View>
      </Frame>
    );
  }

  return (
    <Frame sheet step={2} title={relink ? '다시 연결' : 'PC와 연결'} onBack={onboarding?.onBack ?? onDone} testID="pair-working">
      <StatusDot busy label="PC와 연결하는 중" />
    </Frame>
  );
}

type FrameProps = { sheet: boolean; step?: number; title?: string; onBack?: () => void; backLabel?: string; footer?: ReactNode; scroll?: boolean; testID?: string; children: ReactNode };

/** 처음 연결은 화면, 다시 연결은 지금 화면 위 바텀시트. 단계는 시트 하나 안에서 내용만 바뀐다. */
function Frame({ sheet, step, ...rest }: FrameProps) {
  if (!sheet) return <Screen {...rest} />;
  return <SheetFrame step={step} {...rest} />;
}

const RELINK_STEPS = 3;

function SheetFrame({ step = 1, title, onBack, footer, testID, children }: Omit<FrameProps, 'sheet'>) {
  const close = onBack ?? (() => undefined);
  return (
    <Sheet
      title={title ?? '다시 연결'}
      step={`${step}/${RELINK_STEPS}`}
      onClose={close}
      inline
      a11yClose="다시 연결 닫기"
      testID={testID}
      footer={footer}
    >
      {children}
    </Sheet>
  );
}

function RelinkDone({ onDone }: { onDone: () => void }) {
  useEffect(() => {
    success();
    const t = setTimeout(onDone, 1200);
    return () => clearTimeout(t);
  }, [onDone]);
  return (
    <SheetFrame step={3} title="다시 연결" testID="pair-done" footer={<Button label="확인" onPress={onDone} />}>
      <StatusDot tone="accent" label="다시 연결했어요" />
    </SheetFrame>
  );
}


function PairedScene({ onStart, onNotMine, account, pcName }: { onStart: () => void; onNotMine?: () => void; account: string | null; pcName: string | null }) {
  const lines = identityLines({ accountEmail: account, desktopName: pcName });
  useEffect(() => success(), []);
  return (
    <OnboardingStep
      testID="pair-done"
      title="연결됐어요"
      body="이제 폰에서 PC에 일을 시키고, 발급을 승인하고, 현금 매출을 보낼 수 있어요."
      action={
        <View style={st.doneActions}>
          <Button testID="pair-start" label="시작하기" onPress={onStart} />
          {onNotMine && <Button testID="pair-not-mine" kind="quiet" label="내 계정이 아니에요" onPress={onNotMine} />}
        </View>
      }
      art={<LinkedArt active pcName={lines.pc} account={lines.account ?? undefined} />}
    />
  );
}

const CORNER = 28;
const st = StyleSheet.create({
  scanner: { width: '100%', aspectRatio: 1, borderRadius: radius.xl, overflow: 'hidden' },
  scannerFill: { flex: 1, aspectRatio: undefined, borderRadius: radius.lg },
  center: { alignItems: 'center', justifyContent: 'center' },
  reticle: { position: 'absolute', top: '18%', left: '18%', right: '18%', bottom: '18%' },
  corner: { position: 'absolute', width: CORNER, height: CORNER, borderColor: '#fff' },
  tl: { top: 0, left: 0, borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: 10 },
  tr: { top: 0, right: 0, borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: 10 },
  bl: { bottom: 0, left: 0, borderBottomWidth: 3, borderLeftWidth: 3, borderBottomLeftRadius: 10 },
  br: { bottom: 0, right: 0, borderBottomWidth: 3, borderRightWidth: 3, borderBottomRightRadius: 10 },
  doneActions: { gap: space.s1 },
  sasBox: { alignItems: 'center', paddingVertical: space.s7, borderRadius: radius.lg },
});
