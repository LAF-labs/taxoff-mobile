import { amendCmd, certCmd, checkIssueRequest, issueCmd, type CmdAckBody, type CmdAckState, type CmdRejectReason, type CmdRunBody, type GateRequestBody, type GateResolvedBody, type GateResolvedBy, type GateResponseBody, type PhoneAmendRequest, type PhoneCertRequest, type PhoneIssueRequest, type RunEventBody, type RunPhase, type RunResult } from '../vendor/sax-remote/src/index.ts';
import type { PhoneGate } from './approval';
import { EXPIRE_MS, type Job, type NeedPcReason } from './queue.ts';
import { certDocByCode, type CertPortal } from '../vendor/sax-chat-core/src/cert-docs.ts';
import { ADDRESS_ASK, PASS_CARRIERS, STEPS, STOP_BY_CODE, simpleAppOf, type AddressAsk, type RunView, type Step } from './run.ts';
import { joinShown, shown } from './ui/text.ts';
import { kstDay } from './kst.ts';

export interface PhoneCmd {
  cmdId: string;
  req: PhoneIssueRequest;
  /** 수정세금계산서(ADR-058 결정 8)면 사장님이 카드에서 고른 사유와 고친 값. 있으면 req 대신 이것을 보낸다(req는 거래처와 날짜 기록용). */
  amend?: PhoneAmendRequest;
  /** 홈택스 증명서(ADR-074 결정 3)면 그 플레이북과 카드에서 고른 값. 있으면 req 대신 이것을 보낸다. */
  cert?: PhoneCertRequest & { rows: Array<{ label: string; value: string }> };
  /** PC에서 시작한 발급의 승인 요청으로 폰이 만든 항목(ADR-074 결정 2). PC에 cmd.run으로 보내지 않는다. */
  fromPc?: true;
  /** 진행 카드와 기록에 보일 제목(수정이면 "거래처 세금계산서 고치기"). 없으면 "거래처 세금계산서". */
  title?: string;
  /** 이 일을 맡긴 대화 카드. 맡긴 뒤에는 진행 카드 하나만 보인다. */
  itemId?: string;
  cpName: string;
  total: number;
  createdAt: number;
  sentAt?: number;
  /** PC가 꺼져 있어 릴레이 큐에 맡긴 때. PC는 켜지자마자 큐에서 받아 시작한다. */
  queuedAt?: number;
  /** 큐에 넣어 본 때. 답을 못 받았어도 들어갔을 수 있어 폰에서 거두지 않는다. */
  queueTriedAt?: number;
  ack?: CmdAckState;
  runId?: string;
  reason?: CmdRejectReason | 'issue_date_stale';
  pcOld?: boolean;
  pcSwitched?: true;
  phase?: RunPhase;
  at?: number;
  code?: string;
  /** PC가 발급 결과를 모른다고 한 적이 있다(in_doubt). 그 뒤 멈춤은 PC가 발급목록에서 발급 안 됨을 확인한 것이다. */
  doubted?: true;
  /** 발급됐는지 확인을 끝낼 때. PC가 알려 준 때를 따르고, 알려 주지 않으면 폰이 정한다. */
  checkUntil?: number;
  /** 마지막 사건을 폰이 받은 때(at은 PC 시계). */
  heardAt?: number;
  turn?: boolean;
  resumeAt?: number;
  resumeSentAt?: number;
  simpleReq?: string;
  simpleOut?: string;
  simpleOutSentAt?: number;
  simpleApp?: string;
  simpleFailed?: boolean;
  addr?: AddressAsk;
  addrOut?: string;
  addrOutSentAt?: number;
  addrLine?: string;
  deadline?: number;
  attempt?: number;
  result?: RunResult;
  rev?: number;
  resolvedBy?: GateResolvedBy;
  gate?: CmdGate;
  answer?: CmdAnswer;
  refresh?: string;
  retryAt?: number;
  retries?: number;
}

export interface CmdGate extends PhoneGate {
  stepId: string;
}
export interface CmdAnswer {
  reqId: string;
  stepId: string;
  decision: 'approve' | 'deny';
  actionHash: string;
  sig: string;
  exp: number;
  sentAt?: number;
}

export const BUSY_RETRY_MS = 30_000;
export const CHECK_MS = 10 * 60_000;
export const BUSY_GIVE_UP_MS = 72 * 3_600_000;

