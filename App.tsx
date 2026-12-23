import * as SplashScreen from 'expo-splash-screen';
import SaxNative from './modules/sax-native/src/SaxNativeModule';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform, StyleSheet, View } from 'react-native';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { LOCK_AFTER_MS, LOCK_DRAIN_MS } from './src/config';
import { drained, endEpoch } from './src/inflight';
import { clearDeviceToken } from './src/net/devauth';
import { closeOfflineChat } from './src/offline/device';
import { ensureFreshInstall, forget, markOnboarded, type DeviceKeys } from './src/keyring';
import { sweepCaptureTemps } from './src/storage/files';
import { sweepTemps as sweepDocTemps } from './src/docs/box';
import { CaptureScreen } from './src/screens/CaptureScreen';
import { CashScreen } from './src/screens/CashScreen';
import { DevicesScreen } from './src/screens/DevicesScreen';
import { LockScreen } from './src/screens/LockScreen';
import { ONBOARDING_LAST, OnboardingScreen } from './src/screens/OnboardingScreen';
import { MainScreen, type MainRoute, type Tab } from './src/screens/MainScreen';
import { PairScreen } from './src/screens/PairScreen';
import { QueueScreen } from './src/screens/QueueScreen';
import { QueueProvider } from './src/queueStore';
import { ApprovalHost } from './src/screens/ApprovalHost';
import { BillingAskHost } from './src/screens/BillingAskHost';
import { SimpleAuthHost } from './src/screens/SimpleAuthHost';
import { NotifyHost } from './src/notify/NotifyHost';
import { PushHost } from './src/notify/PushHost';
import { installWakeTap } from './src/notify/push';
import { showCard } from './src/cardFocus';
import { TextSizeHost } from './src/ui/TextSizeHost';
import { BizRegScreen } from './src/screens/BizRegScreen';
import { RunScreen } from './src/screens/RunScreen';
import { SessionProvider } from './src/session';
import { TourSession } from './src/tour/TourSession';
import { loadData, type AppData } from './src/storage/state';
import { usePalette } from './src/theme';
import { T } from './src/ui/kit';

type Route = 'tabs' | MainRoute;

SplashScreen.preventAutoHideAsync().catch(() => {});
installWakeTap();

