import { bigWon, shortWon, type CopyBankCats, type CopyLine, type CopyRank, type CopyReport, type CopyReportMonth, type ReportDoc, type ReportDocPartners, type ReportDocRank } from '@sax/remote';
import { kstParts } from './kst.ts';
import { josa } from './ui/josa.ts';
import type { PcStatus } from './net/pc';
import type { CachedPhoneCopy } from './net/pcCopy';

/**
 * 폰 월 리포트(tex ADR-068 결정 8): PC가 계산해 보낸 사본(phone.copy.report)만으로 고른 달과 기간의 값을 만든다.
 * 계산 규칙은 PC 엔진(engine/src/bank/report.ts monthLines)과 같다. 모르는 값은 0으로 세지 않는다(null = 확인 못 함).
 * 순위(거래처, 품목)는 사본의 마지막 달에서 끝나는 기간 넷만 있다. 앞 달로 넘기면 순위는 null이다.
 */

export type Months = 1 | 3 | 6 | 12;
export const WINDOWS: ReadonlyArray<{ key: Months; label: string }> = [
  { key: 1, label: '1개월' },
  { key: 3, label: '3개월' },
  { key: 6, label: '6개월' },
  { key: 12, label: '1년' },
];

/** 묶음 한 칸. amount null = 기간 안에 받은 자료가 없다, partial = 기간 일부만 받았다 */
export interface Line {
  amount: number | null;
  partial: boolean;
}

export const OUT_CATS = [
  ['payable', '매입 결제'],
  ['payroll', '급여'],
  ['card_payment', '카드대금'],
  ['tax', '세금과 4대보험'],
  ['interest', '이자'],
  ['other', '기타'],
] as const;
export const IN_CATS = [
  ['receivable', '받을 돈'],
  ['card_sales', '카드 매출 입금'],
  ['interest', '이자'],
  ['other', '기타'],
] as const;

export interface ReportSales {
  inv: Line;
  cr: Line;
  card: Line;
  cash: Line;
  total: Line;
}
export interface ReportPurchase {
  inv: Line;
  card: Line;
  cr: Line;
  rcpt: Line;
  pay: Line;
  total: Line;
}
export interface ReportBank {
  in: number;
  out: number;
  net: number;
}
export interface ChartCol {
  month: string;
  /** 6칸이면 "11월", 12칸이면 "11" */
  label: string;
  /** 고른 달 */
  on: boolean;
  /** 고른 기간 안 */
  inWindow: boolean;
  /** 이번 기간의 아직 오지 않은 달 */
  future: boolean;
  sales: ReportSales;
  purchase: ReportPurchase;
  bank: ReportBank | null;
  /** 작년 같은 달 매출(report.v3 사본에만, 없으면 null) */
  lastYear: Line | null;
  /** 그달에서 오늘까지 지난 날 수(하루 평균) */
  days: number;
}
export interface RankRow {
  name: string;
  /** 건수 */
  n: number;
  amount: number;
  /** 0~1 */
  share: number;
  /** 거래처 줄만: 남은 받을 돈(낼 돈), 그 가운데 기한 지난 것, 사본 report.pm의 칸 */
  left?: number;
  late?: number;
  pm?: { m: number[]; d: number | null };
}
export interface Rank {
  rows: RankRow[];
  /** 위 10줄 밖을 묶은 줄. k = 묶인 거래처나 품목 수 */
  rest: (RankRow & { k: number }) | null;
  total: number;
}
export interface ReportView {
  month: string;
  months: Months;
  /** 사본의 마지막 달 */
  latest: boolean;
  /** 더 앞 달로 갈 수 없다(사본 12달 안에서 막대 칸을 다 채울 수 있는 데까지) */
  first: boolean;
  sales: ReportSales;
  purchase: ReportPurchase;
  /** 계좌를 하나도 잇지 않았으면 null */
  bank: ReportBank | null;
  bankOut: Array<{ key: string; label: string; amount: number }>;
  bankIn: Array<{ key: string; label: string; amount: number }>;
  chart: ChartCol[];
  /** 마지막 달이 아니면 null(사본에 없다) */
  ranks: { ps: Rank; pp: Rank; is: Rank; ip: Rank } | null;
  balances: Array<{ label: string; amount: number | null; day: string | null }>;
  balanceTotal: Line;
  /** 바로 앞 같은 길이 기간의 합계. 기간이 덜 끝났으면 PC 엔진처럼 앞 기간의 같은 날수(sameDays)만 센다. 비교할 수 없으면 null */
  prev: { sales: Line; purchase: Line; comparable: { sales: boolean; purchase: boolean }; sameDays: { from: string; to: string } | null } | null;
  /** 작년 같은 달들의 매출(덜 끝났으면 같은 날까지). 비교할 수 없으면 null */
  lastYear: Line | null;
  /** 기간의 마지막 날이 아직 오지 않았다 */
  unfinished: boolean;
  /** 고른 기간의 날 수(오늘까지). 1개월 하루 평균 */
  days: number;
  /** 고른 기간에서 합계를 아는 달 수(한 달 평균). 자료가 없는 달은 나누는 수에 넣지 않는다 */
  known: { sales: number; purchase: number };
  /** 마지막 달만(사본에 있다) */
  recv: { got: number; left: number; lateN: number; lateA: number } | null;
  /** waiting = 이 과세기간에서 세금계산서를 다 받지 못한 달(PC 엔진 ReportVat.waiting과 같다) */
  vat: (NonNullable<CopyReport['vat']> & { waiting: string[] }) | null;
  /** 앞 기간보다 매출이 많이 바뀐 거래처와 품목(마지막 달만, report.v3) */
  why: Array<{ kind: 'partner' | 'item'; name: string | null; delta: number }>;
}