export function busyWaiting(c: PhoneCmd, now = Date.now()): boolean {
  return !c.pcOld && c.ack === 'rejected' && c.reason === 'pc_busy' && now - c.createdAt < BUSY_GIVE_UP_MS;
}

export function offlineNeedsRedate(c: PhoneCmd, now = Date.now()): boolean {
  return !c.pcOld && !c.runId && c.ack === 'rejected' && c.reason === 'issue_date_stale'
    && now - c.createdAt < BUSY_GIVE_UP_MS;
}

export const needsRedate = (c: PhoneCmd, now = Date.now()): boolean => offlineNeedsRedate(c, now) || (busyWaiting(c, now) && c.req.day !== kstDay(now));

export const retryDue = (c: PhoneCmd, now = Date.now()): boolean => busyWaiting(c, now) && !needsRedate(c, now) && (c.retryAt ?? 0) <= now;

export function forRetry(c: PhoneCmd): PhoneCmd {
  return { ...c, ack: undefined, reason: undefined, retryAt: undefined, retries: (c.retries ?? 0) + 1 };
}

export function redate(c: PhoneCmd, now = Date.now()): PhoneCmd {
  if (offlineNeedsRedate(c, now)) return { ...c, req: { ...c.req, day: kstDay(now) }, ack: undefined, reason: undefined, sentAt: undefined, queuedAt: undefined, queueTriedAt: undefined };
  if (!needsRedate(c, now)) return c;
  return { ...c, req: { ...c.req, day: kstDay(now) }, retryAt: now };
}

/** 3일 동안 PC에 닿지 못해 취소된 일을 오늘 날짜로 다시 맡긴다. PC가 받은 적 있는 일은 그대로 둔다. */
export function reentrust(c: PhoneCmd, now = Date.now()): PhoneCmd {
  if (c.sentAt || c.ack || now - c.createdAt < EXPIRE_MS) return c;
  return { ...c, req: { ...c.req, day: kstDay(now) }, createdAt: now, queuedAt: undefined, queueTriedAt: undefined };
}


const issueTax = (supply: number): number => Math.floor(supply / 10);

/** 거래처는 PC가 아는 ID(counterpartyRef)나, 폰에서 막 넣어 PC가 아직 모르는 등록번호와 상호(newCounterparty) 둘 중 하나. */
export type IssueTarget = Pick<PhoneIssueRequest, 'counterpartyRef' | 'newCounterparty'>;

export function issueRequest(p: { target: IssueTarget; supply: number; item: string; now?: number }): PhoneIssueRequest {
  return { ...p.target, supply: p.supply, tax: issueTax(p.supply), item: p.item.trim(), day: kstDay(p.now) };
}

/** PC에 보낼 cmd.run 본문(발급 또는 수정). */
export function cmdBody(c: PhoneCmd): CmdRunBody {
  if (c.cert) return certCmd(c.cmdId, c.cert);
  return c.amend ? amendCmd(c.cmdId, c.amend) : issueCmd(c.cmdId, c.req);
}

export const inputInvalid = (c: PhoneCmd): PhoneCmd => ({ ...c, ack: 'rejected', reason: 'input_invalid' });

export function buildBodies(cmds: readonly PhoneCmd[]): { bodies: Array<{ cmdId: string; body: CmdRunBody }>; invalid: Set<string> } {
  const bodies: Array<{ cmdId: string; body: CmdRunBody }> = [];
  const invalid = new Set<string>();
  for (const c of cmds) {
    try {
      bodies.push({ cmdId: c.cmdId, body: cmdBody(c) });
    } catch {
      invalid.add(c.cmdId);
    }
  }
  return { bodies, invalid };
}

const isReattach = (a: CmdAckBody): boolean => a.state === 'rejected' && a.reason === 'duplicate' && !!a.runId;

export function applyAck(c: PhoneCmd, a: CmdAckBody, now = Date.now()): PhoneCmd {
  if (a.cmdId !== c.cmdId) return c;
  if (isReattach(a)) return { ...c, ack: c.ack && c.ack !== 'rejected' ? c.ack : 'pc_only', runId: a.runId, reason: undefined };
  if (a.state === 'rejected' && c.phase) return c;
  if (a.state === 'rejected' && a.reason === 'pc_busy') return { ...c, ack: 'rejected', reason: 'pc_busy', runId: a.runId ?? c.runId, retryAt: now + BUSY_RETRY_MS };
  const runId = a.runId ?? c.runId;
  const reason = a.state === 'rejected' ? a.reason : undefined;
  const { req } = c;
  if (reason === 'input_invalid' && !runId && !c.amend && !c.cert && req.day < kstDay(now)
    && !checkIssueRequest(req) && req.tax === issueTax(req.supply)) {
    return { ...c, ack: 'rejected', reason: 'issue_date_stale' };
  }
  return { ...c, ack: a.state, runId, reason };
}

