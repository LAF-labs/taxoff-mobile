
import type { PhoneGate } from './approval';
import type { CertPortal } from '../vendor/sax-chat-core/src/cert-docs.ts';
import type { RunView } from './run';

export const EXPIRE_MS = 72 * 3_600_000;

export type JobState =
  | 'entrusted'
  | 'phoneWaiting'
  | 'confirmStart'
  | 'running'
  | 'approval'
  | 'needPc'
  | 'verify'
  | 'expired'
  | 'done';

export type NeedPcReason = 'notApprover';

export interface Job {
  id: string;
  title: string;
  amount: number | null;
  createdAt: number;
  state: JobState;
  reason?: NeedPcReason;
  gate?: PhoneGate;
  run?: RunView;
  pcOnly?: boolean;
  sent?: boolean;
  /** PC가 아직 받았다고 하지 않은 일: 폰에 있음, 큐에 맡김, PC로 보냄. */
  out?: 'held' | 'queued' | 'sent';
  /** PC 소식이 끊긴 채 멈춰 있는 일: 도는 표시 대신 보일 까닭 한 줄. */
  silent?: string;
  lost?: boolean;
  wait?: 'pcBusy' | 'newDay';
  /** 증명서 발급(ADR-074 결정 3): 카드에 보일 사용 용도, 제출처, 주민번호 공개 */
  cert?: Array<{ label: string; value: string }>;
  portal?: CertPortal;
  address?: string;
  /** 세금계산서 발급: 끝나기 전 카드에 보일 값 */
  issue?: { supply: number; tax: number; item: string };
  itemId?: string;
  waitDay?: string;
}

export interface DoneJob {
  title: string;
  finishedAt: number;
}

const ORDER: JobState[] = ['confirmStart', 'approval', 'needPc', 'verify', 'running', 'entrusted', 'phoneWaiting', 'expired', 'done'];

export type JobAction = 'cancel' | 'progress' | 'approve' | 'retry' | 'result' | 'dismiss' | 'redate';
const STATE_ACTION: Record<JobState, { key: JobAction; label: string } | null> = {
  entrusted: { key: 'cancel', label: '취소' },
  phoneWaiting: { key: 'cancel', label: '취소' },
  confirmStart: { key: 'cancel', label: '빼기' },
  running: { key: 'progress', label: '진행 보기' },
  approval: { key: 'approve', label: '승인 열기' },
  needPc: null,
  verify: { key: 'progress', label: '자세히' },
  expired: { key: 'retry', label: '다시 맡기기' },
  done: { key: 'result', label: '결과 보기' },
};

export const isClosedJob = (job: Job, state: JobState): boolean => !job.lost && actionFor(job, state)?.key === 'dismiss';

export function actionFor(job: Job, state: JobState): { key: JobAction; label: string } | null {
  if (state === 'entrusted' && job.sent) return null;
  if (state === 'verify' && job.lost) return { key: 'dismiss', label: '치우기' };
  if (state === 'needPc' && job.pcOnly && job.run) return { key: 'dismiss', label: '치우기' };
  if (job.wait === 'newDay') return { key: 'redate', label: '오늘 날짜로 맡기기' };
  return STATE_ACTION[state];
}

/** 카드가 이 상태에서 내미는 단추들. 큐 화면이 그리는 단추와 큐가 받아 주는 동작이 이 하나를 본다. */
export function actionsFor(job: Job, state: JobState): JobAction[] {
  const a = actionFor(job, state);
  if (!a) return [];
  return a.key === 'redate' ? ['redate', 'cancel'] : [a.key];
}

export function stateAt(job: Job, now: number): JobState {
  const waiting = job.state === 'entrusted' || job.state === 'phoneWaiting';
  return waiting && now - job.createdAt >= EXPIRE_MS ? 'expired' : job.state;
}

export function groupJobs(jobs: Job[], now: number): Array<{ state: JobState; jobs: Job[] }> {
  return ORDER.map((state) => ({ state, jobs: jobs.filter((j) => stateAt(j, now) === state).sort((a, b) => a.createdAt - b.createdAt) })).filter((g) => g.jobs.length > 0);
}

export function queueCounts(jobs: Job[], now: number): { approvals: number; backlog: number } {
  let approvals = 0;
  let backlog = 0;
  for (const j of jobs) {
    const s = stateAt(j, now);
    if (s === 'approval') approvals++;
    else if (s !== 'expired' && s !== 'done') backlog++;
  }
  return { approvals, backlog };
}

/** 카드에 없는 동작(이미 끝난 일을 다시 맡기기 등)은 받지 않는다. */
export function applyAction(jobs: Job[], id: string, action: JobAction, now: number): Job[] {
  const job = jobs.find((j) => j.id === id);
  if (!job || !actionsFor(job, stateAt(job, now)).includes(action)) return jobs;
  if (action === 'cancel') return jobs.filter((j) => j.id !== id);
  if (action === 'retry') return jobs.map((j) => (j.id === id ? { ...j, state: 'entrusted' as const, createdAt: now } : j));
  return jobs;
}

export function startAll(jobs: Job[], now: number): Job[] {
  return jobs.map((j) => (stateAt(j, now) === 'confirmStart' ? { ...j, state: 'running' as const } : j));
}