export const shiftMonth = (month: string, d: number): string => {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const t = new Date(Date.UTC(y, m - 1 + d, 1));
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}`;
};
const monthNo = (m: string) => Number(m.slice(5, 7));
/** 막대 칸 수: PC 엔진과 같이 max(6, 기간) */
export const spanOf = (months: Months) => Math.max(6, months);

const lineOf = (l: CopyLine): Line => ({ amount: l.a, partial: l.p });
const line = (ls: CopyLine[]): Line => {
  const known = ls.filter((l) => l.a !== null);
  return { amount: known.length ? known.reduce((s, l) => s + l.a!, 0) : null, partial: known.length > 0 && (known.length < ls.length || known.some((l) => l.p)) };
};
/** 현금매출과 급여는 사장님이 넣은 달만 있다. 넣지 않은 달은 없음이지만 묶음 합계를 확인 못 함으로 만들지 않는다 */
const optional = (ls: CopyLine[]): Line => {
  const known = ls.filter((l) => l.a !== null);
  return { amount: known.length ? known.reduce((s, l) => s + l.a!, 0) : null, partial: false };
};
const totalOf = (all: Line[], strict: Line[]): Line =>
  strict.every((l) => l.amount === null) && all.every((l) => !l.amount)
    ? { amount: null, partial: false }
    : { amount: all.reduce((s, l) => s + (l.amount ?? 0), 0), partial: strict.some((l) => l.amount === null || l.partial) };

function salesOf(ms: CopyReportMonth[]): ReportSales {
  const inv = line(ms.map((m) => m.sales.inv));
  const cr = line(ms.map((m) => m.sales.cr));
  const card = line(ms.map((m) => m.sales.card));
  const cash = optional(ms.map((m) => m.sales.cash));
  return { inv, cr, card, cash, total: totalOf([inv, cr, card, cash], [inv, cr, card]) };
}
function purchaseOf(ms: CopyReportMonth[]): ReportPurchase {
  const inv = line(ms.map((m) => m.purchase.inv));
  const card = line(ms.map((m) => m.purchase.card));
  const cr = line(ms.map((m) => m.purchase.cr));
  const rcpt = line(ms.map((m) => m.purchase.rcpt));
  const pay = optional(ms.map((m) => m.purchase.pay));
  return { inv, card, cr, rcpt, pay, total: totalOf([inv, card, cr, rcpt, pay], [inv, card, cr]) };
}
function bankOf(ms: CopyReportMonth[]): ReportBank | null {
  if (!ms.some((m) => m.bank)) return null;
  const i = ms.reduce((s, m) => s + (m.bank?.in ?? 0), 0);
  const o = ms.reduce((s, m) => s + (m.bank?.out ?? 0), 0);
  return { in: i, out: o, net: i - o };
}
function catsOf(ms: CopyReportMonth[], side: 'bin' | 'bout', order: ReadonlyArray<readonly [string, string]>) {
  const sum = (k: string) => ms.reduce((s, m) => s + ((m.bank?.[side] as CopyBankCats | undefined)?.[k as keyof CopyBankCats] ?? 0), 0);
  return order.map(([key, label]) => ({ key, label, amount: sum(key) })).filter((x) => x.amount > 0);
}

function rankOf(r: CopyRank, pm: CopyReport['pm'], unnamed: string): Rank {
  const rows = r.rows.map((x): RankRow => {
    const row: RankRow = { name: x.name ?? unnamed, n: x.n, amount: x.a, share: x.pct / 100 };
    if (x.left !== undefined) row.left = x.left;
    if (x.late) row.late = x.late;
    const p = x.i !== undefined ? pm?.[x.i] : undefined;
    if (p) row.pm = p;
    return row;
  });
  return { rows, rest: r.rest ? { name: '', n: r.rest.n, amount: r.rest.a, share: r.rest.pct / 100, k: r.rest.k } : null, total: r.total };
}

/** 자료 종류마다 받은 달 수(PC report.ts coverage와 같다). 앞 기간이 지금보다 적게 받았으면 늘고 줄었다고 말하지 않는다 */
function coverage(ms: CopyReportMonth[]): { sales: number[]; purchase: number[] } {
  const n = (f: (m: CopyReportMonth) => CopyLine) => ms.filter((m) => f(m).a !== null).length;
  return { sales: [n((m) => m.sales.inv), n((m) => m.sales.cr), n((m) => m.sales.card)], purchase: [n((m) => m.purchase.inv), n((m) => m.purchase.card), n((m) => m.purchase.cr)] };
}
const covers = (prev: number[], cur: number[]) => cur.every((c, i) => prev[i]! >= c);
/** 기간의 날 수. 이번 달은 오늘까지 */
function daysIn(months: string[], today: string): number {
  return months.reduce((s, m) => {
    const [y, mo] = m.split('-').map(Number) as [number, number];
    const end = new Date(Date.UTC(y, mo, 0)).getUTCDate();
    return s + (m === today.slice(0, 7) ? Number(today.slice(8, 10)) : end);
  }, 0);
}

const lastDayOf = (month: string): string => {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;
};

/** 달력 기간의 끝 달(PC 엔진 periodEnd와 같다): 1개월은 그 달, 3개월은 분기, 6개월은 반기, 12개월은 그해 12월 */
export const periodEnd = (month: string, months: Months): string =>
  months === 1 ? month : `${month.slice(0, 4)}-${String(Math.ceil(monthNo(month) / months) * months).padStart(2, '0')}`;
const colsOf = (anchor: string, months: Months) => {
  const span = spanOf(months);
  const end = periodEnd(anchor, months);
  return Array.from({ length: span }, (_, i) => shiftMonth(end, i - span + 1));
};

/** 고를 수 있는 달: 그 달이 든 기간의 막대 칸(사본 마지막 달까지)이 사본에 다 있는 달 */
export function monthsFor(copy: CopyReport, months: Months): string[] {
  const have = new Set(copy.months.map((m) => m.month));
  const ok = copy.months.map((m) => m.month).filter((m) => colsOf(m, months).every((c) => c > copy.month || have.has(c)));
  return ok.length ? ok : [copy.month];
}

/** 고른 기간에 맞는 달: 그 기간으로 고를 수 없는 달이면 가장 가까운 달로 */
export function clampMonth(copy: CopyReport, month: string, months: Months): string {
  const ok = monthsFor(copy, months);
  if (ok.includes(month)) return month;
  return month < ok[0]! ? ok[0]! : ok.at(-1)!;
}

export function reportView(copy: CopyReport, month: string, months: Months): ReportView {
  const at = new Map(copy.months.map((m) => [m.month, m] as const));
  const span = spanOf(months);
  const end = periodEnd(month, months);
  const cols = colsOf(month, months);
  const inWin = new Set(cols.slice(span - months));
  // 이번 기간의 남은 달(사본 마지막 달 뒤)은 아직 오지 않은 달. 합계는 사본 마지막 달까지
  const gone = cols.filter((m) => inWin.has(m) && m <= copy.month);
  const win = gone.map((m) => at.get(m)).filter((m): m is CopyReportMonth => !!m);
  const ok = monthsFor(copy, months);
  const onM = end > copy.month ? copy.month : end;
  const chart = cols.map((m): ChartCol => {
    const row = m > copy.month ? undefined : at.get(m);
    const ms = row ? [row] : [];
    return { month: m, label: span === 12 ? String(monthNo(m)) : `${monthNo(m)}월`, on: m === onM, inWindow: inWin.has(m), future: m > copy.month, sales: salesOf(ms), purchase: purchaseOf(ms), bank: bankOf(ms), lastYear: row?.ly ? lineOf(row.ly.s) : null, days: daysIn([m], copy.today) };
  });
  const latest = end >= copy.month;
  const w = latest ? copy.windows.find((x) => x.months === months) : undefined;
  const known = copy.balances.filter((b) => b.a !== null);
  const unfinished = copy.today < lastDayOf(end);
  const before = Array.from({ length: months }, (_, i) => shiftMonth(end, i - 2 * months + 1)).map((m) => at.get(m));
  const prevRows = !unfinished && before.every((m): m is CopyReportMonth => !!m) ? before : null;
  const inWinPast = chart.filter((c) => c.inWindow && !c.future);
  const lastYearRows = !unfinished && inWinPast.every((c) => c.lastYear && c.lastYear.amount !== null && !c.lastYear.partial) ? { amount: inWinPast.reduce((a, c) => a + c.lastYear!.amount!, 0), partial: false } : null;
  const lys = latest && w?.lys ? lineOf(w.lys) : null;
  // 덜 끝난 기간은 같은 날수로 자르는 PC(report.v6, lys를 늘 보낸다)의 값만 비교한다. 그 앞 PC는 앞 기간 전체를 보내기도 한다
  const pcPrev = !unfinished || w?.lys ? w?.prev : undefined;
  return {
    month, months, latest, first: periodEnd(ok[0]!, months) >= end,
    sales: salesOf(win), purchase: purchaseOf(win), bank: bankOf(win),
    bankOut: catsOf(win, 'bout', OUT_CATS), bankIn: catsOf(win, 'bin', IN_CATS),
    chart,
    ranks: w ? { ps: rankOf(w.ps, copy.pm, '이름 없음'), pp: rankOf(w.pp, copy.pm, '이름 없음'), is: rankOf(w.is, undefined, '품목 없음'), ip: rankOf(w.ip, undefined, '품목 없음') } : null,
    balances: copy.balances.map((b) => ({ label: `${b.bank} ${b.last4}`, amount: b.a, day: b.d ?? null })),
    balanceTotal: { amount: known.length ? known.reduce((s, b) => s + b.a!, 0) : null, partial: known.length < copy.balances.length },
    prev: pcPrev
      ? { sales: lineOf(pcPrev.s), purchase: lineOf(pcPrev.p), comparable: { sales: !pcPrev.s.p, purchase: !pcPrev.p.p }, sameDays: pcPrev.sd ?? null }
      : prevRows
        ? { sales: salesOf(prevRows).total, purchase: purchaseOf(prevRows).total, comparable: { sales: covers(coverage(prevRows).sales, coverage(win).sales), purchase: covers(coverage(prevRows).purchase, coverage(win).purchase) }, sameDays: null }
        : null,
    lastYear: lys ? (lys.amount === null || lys.partial ? null : lys) : lastYearRows,
    unfinished,
    days: daysIn(gone, copy.today),
    known: { sales: inWinPast.filter((c) => c.sales.total.amount !== null).length, purchase: inWinPast.filter((c) => c.purchase.total.amount !== null).length },
    recv: w?.recv ?? null,
    vat: latest && copy.vat ? { ...copy.vat, waiting: vatWaiting(copy.vat, at) } : null,
    why: (w?.why ?? []).map((x) => ({ kind: x.k === 'i' ? ('item' as const) : ('partner' as const), name: x.name, delta: x.d })),
  };
}

export const vatTitle = (v: NonNullable<CopyReport['vat']>) => `부가세 ${v.h}기${v.f === false ? ' 예정' : ''}`;
export const vatDueOf = (v: NonNullable<CopyReport['vat']>): number | null => (v.d !== undefined ? v.d : v.s !== null && v.p !== null && v.s >= v.p ? v.s - v.p : null);

/** 과세기간 첫 달부터 마지막 달까지, 매출이나 매입 세금계산서를 다 받지 못한 달. 한 달 줄은 받지 못했으면 값이 없거나 일부만이다 */
function vatWaiting(v: NonNullable<CopyReport['vat']>, at: Map<string, CopyReportMonth>): string[] {
  const out: string[] = [];
  for (let m = v.from.slice(0, 7); m <= v.to.slice(0, 7); m = shiftMonth(m, 1)) {
    const x = at.get(m);
    if (!x || [x.sales.inv, x.purchase.inv].some((l) => l.a === null || l.p)) out.push(m);
  }
  return out;
}

/**
 * 카드에 보일 순위: 위 다섯 줄, 그 아래는 "그 밖에" 한 줄로 묶는다(사본의 위 10줄 밖 묶음까지 더해서).
 * 비율은 묶은 금액을 그 기간 합계로 다시 나눈다.
 */
export function topOf(r: Rank, n = 5, unit = '곳'): { rows: RankRow[]; rest: RankRow | null; more: boolean } {
  const rows = r.rows.slice(0, n);
  const folded = r.rows.slice(n);
  const k = folded.length + (r.rest?.k ?? 0);
  if (!k) return { rows, rest: null, more: false };
  const amount = folded.reduce((s, x) => s + x.amount, 0) + (r.rest?.amount ?? 0);
  const count = folded.reduce((s, x) => s + x.n, 0) + (r.rest?.n ?? 0);
  return { rows, rest: { name: `그 밖에 ${k}${unit}`, n: count, amount, share: r.total > 0 ? amount / r.total : 0 }, more: true };
}

/** 기간 글: "11월", "9월부터 11월", 해가 바뀌어도 달만("12월부터 11월") */
/**
 * 리포트가 아직 없을 때 무엇을 말할지. PC가 켜져 있는데 "PC가 켜지면"이라고 하지 않는다(2026-11-26 실기기, PC 0.1.41).
 * off: PC가 꺼졌거나 연결 중이 아님. loading: 켜졌고 이번 연결의 사본을 기다림. pc_old: 사본을 보낸 PC가 리포트를 모름. not_made: PC가 리포트를 만들지 못함(PC 로그 main.phone_copy_report).
 */
export type ReportWait = 'off' | 'loading' | 'pc_old' | 'not_made';
export function reportWait(pc: PcStatus, copy: CachedPhoneCopy | null | undefined): ReportWait {
  if (pc !== 'online') return 'off';
  if (!copy || copy.reportCap === undefined) return 'loading';
  return copy.reportCap ? 'not_made' : 'pc_old';
}

/** 달력 기간 이름(대표 11-28): "11월", "4분기", "하반기", "2026년". month는 기간 안의 아무 달 */
export const spanText = (month: string, months: Months) => {
  const end = periodEnd(month, months);
  return months === 1 ? `${monthNo(end)}월` : months === 3 ? `${monthNo(end) / 3}분기` : months === 6 ? (monthNo(end) <= 6 ? '상반기' : '하반기') : `${end.slice(0, 4)}년`;
};

/** 거래처 시트의 달마다 줄: 사본 마지막 달에서 거꾸로 여섯 달(새 달이 위) */
export function partnerMonths(copy: CopyReport, pm: { m: number[] }, n = 6): Array<{ label: string; amount: number }> {
  return pm.m
    .map((amount, i) => ({ label: `${monthNo(shiftMonth(copy.month, i - pm.m.length + 1))}월`, amount }))
    .slice(-n)
    .reverse();
}

// ── PDF(tex ADR-068 결정 11): PC와 같은 ReportDoc을 사본으로 만든다 ──

const md = (iso: string) => `${monthNo(iso)}월 ${Number(iso.slice(8, 10))}일`;

/** PC report-pdf.ts periodText와 같은 글: "2026년 11월", "2026년 9월부터 11월", "2025년 12월부터 2026년 11월" */
export function periodText(month: string, months: Months): string {
  return months === 12 ? spanText(month, months) : `${month.slice(0, 4)}년 ${spanText(month, months)}`;
}
export const reportFileName = (month: string, months: Months) => `택스오프 리포트 ${periodText(month, months)}.pdf`;

const kstText = (ms: number) => {
  const d = kstParts(ms);
  return `${d.getUTCFullYear()}년 ${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
};