export function applyEvent(c: PhoneCmd, e: RunEventBody, now = Date.now()): PhoneCmd {
  const mine = (c.runId && e.runId === c.runId) || (e.cmdId && e.cmdId === c.cmdId);
  if (!mine) return c;
  if (e.rev !== undefined && c.rev !== undefined) {
    if (e.rev <= c.rev) return c;
  } else if (c.at !== undefined && e.at < c.at) return c;
  const next: PhoneCmd = { ...c, runId: c.runId ?? e.runId, at: e.at, heardAt: now, rev: e.rev ?? c.rev };
  if (!next.ack || next.ack === 'rejected') next.ack = 'pc_only';
  if (e.phase) next.phase = e.phase;
  next.code = e.code;
  if ((e.phase && e.phase !== 'approve') || (e.phase === 'approve' && e.code)) {
    next.gate = undefined;
    next.refresh = undefined;
  }
  next.turn = e.event === 'turn' ? true : undefined;
  next.deadline = e.deadline;
  if (next.simpleOutSentAt !== undefined) {
    next.simpleOut = undefined;
    next.simpleOutSentAt = undefined;
  }
  next.simpleFailed = e.code === 'login.simple_failed' ? true : e.code?.startsWith('login.simple_sent') ? false : next.simpleFailed;
  if (e.code === 'login.simple_failed') next.code = portalOf(next) === 'gov24' ? 'login.simple_ask' : 'login.simple_auth';
  const sent = /^login\.simple_sent\.([a-z]{2,10})$/.exec(e.code ?? '');
  if (sent) next.simpleApp = sent[1];
  if (!next.turn) next.simpleReq = undefined;
  if (!next.turn || e.code !== ADDRESS_ASK) next.addr = next.addrOut = next.addrOutSentAt = undefined;
  if (next.resumeSentAt !== undefined) {
    next.resumeAt = undefined;
    next.resumeSentAt = undefined;
  }
  if (e.attempt !== undefined) next.attempt = e.attempt;
  if (e.code === 'in_doubt') {
    next.doubted = true;
    const asking = next.resumeAt !== undefined;
    if (e.deadline !== undefined && !asking) next.checkUntil = now + Math.min(e.deadline - e.at, CHECK_MS);
    else next.checkUntil ??= now + CHECK_MS;
  } else next.checkUntil = undefined;
  if (e.result) next.result = e.result;
  return next;
}

const PC_CODE_REASON: Readonly<Record<string, NeedPcReason>> = { pc_key: 'notApprover', pc_only: 'notApprover' };

export function applyGate(c: PhoneCmd, g: GateRequestBody): PhoneCmd {
  if (!c.runId || g.runId !== c.runId) return c;
  if (g.gateKind !== 'commit' || g.requiredSigAlg !== 'p256') return c;
  if (c.answer?.sentAt && c.answer.reqId === g.reqId) return c;
  const gate: CmdGate = { stepId: g.stepId, reqId: g.reqId, fields: g.fields, cardHashInputs: g.cardHashInputs, actionHash: g.actionHash, challenge: g.challenge, exp: g.exp };
  return { ...c, gate, answer: undefined, refresh: undefined, resolvedBy: undefined, phase: 'approve', code: c.code && c.code in PC_CODE_REASON ? undefined : c.code };
}

