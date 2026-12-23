import type { CopyLine, CopyNotice, CopyRank, CopyReport, PhoneCopyBody } from '@sax/remote';
import { emptyData, type AppData } from '../storage/state';
import type { DocItem } from '../docs/box';
import { kstDay } from '../kst';
import { periodEnd, shiftMonth, type Months } from '../report';

/** 둘러보기에 나오는 사업장, 거래처, 금액은 모두 지어낸 것이다. */
const DAY = 86_400_000;
const PC_ID = 'tour-pc';
export const TOUR_BIZ = { name: '온결디자인', bizNo: '123-45-67890' };

const PARTNERS: ReadonlyArray<{ name: string; rep: string; item: string; supply: number; ago: number }> = [
  { name: '(주)한빛식품', rep: '김민수', item: '로고 디자인', supply: 500_000, ago: 2 },
  { name: '바른인테리어', rep: '이서연', item: '인쇄물', supply: 650_000, ago: 4 },
  { name: '가람물산', rep: '박지훈', item: '유지보수', supply: 800_000, ago: 9 },
  { name: '도담카페', rep: '최유진', item: '메뉴판', supply: 400_000, ago: 16 },
  { name: '새봄디자인', rep: '정하늘', item: '간판', supply: 1_100_000, ago: 23 },
  { name: '누리상사', rep: '한도윤', item: '명함', supply: 250_000, ago: 31 },
];
const SALES = [3_850_000, 4_120_000, 5_300_000, 4_780_000, 6_210_000, 5_940_000, 4_400_000, 5_120_000, 6_830_000, 7_150_000, 6_420_000, 5_310_000];
const BUY = [1_200_000, 1_540_000, 1_980_000, 1_760_000, 2_100_000, 2_350_000, 1_640_000, 1_890_000, 2_420_000, 2_630_000, 2_210_000, 1_840_000];
const ITEMS = ['로고 디자인', '인쇄물', '유지보수'];

const line = (a: number | null): CopyLine => ({ a, p: false });
const sum = (xs: readonly number[]) => xs.reduce((n, x) => n + x, 0);
const monthBack = (month: string, n: number) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 - n, 1)).toISOString().slice(0, 7);
const approvalNo = (day: string, n: number) => `${day.replace(/-/g, '')}-41000000-${String(n).padStart(8, '0')}`;

/** 처음부터 있던 계산서 여섯 장 가운데 넷은 아직 받지 않았고, 그중 넷째(도담카페)는 기한이 지났다. 둘러보기에서 낸 것은 모두 받을 돈이다. */
export function tourOwed(approval: string | null | undefined): 'due' | 'late' | 'paid' {
  const n = PARTNERS.findIndex((p, i) => approval?.endsWith(`-41000000-${String(i + 1).padStart(8, '0')}`));
  return n === 3 ? 'late' : n > 3 ? 'paid' : 'due';
}

function rank(names: readonly string[], total: number, partners: boolean): CopyRank {
  const weights = names.map((_, i) => names.length - i);
  const all = sum(weights) + 1;
  const rows = names.map((name, i) => ({ name, n: weights[i]!, a: Math.round((total * weights[i]!) / all), pct: Math.round((100 * weights[i]!) / all), ...(partners ? { settled: weights[i]!, left: 0, late: 0, i } : {}) }));
  const rest = total - sum(rows.map((r) => r.a));
  return { rows, rest: { k: 1, n: 1, a: rest, pct: 100 - sum(rows.map((r) => r.pct)) }, total } as CopyRank;
}

const total = (l: Partial<Record<string, CopyLine>>) => sum(Object.values(l).map((x) => x?.a ?? 0));
const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10);

/** PC 엔진처럼 덜 끝난 기간은 앞 기간과 작년을 같은 날까지만 센다. 끝 달의 같은 날까지 몫은 그달의 90%로 지어낸다. */
function before(rows: CopyReport['months'], today: string, n: Months): Pick<CopyReport['windows'][number], 'prev' | 'lys'> {
  const month = today.slice(0, 7);
  const from = shiftMonth(periodEnd(month, n), 1 - n);
  const prevFrom = `${shiftMonth(from, -n)}-01`;
  const to = addDays(prevFrom, (Date.parse(today) - Date.parse(`${from}-01`)) / DAY);
  const cut = today < addDays(`${shiftMonth(from, n)}-01`, -1) && to < addDays(`${from}-01`, -1);
  const gone = rows.filter((r) => r.month >= from);
  const upTo = (xs: number[]) => line(sum(xs.map((x, i) => (cut && i === xs.length - 1 ? Math.round(x * 0.9) : x))));
  const last = n === 12 ? gone : rows.filter((r) => r.month >= prevFrom.slice(0, 7) && r.month < from).slice(0, cut ? gone.length : n);
  const s = last.map((r) => (n === 12 ? r.ly!.s.a! : total(r.sales)));
  const p = last.map((r) => (n === 12 ? r.ly!.p.a! : total(r.purchase)));
  return { prev: { s: upTo(s), p: upTo(p), ...(cut ? { sd: { from: prevFrom, to } } : {}) }, lys: upTo(gone.map((r) => r.ly!.s.a!)) };
}

