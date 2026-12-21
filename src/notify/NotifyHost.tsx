import { useEffect, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQueue } from '../queueStore';
import { useSession } from '../session';
import { radius, space, usePalette } from '../theme';
import { T, bigWon, tap } from '../ui/kit';
import { DEFAULT_PREFS, runEvents, wakeOn, type RunEvent } from './events';
import { cancelMoney, configureNotifications, notifyNow, onOpened } from './local';
import { lastNotices, noticesOf } from './inbox';
import type { Job } from '../queue';

const newApprovals = (prev: readonly Job[], next: readonly Job[]): Job[] => {
  const before = new Set(prev.filter((j) => j.gate && j.state === 'approval').map((j) => j.id));
  return next.filter((j) => j.gate && j.state === 'approval' && !before.has(j.id));
};

const SHOW_MS = 6000;

export function NotifyHost({ onOpen, onMoney, onRunScreen, preview }: {
  onOpen: (jobId: string) => void;
  onMoney: () => void;
  onRunScreen?: boolean;
  preview?: RunEvent;
}) {
  const s = useSession();
  const q = useQueue();
  const prefs = s.data.notify ?? DEFAULT_PREFS;
  const [banner, setBanner] = useState<RunEvent | null>(preview ?? null);
  const prev = useRef<Job[]>(q.jobs);
  const watching = onRunScreen ? q.focus?.id ?? null : null;
  const opened = useRef({ onOpen, onMoney, setFocus: q.setFocus });
  opened.current = { onOpen, onMoney, setFocus: q.setFocus };

  useEffect(() => {
    configureNotifications();
    return onOpened((data) => {
      if (data.open === 'money') opened.current.onMoney();
      else if (data.open === 'run' && typeof data.jobId === 'string') {
        opened.current.setFocus(data.jobId);
        opened.current.onOpen(data.jobId);
      }
    });
  }, []);

  useEffect(() => {
    void cancelMoney();
  }, []);

  const notices = noticesOf(s.data.pcCopy);
  useEffect(() => {
    if (notices.length) void s.update((d) => ({ ...d, noticeLast: { ...d.noticeLast, ...lastNotices(undefined, noticesOf(d.pcCopy)) } }));
  }, [notices.map((n) => `${n.id}|${n.text}`).join()]);

  useEffect(() => {
    const evs = runEvents(prev.current, q.jobs);
    const asks = newApprovals(prev.current, q.jobs);
    prev.current = q.jobs;
    const told = [...asks.map((j) => ({ k: 'gate' as const, text: `승인이 필요해요, ${j.title}${j.amount !== null ? ` ${bigWon(j.amount)}` : ''}` })), ...evs.map((e) => ({ k: e.kind === 'myTurn' ? ('gate' as const) : ('end' as const), text: `${e.title}, ${e.line}` }))];
    if (told.length) void s.update((d) => ({ ...d, noticeLast: { ...d.noticeLast, ...Object.fromEntries(told.map((t) => [t.k, t.text])) } }));
    const shown = evs.filter((e) => (e.kind === 'myTurn' ? wakeOn(prefs) : prefs.run));
    const ev = shown[shown.length - 1];
    if (!ev) return;
    if (AppState.currentState === 'active') {
      if (ev.jobId !== watching) setBanner(ev);
    } else {
      for (const e of shown) void notifyNow(e.os, { open: 'run', jobId: e.jobId });
    }
  }, [q.jobs, prefs.run, prefs.wake, watching]);

  useEffect(() => {
    if (!banner || preview) return;
    const t = setTimeout(() => setBanner(null), SHOW_MS);
    return () => clearTimeout(t);
  }, [banner, preview]);

  if (!banner) return null;
  return (
    <Banner
      ev={banner}
      onPress={() => {
        tap();
        setBanner(null);
        q.setFocus(banner.jobId);
        onOpen(banner.jobId);
      }}
      onClose={() => setBanner(null)}
    />
  );
}

export function Banner({ ev, onPress, onClose }: { ev: RunEvent; onPress: () => void; onClose: () => void }) {
  const p = usePalette();
  const inset = useSafeAreaInsets();
  const attention = ev.kind === 'myTurn' || ev.kind === 'verify';
  return (
    <View pointerEvents="box-none" style={[st.wrap, { top: inset.top + space.s2 }]}>
      <Pressable
        testID="notify-banner"
        accessibilityRole="alert"
        accessibilityLabel={`${ev.title}. ${ev.line}`}
        accessibilityHint="누르면 진행 화면을 열어요"
        onPress={onPress}
        style={({ pressed }) => [st.card, { backgroundColor: pressed ? p.sunken : p.overlay, shadowColor: p.ink }]}
      >
        <View style={{ flex: 1, gap: 2 }}>
          <T v="subStrong" c={attention ? 'attention' : 'ink'}>
            {ev.title}
          </T>
          <T v="meta" c="ink2" lines={2}>
            {ev.line}
          </T>
        </View>
        <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="알림 닫기" testID="notify-banner-close" style={st.close}>
          <T v="meta" c="ink3">
            닫기
          </T>
        </Pressable>
      </Pressable>
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { position: 'absolute', left: space.s4, right: space.s4 },
  card: { flexDirection: 'row', alignItems: 'center', gap: space.s3, borderRadius: radius.lg, paddingVertical: space.s3, paddingLeft: space.s4, paddingRight: space.s3, shadowOpacity: 0.1, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 4 },
  close: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
});
