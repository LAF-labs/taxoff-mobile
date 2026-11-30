import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import { crashReport, type CrashKind, type CrashReport } from '@sax/redaction';
import { APP_VERSION, BETA_BUILD, PUBLIC_ORIGIN } from './config';

const INSTALL = new File(Paths.cache, 'crash-install.json');
const PENDING = new File(Paths.cache, 'crash-pending.json');
const PER_LAUNCH = 20;
const seen = new Set<string>();

const kstDay = (ms: number) => new Date(ms + 9 * 3600_000).toISOString().slice(0, 10);

function readJson<T>(f: File): T | null {
  try {
    return f.exists ? (JSON.parse(f.textSync()) as T) : null;
  } catch {
    return null;
  }
}

function installId(): string {
  const day = kstDay(Date.now());
  const cur = readJson<{ day?: unknown; id?: unknown }>(INSTALL);
  if (cur?.day === day && typeof cur.id === 'string' && /^[0-9a-f]{16}$/.test(cur.id)) return cur.id;
  const id = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');
  INSTALL.write(JSON.stringify({ day, id }));
  return id;
}

const post = (r: CrashReport) => fetch(`${PUBLIC_ORIGIN}/v1/crash-reports`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(r) }).then((res) => res.status === 202 || res.status === 400);

function report(kind: CrashKind, err: unknown, code = ''): CrashReport | null {
  if (seen.size >= PER_LAUNCH) return null;
  const r = crashReport({ platform: 'ios', build: 'beta', app: APP_VERSION, os: `iOS ${String(Platform.Version)}`, install: installId() }, kind, err, code);
  const key = [r.kind, r.name, r.message, r.code, r.frames[0] ?? ''].join('|');
  if (seen.has(key)) return null;
  seen.add(key);
  return r;
}

function keepForNextLaunch(r: CrashReport): void {
  const list = readJson<CrashReport[]>(PENDING) ?? [];
  PENDING.write(JSON.stringify([...list, r].slice(-PER_LAUNCH)));
}

async function sendPending(): Promise<void> {
  const list = readJson<CrashReport[]>(PENDING);
  if (!list?.length) return;
  const sent = new Set<string>();
  for (const r of list) if (await post(r).catch(() => false)) sent.add(JSON.stringify(r));
  const left = (readJson<CrashReport[]>(PENDING) ?? []).filter((r) => !sent.has(JSON.stringify(r)));
  if (left.length) PENDING.write(JSON.stringify(left));
  else if (PENDING.exists) PENDING.delete();
}

/** 베타 판(TestFlight)에서 잡히지 않은 JS 오류와 거부를 보낸다. 앱을 끝내는 오류는 파일에 남겼다가 다음에 켤 때 보낸다. */
export function installCrashReporting(): void {
  if (__DEV__ || !BETA_BUILD) return;
  const prev = ErrorUtils.getGlobalHandler();
  ErrorUtils.setGlobalHandler((e: unknown, isFatal?: boolean) => {
    try {
      const r = report(isFatal ? 'phone.js.fatal' : 'phone.js.error', e);
      if (r && isFatal) keepForNextLaunch(r);
      else if (r) void post(r).catch(() => false);
    } finally {
      prev(e, isFatal);
    }
  });
  const hermes = (globalThis as { HermesInternal?: { enablePromiseRejectionTracker?: (o: { allRejections: boolean; onUnhandled: (id: number, e: unknown) => void }) => void } }).HermesInternal;
  hermes?.enablePromiseRejectionTracker?.({
    allRejections: true,
    onUnhandled: (_id, e) => {
      const r = report('phone.js.error', e, 'unhandled_rejection');
      if (r) void post(r).catch(() => false);
    },
  });
  void sendPending().catch(() => {});
}
