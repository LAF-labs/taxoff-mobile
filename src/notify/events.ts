import type { Job } from '../queue';
import { pcTurnOf, type RunView } from '../run.ts';
import { PORTAL_NAME } from '../../vendor/sax-chat-core/src/cert-docs.ts';

export type NotifyKind = 'myTurn' | 'done' | 'stopped' | 'verify' | 'refused';

export interface NotifyPrefs {
  run: boolean;
  money?: boolean;
  wake?: boolean;
}
export const DEFAULT_PREFS: NotifyPrefs = { run: true, wake: true };
export const wakeOn = (p: NotifyPrefs | undefined): boolean => p?.wake !== false;

export interface RunEvent {
  jobId: string;
  kind: NotifyKind;
  title: string;
  line: string;
  os: { title: string; body: string };
}

function kindOf(r: RunView | undefined): NotifyKind | null {
  if (!r) return null;
  switch (r.kind) {
    case 'myTurn':
      return 'myTurn';
    case 'done':
      return 'done';
    case 'stopped':
      return 'stopped';
    case 'verify':
      return 'verify';
    case 'refused':
      return 'refused';
    default:
      return null;
  }
}

const COPY: Record<NotifyKind, { title: string; os: string }> = {
  myTurn: { title: '내 차례예요', os: '홈택스 로그인을 확인해 주세요' },
  done: { title: '세금계산서를 발급했어요', os: '승인번호를 앱에서 볼 수 있어요' },
  stopped: { title: '발급을 멈췄어요', os: '아무것도 발급하지 않았어요. 앱에서 이유를 볼 수 있어요' },
  verify: { title: '발급됐는지 확인이 필요해요', os: '홈택스 발급목록에서 직접 확인해 주세요' },
  refused: { title: 'PC가 발급을 시작하지 못했어요', os: '앱에서 이유를 볼 수 있어요' },
};

function copyOf(job: Job, kind: NotifyKind): { title: string; os: string } {
  const c = COPY[kind];
  if (!job.cert) return c;
  const portal = PORTAL_NAME[job.portal ?? 'hometax'];
  if (kind === 'done') return { title: '증명서를 발급했어요', os: '문서함에서 볼 수 있어요' };
  if (kind === 'myTurn') return { ...c, os: `${portal} 로그인을 확인해 주세요` };
  if (kind === 'verify') return { ...c, os: `${portal} 발급목록에서 직접 확인해 주세요` };
  return c;
}

function lineOf(job: Job, kind: NotifyKind): string {
  const r = job.run;
  if (kind === 'myTurn' && r?.kind === 'myTurn') {
    if (r.auth.method === 'pc') return `${job.title}. ${pcTurnOf(r.auth.code).short}`;
    return r.auth.method === 'cert' ? `${job.title}. 인증서 비밀번호가 필요해요` : `${job.title}. 간편인증을 승인해 주세요`;
  }
  return job.title;
}

export function runEvents(prev: readonly Job[], next: readonly Job[]): RunEvent[] {
  const before = new Map(prev.map((j) => [j.id, kindOf(j.run)]));
  const out: RunEvent[] = [];
  for (const j of next) {
    const k = kindOf(j.run);
    if (!k) continue;
    if (!before.has(j.id)) continue;
    if (before.get(j.id) === k) continue;
    const c = copyOf(j, k);
    const ended = j.run?.kind === 'verify' && j.run.again ? '발급됐는지 확인하지 못했어요.' : null;
    out.push({ jobId: j.id, kind: k, title: c.title, line: ended ? `${j.title}. ${ended}` : lineOf(j, k), os: { title: c.title, body: ended ?? c.os } });
  }
  return out;
}