/** PC에서 시작한 세금계산서의 승인 요청(ADR-074 결정 2): 폰이 맡긴 일이 아니어도 같은 승인 카드로 받는다. */
export function adoptGate(g: GateRequestBody, now = Date.now()): PhoneCmd | null {
  const v = new Map(g.fields.map((f) => [f.key, f.value]));
  const supply = Number(v.get('supplyAmount'));
  const tax = Number(v.get('taxAmount'));
  const total = Number(v.get('totalAmount'));
  if (![supply, tax, total].every(Number.isSafeInteger)) return null;
  const cpName = v.get('counterpartName') ?? '';
  const base: PhoneCmd = {
    cmdId: g.runId,
    runId: g.runId,
    fromPc: true,
    req: { newCounterparty: { bizNo: v.get('counterpartBizNo') ?? '', name: cpName }, supply, tax, item: v.get('itemName') ?? '', day: v.get('issueDate') ?? kstDay(now) },
    ...(v.has('$amend.what') ? { title: `${cpName} 수정세금계산서` } : {}),
    cpName,
    total,
    createdAt: now,
    sentAt: now,
    ack: 'accepted',
  };
  const c = applyGate(base, g);
  return c.gate ? c : null;
}

/** PC에서 시작한 발급을 PC가 먼저 승인했거나 멈췄다: 폰의 승인 카드를 닫는다. 폰이 승인한 건은 끝까지 지켜본다. */
export const foreignGone = (c: PhoneCmd): boolean =>
  !!c.fromPc && !(c.answer?.sentAt && c.answer.decision === 'approve') && ((!!c.resolvedBy && c.resolvedBy !== 'phone') || (c.phase !== undefined && c.phase !== 'approve') || deniedByPhone(c));

export function applyResolved(c: PhoneCmd, r: GateResolvedBody): PhoneCmd {
  if (!c.runId || r.runId !== c.runId) return c;
  const ours = c.gate?.reqId === r.reqId || c.refresh === r.reqId || c.answer?.reqId === r.reqId;
  if (!ours) return c;
  const answer = c.answer?.reqId === r.reqId && !c.answer.sentAt ? undefined : c.answer;
  return { ...c, gate: c.gate?.reqId === r.reqId ? undefined : c.gate, refresh: c.refresh === r.reqId ? undefined : c.refresh, answer, resolvedBy: r.by };
}

export function openGate(c: PhoneCmd, now = Date.now()): CmdGate | null {
  if (!c.gate) return null;
  if (c.answer && c.answer.reqId === c.gate.reqId && (c.answer.sentAt || now <= c.answer.exp)) return null;
  return c.gate;
}

export function answerGate(c: PhoneCmd, a: { reqId: string; decision: 'approve' | 'deny'; actionHash: string; sig: string }, now = Date.now()): PhoneCmd {
  const g = openGate(c, now);
  if (!g || g.reqId !== a.reqId || g.actionHash !== a.actionHash || now > g.exp) return c;
  return { ...c, answer: { reqId: a.reqId, stepId: g.stepId, decision: a.decision, actionHash: a.actionHash, sig: a.sig, exp: g.exp } };
}

export function responseDue(c: PhoneCmd, now = Date.now()): GateResponseBody | null {
  const a = c.answer;
  if (!a || a.sentAt || !c.runId || now > a.exp) return null;
  return { runId: c.runId, stepId: a.stepId, reqId: a.reqId, decision: a.decision, actionHash: a.actionHash, sigAlg: 'p256', sig: a.sig };
}

export function markAnswered(c: PhoneCmd, reqId: string, now = Date.now()): PhoneCmd {
  if (c.answer?.reqId !== reqId) return c;
  return { ...c, answer: { ...c.answer, sentAt: now }, gate: undefined, refresh: undefined };
}

export function askRefresh(c: PhoneCmd, now = Date.now()): PhoneCmd {
  const g = openGate(c, now);
  return g && now > g.exp ? { ...c, refresh: g.reqId, answer: undefined } : c;
}

export const deniedByPhone = (c: PhoneCmd): boolean => c.answer?.decision === 'deny' && !!c.answer.sentAt;

export function settled(c: PhoneCmd, now = Date.now()): boolean {
  if (c.pcOld || c.pcSwitched) return true;
  if (busyWaiting(c, now) || offlineNeedsRedate(c, now)) return false;
  if (c.ack === 'rejected') return true;
  if (deniedByPhone(c)) return true;
  if (c.phase === 'done') return !!c.result || c.code !== 'in_doubt';
  if (c.phase === 'stopped') return c.code !== 'in_doubt';
  return false;
}