const PREV: Record<Months, string> = { 1: '지난달', 3: '앞 분기', 6: '앞 반기', 12: '작년' };
const SAME_DAY_PREV: Record<Exclude<Months, 1>, string> = { 3: '지난 분기', 6: '지난 반기', 12: '작년' };
const dayRange = ({ from, to }: { from: string; to: string }) => (from === to ? `${Number(from.slice(8))}일` : `${Number(from.slice(8))}~${Number(to.slice(8))}일`);
/** PC shell-report.js prevNames와 같은 이름: bare 자료가 없을 때, row 요약 줄, than 비교 글 */
export function prevNames(v: Pick<ReportView, 'months' | 'prev'>): { bare: string; row: string; than: string } {
  const sd = v.prev?.sameDays;
  if (!sd) return { bare: PREV[v.months], row: PREV[v.months], than: PREV[v.months] };
  if (v.months === 1) {
    const name = `지난달 ${dayRange(sd)}`;
    return { bare: '지난달', row: name, than: name };
  }
  return { bare: SAME_DAY_PREV[v.months], row: `${SAME_DAY_PREV[v.months]} 같은 날까지`, than: `${SAME_DAY_PREV[v.months]} 같은 날` };
}
const than = (name: string) => `${name}보다`;
const sameAs = (name: string) => `${josa(name, '과', '와')} 같아요`;
const PCT_MAX = 1000;
function changeOf(cur: number, prev: number): { diff: number; pct: number | null } {
  const diff = cur - prev;
  const ratio = (diff / prev) * 100;
  const pct = prev > 0 && cur >= 0 ? Math.sign(ratio) * Math.round(Math.abs(ratio)) : null;
  return { diff, pct: pct !== null && pct !== 0 && pct < PCT_MAX ? pct : null };
}
/** PC shell-report.js trendText와 같은 글 */
export function trendText(cur: Line, prev: Line | undefined, names: ReturnType<typeof prevNames>, comparable?: boolean): string | null {
  if (cur.amount === null || !prev) return null;
  if (prev.amount === null || comparable === false || (prev.partial && !cur.partial)) return `비교할 ${names.bare} 자료가 없어요`;
  const { diff, pct } = changeOf(cur.amount, prev.amount);
  if (!diff) return sameAs(names.than);
  const sign = diff > 0 ? '+' : '−';
  return `${than(names.than)} ${sign}${bigWon(Math.abs(diff))}${pct === null ? '' : ` (${sign}${Math.abs(pct)}%)`}`;
}

