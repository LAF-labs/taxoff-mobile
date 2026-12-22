import { b64, ulid, type PhoneCopyBody } from '@sax/remote';
import { buildGate } from '../approval';
import { customersOf, type BookCmd } from '../book';
import { applyAck, applyEvent, applyGate, deniedByPhone, markAnswered, settled, type PhoneCmd } from '../phoneCmd';
import { kstDay } from '../kst';
import type { CachedPhoneCopy } from '../net/pcCopy';
import type { AppData } from '../storage/state';
import { TOUR_BIZ } from './data';

/** 둘러보기의 PC 구실. 폰이 맡긴 일을 진짜 PC와 같은 순서로 한 걸음씩 움직인다. 홈택스에도 서버에도 닿지 않는다. */
const GATE_MS = 120_000;
const rand = (n: number) => globalThis.crypto.getRandomValues(new Uint8Array(n));
const hex = () => Array.from(rand(32), (x) => x.toString(16).padStart(2, '0')).join('');

/** 폰이 답해야 하면 움직이지 않는다. */
const waiting = (c: PhoneCmd) => !!c.gate && !c.answer && !c.refresh;
export const canStep = (c: PhoneCmd) => !settled(c) && !waiting(c);

function gateFor(c: PhoneCmd, copy: PhoneCopyBody, now: number) {
  const cp = copy.counterparties.find((x) => x.ref === c.req.counterpartyRef) ?? c.req.newCounterparty;
  const supply = c.amend ? c.total - Math.trunc(c.total / 11) : c.req.supply;
  return {
    runId: c.runId!, stepId: 'issue', cardId: ulid(), gateKind: 'commit' as const, effects: [], requiredSigAlg: 'p256' as const,
    ...buildGate({
      readback: {
        supplierBizNo: TOUR_BIZ.bizNo, supplierName: TOUR_BIZ.name, counterpartBizNo: cp?.bizNo ?? '', counterpartName: c.cpName, counterpartEmail: 'sample@example.com',
        itemName: c.req.item, itemCount: '1', supplyAmount: String(supply), taxAmount: String(c.total - supply), totalAmount: String(c.total), issueDate: c.req.day, remark: '', receiptType: '청구',
      },
      reserved: c.amend ? [{ key: '$amend.what', value: c.amend.what }, { key: '$amend.original', value: c.amend.original }] : [],
      packageDigest: hex(), authorizes: ['issue'], intentId: ulid(), reqId: ulid(), challenge: b64(rand(32)), exp: now + GATE_MS,
    }),
  };
}

export function step(c: PhoneCmd, copy: PhoneCopyBody, now = Date.now()): PhoneCmd {
  if (!c.ack) return applyAck({ ...c, sentAt: now }, { cmdId: c.cmdId, state: 'accepted', runId: ulid() }, now);
  const to = (phase: NonNullable<PhoneCmd['phase']>, more = {}) => applyEvent(c, { runId: c.runId!, event: 'phase', at: now, phase, ...more });
  if (c.answer && !c.answer.sentAt) return markAnswered(c, c.answer.reqId, now);
  switch (c.phase) {
    case undefined:
      return to('prepare');
    case 'prepare':
      return to('login');
    case 'login':
      return to('readback');
    case 'readback':
      return c.cert ? to('issue') : applyGate(c, gateFor(c, copy, now));
    case 'approve':
      return c.refresh ? applyGate(c, gateFor(c, copy, now)) : to('issue');
    case 'issue':
      return to('verify');
    default:
      return to('done', c.cert ? {} : { result: { approvalNo: `${c.req.day.replace(/-/g, '')}-41000000-${String(now).slice(-8)}`, total: c.total, emailSent: true } });
  }
}

/** 발급이 끝난 뒤 PC가 보내 줄 새 사본. */
export function issuedCopy(copy: CachedPhoneCopy, c: PhoneCmd, now = Date.now()): CachedPhoneCopy {
  if (c.cert || !c.result) return copy;
  const { req, amend } = c;
  const tax = c.total - (amend ? c.total - Math.trunc(c.total / 11) : req.supply);
  const row = { ref: req.counterpartyRef, name: c.cpName, day: kstDay(now), wrtDay: req.day, supply: c.total - tax, tax, total: c.total, item: req.item, approvalNo: c.result.approvalNo, ...(amend ? { amendOf: amend.original } : {}) };
  const issued = (copy.issued ?? []).map((r) => (amend && r.approvalNo === amend.original ? { ...r, amendState: amend.what === 'deal_cancelled' ? ('cancelled' as const) : ('replaced' as const) } : r));
  const money = copy.money && { ...copy.money, receivable: { ...copy.money.receivable, unpaidCount: copy.money.receivable.unpaidCount + (amend ? 0 : 1), unpaidTotal: copy.money.receivable.unpaidTotal + (amend ? 0 : c.total) } };
  return { ...copy, asOf: now, issued: [row, ...issued], ...(money ? { money } : {}) };
}

/** 폰에서 넣고 고친 거래처를 사본에 싣는다. */
function savedBook(copy: CachedPhoneCopy, book: readonly BookCmd[]): CachedPhoneCopy {
  const was = new Map(copy.counterparties.map((c) => [c.ref, c]));
  return { ...copy, counterparties: customersOf(copy, book).map(({ id, ref, pending: _, ...c }) => ({ ...was.get(id), ...c, ref: ref ?? id })) };
}

/** 거래처와 현금 매출: PC가 받자마자 끝나는 일. */
export function received(d: AppData): AppData {
  return {
    ...d,
    pcCopy: d.pcCopy && d.book?.length ? savedBook(d.pcCopy, d.book) : d.pcCopy,
    book: [],
    cash: d.cash.map((x) => ({ ...x, state: 'sent' })),
  };
}
export const toReceive = (d: AppData) => !!d.book?.length || d.cash.some((x) => x.state !== 'sent');

export const finished = (c: PhoneCmd) => c.phase === 'done' && !deniedByPhone(c);