export const REJECT_LINE: Record<CmdRejectReason | 'pc_old', string> = {
  playbook_unavailable: 'PC에 발급 절차가 아직 준비되지 않았어요. 아무것도 발급하지 않았어요.',
  input_invalid: 'PC가 이 내용을 받지 않았어요. 금액과 품목을 다시 확인해 주세요.',
  counterparty_unknown: '이 거래처를 찾지 못했어요. 거래처를 다시 골라 주세요.',
  duplicate: '같은 일을 이미 PC에 맡겼어요.',
  pc_busy: 'PC가 다른 일을 하고 있어요. 끝나면 다시 맡겨 주세요.',
  hometax_paused: '홈택스가 잠시 접속을 막아서 PC가 발급을 쉬고 있어요. 아무것도 발급하지 않았어요.',
  pc_old: 'PC 앱이 오래된 버전이라 폰에서 맡길 수 없어요.',
};

export const portalOf = (c: Pick<PhoneCmd, 'cert'>): CertPortal => (c.cert && certDocByCode(c.cert.playbookId)?.portal) || 'hometax';

const approvedByPhone = (c: PhoneCmd): boolean => c.answer?.decision === 'approve' && !!c.answer.sentAt;

/** 승인 기기가 아닌 폰이 맡긴 증명서: PC에서 사장님이 시작하기를 기다린다. */
const heldOnPc = (c: PhoneCmd): boolean => c.ack === 'pc_only' && (c.phase === undefined || c.phase === 'prepare');

/** 발급됐는지 모르는 채로 기다리는 일을 끝낼 때. PC가 꺼져 아무 소식이 없어도 이때 끝난다. */
export function checkEndsAt(c: PhoneCmd): number | null {
  if (c.pcSwitched || c.turn || !c.runId || c.ack === 'rejected' || c.phase === 'done' || (c.phase === 'stopped' && c.code !== 'in_doubt')) return null;
  const heard = c.heardAt ?? c.at ?? c.sentAt ?? c.createdAt;
  if (c.cert) return c.code === 'in_doubt' || c.phase === 'approve' || heldOnPc(c) ? null : heard + CHECK_MS;
  if (c.code === 'in_doubt') return c.checkUntil ?? heard + CHECK_MS;
  if (c.phase !== 'issue' && c.phase !== 'verify' && !(c.phase === 'approve' && approvedByPhone(c))) return null;
  return Math.max(heard + CHECK_MS, (c.answer?.sentAt ?? 0) + CHECK_MS, c.checkUntil ?? 0);
}

/** 돌고 있는 카드가 이때까지 새 소식이 없고 PC에도 닿지 않으면 도는 표시를 끝낸다. */
export const silentAt = (c: PhoneCmd): number | null => (c.sentAt === undefined && !c.runId ? null : Math.max(c.heardAt ?? c.at ?? c.sentAt ?? c.createdAt, c.answer?.sentAt ?? 0) + CHECK_MS);

export function silenced(c: PhoneCmd, job: Job, away: string | null, now = Date.now()): Job {
  const at = silentAt(c);
  return away && job.state === 'running' && job.run?.kind === 'running' && at !== null && now >= at ? { ...job, silent: away } : job;
}

export function askCheck(c: PhoneCmd, now = Date.now()): PhoneCmd {
  const end = checkEndsAt(c);
  return !c.cert && end !== null && now >= end ? { ...c, checkUntil: now + CHECK_MS, resumeAt: now, resumeSentAt: undefined } : c;
}