export default function App() {
  const p = usePalette();
  const [boot, setBoot] = useState<{ hasDevice: boolean; onboarded: boolean } | null>(null);
  const [unlocked, setUnlocked] = useState<{ keys: DeviceKeys; data: AppData } | null>(null);
  const [stack, setStack] = useState<Route[]>(['tabs']);
  const [firstPair, setFirstPair] = useState(false);
  const [review, setReview] = useState(false);
  const [tour, setTour] = useState(false);
  const [splashGone, setSplashGone] = useState(false);
  const [tab, setTab] = useState<Tab>('home');
  const [cover, setCover] = useState(false);
  const [bootErr, setBootErr] = useState(false);
  const bgAt = useRef<number | null>(null);
  const keysRef = useRef<DeviceKeys | null>(null);
  const settling = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    sweepCaptureTemps();
    sweepDocTemps();
    ensureFreshInstall().then(setBoot, () => setBootErr(true));
  }, []);

  const lock = useCallback(() => {
    void SaxNative?.closePreview?.();
    const k = keysRef.current;
    clearDeviceToken();
    closeOfflineChat();
    settling.current = drained(LOCK_DRAIN_MS).then(() => {
      endEpoch();
      forget(k);
    });
    keysRef.current = null;
    setUnlocked(null);
    setTour(false);
    setStack(['tabs']);
    setTab('home');
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') {
        setCover(false);
        if (bgAt.current !== null && Date.now() - bgAt.current >= LOCK_AFTER_MS && !tour) lock();
        bgAt.current = null;
      } else {
        setCover(true);
        if (st === 'background' && bgAt.current === null) bgAt.current = Date.now();
      }
    });
    return () => sub.remove();
  }, [lock, tour]);

  const onUnlocked = async (keys: DeviceKeys, created = false) => {
    await settling.current;
    keysRef.current = keys;
    let data: AppData;
    try {
      data = await loadData(keys.fileKey);
    } catch {
      forget(keys);
      keysRef.current = null;
      setBootErr(true);
      return;
    }
    setBoot({ hasDevice: true, onboarded: true });
    if (created && !data.pair) {
      setFirstPair(true);
      setStack(['tabs', 'pair']);
    }
    setUnlocked({ keys, data });
  };

  let body;
  if (bootErr) body = <View style={st.center}><T c="attention">저장된 내용을 열지 못했어요. 앱을 완전히 끝낸 뒤 다시 열어 주세요.</T></View>;
  else if (!boot) body = <View style={[st.fill, { backgroundColor: p.canvas }]} />;
  else if (review)
    body = <OnboardingScreen start={ONBOARDING_LAST} onDone={() => setReview(false)} />;
  else if (!unlocked && !boot.hasDevice && !boot.onboarded)
    body = (
      <OnboardingScreen
        fromSplash
        revealed={splashGone}
        onDone={() => {
          void markOnboarded();
          setBoot({ hasDevice: false, onboarded: true });
        }}
      />
    );
  else if (!unlocked) body = <LockScreen firstRun={!boot.hasDevice} onUnlocked={(k, created) => void onUnlocked(k, created)} onReset={() => setBoot({ hasDevice: false, onboarded: true })} />;
  else {
    const route = stack[stack.length - 1] ?? 'tabs';
    const startTour = () => {
      setTour(true);
      setTab('home');
      setStack(['tabs']);
    };
    const go = (r: MainRoute) => {
      if (tour && (r === 'pair' || r === 'devices')) {
        setTour(false);
        setTab('home');
        return setStack(['tabs', 'pair']);
      }
      setStack((x) => [...x, r]);
    };
    const back = () => setStack((x) => (x.length > 1 ? x.slice(0, -1) : x));
    const home = () => {
      setTab('home');
      setStack(['tabs']);
    };
    const Session = tour ? TourSession : SessionProvider;
    body = (
      <Session keys={unlocked.keys} initial={unlocked.data}>
        <TextSizeHost>
        <QueueProvider>
        {}
        {(route === 'tabs' || (route === 'pair' && !firstPair)) && <MainScreen tab={tab} onTab={setTab} go={go} onTour={startTour} />}
        {route === 'pair' && (
          <View style={firstPair ? { flex: 1 } : StyleSheet.absoluteFill}>
          <PairScreen
            onDone={() => {
              setFirstPair(false);
              home();
            }}
            onReset={() => {
              setFirstPair(false);
              lock();
              setBoot({ hasDevice: false, onboarded: true });
            }}
            onboarding={
              firstPair
                ? { onBack: () => setReview(true), onTour: startTour }
                : undefined
            }
          />
          </View>
        )}
        {route === 'capture' && <CaptureScreen onDone={back} />}
        {route === 'cash' && <CashScreen onDone={back} />}
        {route === 'queue' && <QueueScreen onDone={back} onConnection={() => go('devices')} onOpen={(j) => (j.run ? go('run') : home())} />}
        {route === 'run' && (
          <RunScreen
            onDone={back}
            onDoc={() => {
              setTab('docs');
              setStack(['tabs']);
            }}
            onRecords={() => {
              setTab('records');
              setStack(['tabs']);
            }}
          />
        )}
        {route === 'bizreg' && <BizRegScreen onDone={back} onSaved={back} onUseExisting={back} />}
        {route === 'devices' && (
          <DevicesScreen
            onDone={back}
            onPair={() => go('pair')}
            onReset={() => {
              lock();
              setBoot({ hasDevice: false, onboarded: true });
            }}
          />
        )}
        <ApprovalHost />
        {!tour && <PushHost
          onQueue={() => setStack((x) => (x[x.length - 1] === 'queue' ? x : [...x, 'queue']))}
          onRun={() => setStack((x) => (x[x.length - 1] === 'run' ? x : [...x, 'run']))}
          onCard={(id) => {
            setTab('home');
            setStack(['tabs']);
            showCard(id);
          }}
        />}
        <SimpleAuthHost />
        {!tour && Platform.OS === 'android' && <BillingAskHost />}
        {!tour && <NotifyHost
          onRunScreen={route === 'run'}
          onOpen={() => setStack((x) => (x[x.length - 1] === 'run' ? x : [...x, 'run']))}
          onMoney={() => {
            setTab('money');
            setStack(['tabs']);
          }}
        />}
        </QueueProvider>
        </TextSizeHost>
      </Session>
    );
  }

  const ready = bootErr || !!boot;
  const fresh = !!boot && !boot.hasDevice && !boot.onboarded;
  useEffect(() => {
    if (!ready) return;
    let id = 0;
    if (fresh) SplashScreen.setOptions({ fade: false, duration: 0 });
    const t = setTimeout(() => {
      id = requestAnimationFrame(() => {
        SplashScreen.hideAsync()
          .catch(() => {})
          .finally(() => setSplashGone(true));
      });
    }, 0);
    return () => {
      clearTimeout(t);
      cancelAnimationFrame(id);
    };
  }, [ready, fresh]);

  return (
    <SafeAreaProvider>
      <KeyboardProvider>
      <StatusBar style="auto" />
      {body}
      {cover && <View style={[StyleSheet.absoluteFill, { backgroundColor: p.canvas }]} testID="privacy-cover" />}
      </KeyboardProvider>
    </SafeAreaProvider>
  );
}

const st = StyleSheet.create({
  fill: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
});