/** PC headline: "11월 매출은 563만원, 지난달보다 10% 많아요" (compare = 작년과 비교) */
export function headlineText(v: ReportView, compare: boolean): string | null {
  const total = v.sales.total.amount;
  if (total === null) return null;
  const what = `${spanText(v.month, v.months)} 매출은 ${shortWon(total)}`;
  let base: { name: string; amount: number } | null = null;
  if (compare) {
    if (v.lastYear?.amount != null && !v.sales.total.partial) {
      const day = v.unfinished ? '같은 날' : '같은 때';
      base = { name: v.months === 12 ? `작년 ${day}` : `작년 ${spanText(v.month, v.months)}${v.unfinished ? ' 같은 날' : ''}`, amount: v.lastYear.amount };
    }
  } else if (v.prev && v.prev.comparable.sales !== false && v.prev.sales.amount !== null && !(v.prev.sales.partial && !v.sales.total.partial)) {
    base = { name: prevNames(v).than, amount: v.prev.sales.amount };
  }
  if (!base) return `${what}이에요`;
  const { diff, pct } = changeOf(total, base.amount);
  if (!diff) return `${what}, ${sameAs(base.name)}`;
  return `${what}, ${than(base.name)} ${pct === null ? shortWon(Math.abs(diff)) : `${Math.abs(pct)}%`} ${diff > 0 ? '많아요' : '적어요'}`;
}