export function runViewOf(c: PhoneCmd, now = Date.now()): RunView | null {
  const startedAt = c.sentAt ?? c.createdAt;
  if (c.pcOld) return { kind: 'refused', reason: 'pc_old', startedAt };
  if (c.pcSwitched) return { kind: 'verify', startedAt };
  if (c.ack === 'rejected') return { kind: 'refused', reason: !c.reason || c.reason === 'issue_date_stale' ? 'input_invalid' : c.reason, startedAt };
  if (!c.ack) return c.sentAt ? { kind: 'running', step: 'prepare', startedAt, pcApproval: true } : null;
  if (c.turn && (c.resumeAt !== undefined || c.simpleOut !== undefined)) return { kind: 'running', step: 'login', startedAt, pcApproval: true };
  if (c.turn && c.code?.startsWith('login.simple_sent')) {
    const a = simpleAppOf(c.simpleApp ?? '');
    return { kind: 'myTurn', step: 'login', auth: { method: 'simple', app: a?.app ?? '인증 앱', pc: true, ...(c.deadline ? { deadline: c.deadline } : {}), ...(portalOf(c) === 'gov24' ? { simpleOnly: true as const } : {}) }, startedAt };
  }
  if (c.turn && c.phase && c.phase !== 'done' && c.phase !== 'stopped') {
    const step = (STEPS as readonly string[]).includes(c.phase) ? (c.phase as Step) : 'login';
    return { kind: 'myTurn', step, auth: { method: 'pc', ...(c.code ? { code: c.code } : {}), ...(c.simpleReq ? { canSimple: true } : {}), ...(c.addr ? { address: { ...c.addr, busy: c.addrOut !== undefined } } : {}), ...(c.simpleFailed ? { failed: true } : {}) }, startedAt };
  }
  const end = checkEndsAt(c);
  if (end !== null && now >= end) return { kind: 'verify', ...(c.cert ? {} : { again: true as const }), startedAt };
  if (c.code === 'in_doubt' || (end !== null && c.checkUntil !== undefined)) return c.phase === 'stopped' && c.cert ? { kind: 'verify', startedAt } : { kind: 'inDoubt', tries: Math.max(1, c.attempt ?? 1), startedAt };
  switch (c.phase) {
    case undefined:
      return { kind: 'running', step: 'prepare', startedAt, pcApproval: true };
    case 'done':
      if (!c.result && !c.cert) return { kind: 'verify', startedAt };
      return {
        kind: 'done',
        startedAt,
        result: {
          approvalNo: c.result?.approvalNo ?? '',
          counterpart: c.cpName,
          total: c.result?.total ?? 0,
          email: null,
          ...(c.result?.emailSent === undefined ? {} : { emailSent: c.result.emailSent }),
          issuedAt: c.at ?? Date.now(),
          doc: { name: `${c.amend ? '수정세금계산서' : '세금계산서'}_${c.cpName.replace(/\s+/g, '')}_${c.req.day.replace(/-/g, '')}.pdf`, issuedOn: c.req.day, uri: '' },
        },
      };
    case 'stopped':
      if (c.doubted) return { kind: 'stopped', step: 'verify', reason: c.amend || c.fromPc ? 'notIssuedAmend' : 'notIssued', startedAt };
      return { kind: 'stopped', step: 'prepare', reason: (c.code && STOP_BY_CODE[c.code]) || 'pcStopped', startedAt };
    case 'approve':
      if (approvedByPhone(c)) return { kind: 'running', step: 'issue', startedAt };
      return { kind: 'running', step: 'approve', startedAt, pcApproval: !c.gate && !c.answer && !c.cert };
    default:
      return { kind: 'running', step: c.phase, startedAt, pcApproval: true };
  }
}

export const canRetryCert = (c: PhoneCmd): boolean => !!c.turn && (c.code === 'login.simple_auth' || !!c.code?.startsWith('login.simple_sent')) && !!c.runId && c.resumeAt === undefined;

export function askRetryCert(c: PhoneCmd, now = Date.now()): PhoneCmd {
  return canRetryCert(c) ? { ...c, resumeAt: now, resumeSentAt: undefined } : c;
}

export interface HumanRequest {
  runId?: unknown;
  reqId?: unknown;
  kind?: unknown;
  prompt?: unknown;
  address?: Omit<AddressAsk, 'reqId'>;
}

export function applyHumanRequest(c: PhoneCmd, b: HumanRequest): PhoneCmd {
  if (!c.runId || b.runId !== c.runId || b.kind !== 'manual' || typeof b.reqId !== 'string') return c;
  if (b.prompt === 'address' && b.address && c.turn && c.code === ADDRESS_ASK) {
    return { ...c, addr: { ...b.address, reqId: b.reqId }, ...(c.addrOutSentAt === undefined ? {} : { addrOut: undefined, addrOutSentAt: undefined }) };
  }
  return b.prompt === 'simple_auth' ? { ...c, simpleReq: b.reqId } : c;
}

export type AddressAnswer = { op: 'find'; search: string } | { op: 'pick'; road: string; detail: string } | { op: 'stop' };

export const ADDRESS_MAX = { search: 55, detail: 40 } as const;

export const shortRoad = (road: string): string => road.replace(/^(\S+?)(특별시|광역시|특별자치시|특별자치도)(?= )/, '$1');