function report(today: string): CopyReport {
  const month = today.slice(0, 7);
  const names = PARTNERS.map((p) => p.name);
  const last = (xs: readonly number[], n: number) => sum(xs.slice(-n));
  const h = Number(month.slice(5, 7)) <= 6 ? 1 : 2;
  const y = Number(month.slice(0, 4));
  const inHalf = ((Number(month.slice(5, 7)) - 1) % 6) + 1;
  const months: CopyReport['months'] = SALES.map((s, i) => ({
    month: monthBack(month, 11 - i),
    sales: { inv: line(s), cr: line(460_000), card: line(0), cash: line(0) },
    purchase: { inv: line(BUY[i]!), card: line(410_000), cr: line(30_000), rcpt: line(0), pay: line(0) },
    bank: { in: s, out: BUY[i]! + 300_000, done: i < 11, bin: { receivable: s }, bout: { payable: BUY[i]!, card_payment: 300_000 } },
    ly: { s: line(Math.round(s * 0.9)), p: line(Math.round(BUY[i]! * 0.9)) },
  }));
  return {
    month,
    today,
    bankTo: today,
    hometaxTo: today,
    months,
    windows: ([1, 3, 6, 12] as const).map((n) => ({
      months: n,
      ...before(months, today, n),
      ps: rank(names, last(SALES, n), true),
      pp: rank(['미래종이', '하늘잉크'], last(BUY, n), true),
      is: rank(ITEMS, last(SALES, n), false),
      ip: rank(['종이', '잉크'], last(BUY, n), false),
    })),
    vat: { h, from: `${y}-${h === 1 ? '01' : '07'}-01`, to: h === 1 ? `${y}-06-30` : `${y}-12-31`, s: Math.floor(last(SALES, inHalf) / 10), sn: inHalf * 6, p: Math.floor(last(BUY, inHalf) / 10), dl: h === 1 ? `${y}-07-25` : `${y + 1}-01-25` },
    balances: [{ bank: '사업용 통장', last4: '1234', a: 18_420_300, d: today }],
    biz: TOUR_BIZ,
  } as CopyReport;
}

function notices(now: number): CopyNotice[] {
  return [
    { id: 'recv', kind: 'recv', text: '기한이 지난 돈이 44만원 있어요.', tone: 'late', at: now - 2 * 3_600_000 },
    { id: 'cp:가람물산', kind: 'invoice', text: '가람물산에 지난달처럼 88만원 발급할까요?', at: now - DAY, cp: 'cp2', amount: 800_000, vat: 'separate', item: '유지보수' },
  ];
}

export function tourData(textSize: AppData['textSize'], now = Date.now()): AppData {
  const today = kstDay(now);
  const day = (ago: number) => kstDay(now - ago * DAY);
  const copy: PhoneCopyBody = {
    asOf: now,
    counterparties: PARTNERS.map((p, i) => ({ ref: `cp${i}`, name: p.name, bizNo: `${110 + i}-8${i}-1234${i}`, rep: p.rep, item: p.item, emailHint: `sa***@example.com`, last: { supply: p.supply, vatMode: 'excl', item: p.item, day: day(p.ago) } })),
    issued: PARTNERS.map((p, i) => ({ ref: `cp${i}`, name: p.name, day: day(p.ago), wrtDay: day(p.ago), supply: p.supply, tax: p.supply / 10, total: (p.supply * 11) / 10, item: p.item, approvalNo: approvalNo(day(p.ago), i + 1) })),
    money: {
      asOf: now,
      accounts: 1,
      receivable: { unpaidCount: 4, unpaidTotal: 2_585_000, overdueCount: 1, overdueTotal: 440_000, dueSoonCount: 2, dueSoonTotal: 1_265_000, reviewCount: 0 },
      payable: { unpaidCount: 1, unpaidTotal: 660_000, overdueCount: 0, overdueTotal: 0, dueSoonCount: 1, dueSoonTotal: 660_000, reviewCount: 0 },
      cashflow: { month: today.slice(0, 7), complete: true, inTotal: SALES.at(-1)!, outTotal: BUY.at(-1)! + 300_000, net: SALES.at(-1)! - BUY.at(-1)! - 300_000, in30: 2_585_000, out30: 660_000, noDueOutCount: 0, alerts: [] },
    },
    report: report(today),
    vatDefault: 'separate',
    notices: notices(now),
  };
  return {
    ...emptyData(),
    pair: { pairId: PC_ID, desktopStatic: '', desktopVd: '', desktopDeviceId: PC_ID, kvPub: '', mbxId: '', tokRead: '', tokWrite: '', mbxEpoch: 0, relayHost: '', pairedAt: now, desktopName: '예시 PC' },
    pcCopy: { ...copy, ownerDesktopDeviceId: PC_ID, reportCap: true },
    px: { pxId: PC_ID, state: 'enrolled', at: now },
    textSize,
  };
}

export function tourDocs(now = Date.now()): DocItem[] {
  const doc = (docId: string, name: string, docType: string, ago: number): DocItem => ({ docId, name, docType, issuedOn: kstDay(now - ago * DAY), bytes: 0, sha256: '' });
  return [
    doc('tour-1', '사업자등록증명', 'biz_registration_cert', 12),
    doc('tour-2', '부가세 과세표준증명', 'vat_tax_base_cert', 20),
    doc('tour-3', '(주)한빛식품 세금계산서', 'tax_invoice', 2),
    doc('tour-4', '임대차계약서', 'other', 60),
  ];
}