/** PC whyCard: 매출이 늘었으면 늘어난 셋, 줄었으면 줄어든 셋 */
export function whyOf(v: ReportView): { title: string; up: boolean; rows: Array<{ label: string; delta: number }> } | null {
  const cur = v.sales.total.amount;
  const prev = v.prev?.sales.amount ?? null;
  const diff = cur !== null && prev !== null ? cur - prev : 0;
  const rows = v.why.filter((x) => (diff > 0 ? x.delta > 0 : x.delta < 0)).slice(0, 3);
  if (!rows.length || !diff) return null;
  return {
    title: `${spanText(v.month, v.months)} 매출이 왜 ${diff > 0 ? '늘었을까' : '줄었을까'}`,
    up: diff > 0,
    rows: rows.map((x) => ({ label: x.kind === 'item' ? `${x.name ?? '품목 없음'} 품목` : (x.name ?? '이름 없음'), delta: x.delta })),
  };
}
/** 요약 카드 평균: 1개월은 하루 평균, 그 밖은 한 달 평균 */
export function averageOf(total: Line, months: Months, days: number, known: number): { label: string; amount: number | null } {
  if (total.amount === null) return { label: '평균', amount: null };
  return months === 1 ? { label: '하루 평균', amount: total.amount / Math.max(1, days) } : { label: '한 달 평균', amount: known ? total.amount / known : null };
}