export function askAddress(c: PhoneCmd, a: AddressAnswer): PhoneCmd {
  if (!c.addr || c.addrOut !== undefined) return c;
  if (a.op === 'stop') return { ...c, addrOut: 'ad1:stop' };
  if (a.op === 'find') return { ...c, addrOut: `ad1:find:${a.search}` };
  const row = c.addr.rows.indexOf(a.road);
  if (row < 0) return c;
  return { ...c, addrOut: `ad1:pick:${row}:${a.detail}`, addrLine: [shortRoad(a.road), a.detail].filter(Boolean).join(', ') };
}

export function simpleRequestValue(id: { provider: string; name: string; birth: string; phone: string; carrier?: string }): string | null {
  const name = id.name.trim().replace(/:/g, '');
  const pass = id.provider === 'pass';
  if (pass ? !PASS_CARRIERS.some((c) => c.code === id.carrier) : id.carrier !== undefined) return null;
  const v = `sa1:req:${id.provider}${pass ? `-${id.carrier}` : ''}:${id.birth}:${id.phone}:${name}`;
  return simpleAppOf(id.provider) && /^\d{8}$/.test(id.birth) && /^01\d{8,9}$/.test(id.phone) && name && v.length <= 64 ? v : null;
}

export function askSimple(c: PhoneCmd, value: string, app?: string): PhoneCmd {
  if (!c.turn || !c.simpleReq) return c;
  return { ...c, simpleOut: value, simpleOutSentAt: undefined, ...(app ? { simpleApp: app } : {}) };
}

/** 폰을 떠났을 수 있는 일. 거두면 PC가 받은 뒤 다시 맡겨 두 번 발급될 수 있다. */
export const leftPhone = (c: PhoneCmd): boolean => !!c.sentAt || !!c.queuedAt || !!c.queueTriedAt;

export function jobOf(c: PhoneCmd, now = Date.now()): Job {
  const named = shown(c.title) ?? joinShown([c.cpName, '세금계산서'], ' ');
  const title = c.cert && c.phase === 'done' ? `${named} 발급 완료` : named;
  const issue = !c.cert && !c.amend && !c.fromPc ? { issue: { supply: c.req.supply, tax: c.total - c.req.supply, item: c.req.item } } : {};
  const base = { id: `cmd-${c.cmdId}`, title, amount: c.cert ? null : c.total, createdAt: c.createdAt, pcOnly: true, itemId: c.itemId, ...issue, ...(c.cert ? { cert: c.cert.rows, portal: portalOf(c) } : {}), ...(c.addrLine ? { address: c.addrLine } : {}) };
  if (needsRedate(c)) return { ...base, state: 'phoneWaiting', wait: 'newDay', waitDay: c.req.day };
  if (busyWaiting(c)) return { ...base, state: 'phoneWaiting', wait: 'pcBusy' };
  const run = runViewOf(c, now);
  if (!run) return { ...base, state: 'entrusted', out: c.queuedAt ? 'queued' : 'held', ...(leftPhone(c) ? { sent: true } : {}) };
  if (!c.ack && !c.phase && run.kind === 'running') return { ...base, state: 'running', run, out: 'sent' };
  const gate = c.phase === 'approve' ? openGate(c) : null;
  if (gate && run.kind === 'running') return { ...base, state: 'approval', run, gate };
  const reason = c.phase === 'approve' && c.code ? PC_CODE_REASON[c.code] : undefined;
  if (reason && run.kind === 'running') return { ...base, state: 'running', run, reason };
  const state: Job['state'] = run.kind === 'done' ? 'done' : run.kind === 'verify' ? 'verify' : run.kind === 'refused' || run.kind === 'stopped' ? 'needPc' : 'running';
  return { ...base, state, run, ...(c.pcSwitched ? { lost: true } : {}) };
}

/** PC가 꺼져 있을 때 큐에 맡길 발급: 아직 PC에 닿지 않았고 큐에도 넣지 않은 것. 큐가 24시간 뒤 지우면 다시 넣는다. */
export function cmdsToQueue(cmds: readonly PhoneCmd[], ttlMs: number, now = Date.now()): PhoneCmd[] {
  // 3일이 지나 큐 화면에서 "취소된 일"이 된 일은 다시 올리지 않는다([다시 맡기기]가 reentrust로 살린다).
  return cmds.filter((c) => !c.sentAt && !c.ack && now - c.createdAt < EXPIRE_MS && (!c.queuedAt || now - c.queuedAt >= ttlMs) && !settled(c, now));
}