/** 신고 기한까지 남은 날(" D-58"), 지났으면 빈 글 */
export function ddayText(today: string, day: string): string {
  const n = Math.round((Date.parse(day) - Date.parse(today)) / 86_400_000);
  return n > 0 ? ` D-${n}` : n === 0 ? ' D-DAY' : '';
}

/** 들어온 돈에서 나간 돈을 뺀 줄(PC 통장 카드와 같은 말). 부호 대신 말로 나눈다 */
export const netLabel = (net: number | null | undefined) => (typeof net === 'number' && net < 0 ? '줄어든 돈' : '늘어난 돈');

export function reportDocOf(copy: CopyReport, v: ReportView, nowMs: number): ReportDoc {
  const L = (label: string, l: Line) => ({ label, amount: l.amount, partial: l.partial });
  const s = v.sales;
  const p = v.purchase;
  const sales = [L('세금계산서', s.inv), L('현금영수증', s.cr), L('카드 매출', s.card), ...(s.cash.amount !== null ? [L('현금 매출', s.cash)] : [])];
  const purchase = [L('세금계산서', p.inv), L('사업용 카드', p.card), L('현금영수증', p.cr), ...(p.rcpt.amount ? [L('영수증', p.rcpt)] : []), ...(p.pay.amount !== null ? [L('급여', p.pay)] : [])];
  const partners = (r: Rank): ReportDocPartners => ({
    rows: r.rows.map((x): ReportDocRank => ({ name: x.name, count: x.n, amount: x.amount, share: x.share })),
    rest: r.rest ? { name: `그 밖에 ${r.rest.k}곳`, n: r.rest.k, count: r.rest.n, amount: r.rest.amount, share: r.rest.share } : null,
    total: r.total,
    count: r.rows.reduce((a, x) => a + x.n, 0) + (r.rest?.n ?? 0),
  });
  const days = v.balances.map((b) => b.day).filter((d): d is string => !!d).sort();
  const bankOn = !!v.bank;
  return {
    bizName: copy.biz?.name ?? '', bizNo: copy.biz?.bizNo ?? null, period: periodText(v.month, v.months), made: kstText(nowMs),
    bankTo: bankOn && copy.bankTo ? `${md(copy.bankTo)}까지` : null,
    hometaxTo: copy.hometaxTo ? `${md(copy.hometaxTo)}까지` : null,
    sales, salesTotal: L('합계', s.total), purchase, purchaseTotal: L('합계', p.total),
    bank: { ...(v.bank ?? { in: 0, out: 0, net: 0 }), ownOut: 0 },
    months: v.chart.map((c) => ({ label: `${monthNo(c.month)}월`, on: c.inWindow, sales: c.sales.total.amount, purchase: c.purchase.total.amount, in: c.bank?.in ?? 0, out: c.bank?.out ?? 0 })),
    partnersSale: v.ranks ? partners(v.ranks.ps) : null,
    partnersPurchase: v.ranks ? partners(v.ranks.pp) : null,
    itemsSale: v.ranks ? v.ranks.is.rows.map((x) => ({ name: x.name, count: x.n, amount: x.amount, share: x.share })) : null,
    bankOut: v.bankOut.map(({ label, amount }) => ({ label, amount })),
    bankIn: v.bankIn.map(({ label, amount }) => ({ label, amount })),
    balances: v.balances.map(({ label, amount }) => ({ label, amount })),
    balanceDay: days.length ? md(days.at(-1)!) : null,
    salesTrend: trendText(s.total, v.prev?.sales, prevNames(v), v.prev?.comparable.sales),
    purchaseTrend: trendText(p.total, v.prev?.purchase, prevNames(v), v.prev?.comparable.purchase),
    salesRows: summaryRows(s.total, v.prev?.sales, v.prev?.comparable.sales, v, v.known.sales),
    purchaseRows: summaryRows(p.total, v.prev?.purchase, v.prev?.comparable.purchase, v, v.known.purchase),
    vat: v.vat ? { title: vatTitle(v.vat), deadline: `${md(v.vat.dl)}${ddayText(copy.today, v.vat.dl)}`, sale: v.vat.s, purchase: v.vat.p, due: vatDueOf(v.vat), waiting: v.vat.waiting } : null,
    headline: headlineText(v, false),
    why: whyOf(v),
    receivable: v.recv ? { waiting: v.recv.left - v.recv.lateA, late: v.recv.lateA, lateCount: v.recv.lateN } : null,
    bankLinked: bankOn,
  };
}

function summaryRows(total: Line, prev: Line | undefined, comparable: boolean | undefined, v: ReportView, known: number) {
  const avg = averageOf(total, v.months, v.days, known);
  return [
    ...(prev ? [comparable === false ? { label: prevNames(v).row, amount: null, note: '일부만 받았어요' } : { label: prevNames(v).row, amount: prev.amount }] : []),
    avg,
  ];
}
