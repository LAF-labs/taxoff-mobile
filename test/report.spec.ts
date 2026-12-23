import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { describe, it } from 'node:test';

const VENDOR: Record<string, string> = {
  '@sax/remote': '../vendor/sax-remote/src/index.ts',
  '@sax/redaction': '../vendor/sax-redaction/src/index.ts',
  '@sax/chat-core': '../vendor/sax-chat-core/src/index.ts',
};
registerHooks({
  resolve(spec, ctx, next) {
    const to = VENDOR[spec];
    return to ? next(new URL(to, import.meta.url).href, ctx) : next(spec, ctx);
  },
});

const { decodeEnvelope, encodeEnvelope, makeEnvelope, reportDocHtml, ulid } = await import('@sax/remote');
const { netLabel, clampMonth, headlineText, monthsFor, partnerMonths, periodText, reportDocOf, reportFileName, reportView, reportWait, spanText, topOf, whyOf } = await import('../src/report.ts');
const { newerCopy } = await import('../src/net/pcCopy.ts');
type Copy = import('@sax/remote').CopyReport;
type Month = Copy['months'][number];

const L = (a: number | null, p = false) => ({ a, p });
const MONTHS = ['2025-12', '2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'];
const month = (m: string, i: number): Month => ({
  month: m,
  sales: { inv: L(1_000_000 * (i + 1)), cr: L(i === 10 ? null : 10_000), card: L(20_000), cash: L(i === 11 ? 5_000 : null) },
  purchase: { inv: L(300_000), card: L(40_000), cr: L(2_000), rcpt: L(0), pay: L(i >= 10 ? 600_000 : null) },
  ...(i >= 9 ? { bank: { in: 900_000, out: 700_000, done: true, bin: { receivable: 800_000, interest: 100_000 }, bout: { payable: 400_000, payroll: 300_000 } } } : {}),
});
const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `거래처${i + 1}`, n: 1, a: 1_000 * (n - i), pct: 10, left: i === 0 ? 2_500 : 0, i: i === 0 ? 0 : undefined })).map(({ i, ...r }) => (i === undefined ? r : { ...r, i }));
const COPY: Copy = {
  month: '2026-11',
  today: '2026-11-25',
  bankTo: '2026-11-24',
  hometaxTo: '2026-11-25',
  months: MONTHS.map(month),
  windows: ([1, 3, 6, 12] as const).map((w) => ({
    months: w,
    ps: { rows: rows(8), rest: { k: 3, n: 4, a: 900, pct: 3 }, total: 40_000 },
    pp: { rows: [], rest: null, total: 0 },
    is: { rows: [{ name: '유지보수', n: 6, a: 15_600_000, pct: 37 }, { name: null, n: 1, a: 10, pct: 0 }], rest: null, total: 15_600_010 },
    ip: { rows: [], rest: null, total: 0 },
  })),
  balances: [
    { bank: '우리은행', last4: '1234', a: 21_480_300, d: '2026-11-24' },
    { bank: '국민은행', last4: '5678', a: null },
  ],
  pm: [{ m: [0, 0, 0, 0, 0, 0, 100, 200, 300, 400, 500, 8_000], d: 32 }],
  biz: { name: '가나상사', bizNo: '123-45-67890' },
};

describe('폰 월 리포트 사본 읽기(tex ADR-068 결정 8)', () => {
  it('PC가 보낸 사본은 봉투 검증을 지나고, 그 밖 칸 없이 그대로 돌아온다', () => {
    const env = makeEnvelope('phone.copy', { asOf: 1, counterparties: [], report: COPY }, { pairId: ulid(), from: 'desktop', seq: 1 });
    assert.deepEqual(decodeEnvelope(encodeEnvelope(env))?.body, env.body);
  });

  it('한 달 평균은 자료가 있는 달로만 나눈다(PC와 같다)', () => {
    const none = { inv: L(null), cr: L(null), card: L(null) };
    const fromJuly: Copy = { ...COPY, months: COPY.months.map((m) => (m.month < '2026-07' ? { ...m, sales: { ...none, cash: L(null) }, purchase: { ...none, rcpt: L(0), pay: L(null) } } : m)) };
    for (const months of [6, 12] as const) {
      const v = reportView(fromJuly, '2026-11', months);
      const doc = reportDocOf(fromJuly, v, 0);
      assert.deepEqual(doc.salesRows!.at(-1), { label: '한 달 평균', amount: v.sales.total.amount! / 5 });
      assert.deepEqual(doc.purchaseRows!.at(-1), { label: '한 달 평균', amount: v.purchase.total.amount! / 5 });
    }
  });

  it('기간 합은 PC 엔진과 같은 규칙: 모르는 달이 있으면 일부, 넣지 않은 현금매출과 급여는 합계를 막지 않는다', () => {
    const one = reportView(COPY, '2026-11', 1);
    assert.deepEqual(one.sales.inv, { amount: 12_000_000, partial: false });
    assert.deepEqual(one.sales.cash, { amount: 5_000, partial: false });
    assert.deepEqual(one.sales.total, { amount: 12_000_000 + 10_000 + 20_000 + 5_000, partial: false });
    // 3개월은 달력 분기(대표 11-28): 11월이 든 4분기는 10월부터 12월, 합계는 사본 마지막 달(11월)까지
    const three = reportView(COPY, '2026-11', 3);
    // 10월 현금영수증을 받지 못함: 아는 달만 더하고 일부로 표시, 합계도 일부
    assert.deepEqual(three.sales.cr, { amount: 10_000, partial: true });
    assert.equal(three.sales.total.partial, true);
    assert.deepEqual(three.purchase.pay, { amount: 1_200_000, partial: false });
    assert.deepEqual(three.known, { sales: 2, purchase: 2 }, '4분기의 지난 달은 10월과 11월');
    assert.equal(three.purchase.total.partial, false, '급여가 없는 달은 합계를 일부로 만들지 않는다');
    assert.deepEqual(three.bank, { in: 1_800_000, out: 1_400_000, net: 400_000 });
    assert.deepEqual(three.bankOut, [{ key: 'payable', label: '매입 결제', amount: 800_000 }, { key: 'payroll', label: '급여', amount: 600_000 }]);
    assert.deepEqual(three.bankIn.map((x) => x.label), ['받을 돈', '이자']);
    const loan: Copy = { ...COPY, months: COPY.months.map((m, i) => (i === 11 && m.bank ? { ...m, bank: { ...m.bank, out: 300_000, bout: { interest: 200_000, other: 100_000 } } } : m)) };
    assert.deepEqual(reportView(loan, '2026-11', 1).bankOut, [{ key: 'interest', label: '이자', amount: 200_000 }, { key: 'other', label: '기타', amount: 100_000 }], '나간 대출 이자는 따로 보이고 갈래 합이 나간 돈과 같다');
    // 3분기(7월부터 9월)에는 9월에만 계좌가 있다. 2분기는 계좌가 하나도 없어 통장은 null(0으로 보이지 않는다)
    assert.equal(reportView(COPY, '2026-05', 3).bank, null);
    const blank = { ...COPY, months: COPY.months.map((m, i) => (i === 11 ? { ...m, sales: { inv: L(null), cr: L(null), card: L(null), cash: L(null) } } : m)) };
    assert.deepEqual(reportView(blank, '2026-11', 1).sales.total, { amount: null, partial: false }, '받은 칸이 하나도 없는 달은 0원이 아니라 모름');
  });

  it('막대는 6칸(1년이면 12칸), 고른 기간 밖은 흐리게, 고른 달 표시', () => {
    const v = reportView(COPY, '2026-11', 3);
    assert.deepEqual(v.chart.map((c) => [c.label, c.inWindow, c.on, c.future]), [['7월', false, false, false], ['8월', false, false, false], ['9월', false, false, false], ['10월', true, false, false], ['11월', true, true, false], ['12월', true, false, true]]);
    const y = reportView(COPY, '2026-11', 12);
    assert.deepEqual(y.chart.map((c) => c.label), ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12']);
    assert.ok(y.chart.every((c) => c.inWindow));
    assert.equal(y.chart[0]!.sales.total.amount, 2_000_000 + 30_000);
  });

  it('앞 달로는 막대 칸을 채울 수 있는 데까지만, 1년은 마지막 달 하나. 순위는 마지막 달에만 있다', () => {
    assert.deepEqual(monthsFor(COPY, 1), MONTHS.slice(5));
    // 1년은 올해(1월부터), 분기는 막대 6칸이 사본에 다 있는 2분기부터
    assert.deepEqual(monthsFor(COPY, 12), MONTHS.slice(1));
    assert.equal(monthsFor(COPY, 3)[0], '2026-04');
    assert.equal(clampMonth(COPY, '2026-03', 1), '2026-05');
    assert.equal(clampMonth(COPY, '2025-12', 12), '2026-01');
    assert.equal(reportView(COPY, '2026-05', 3).first, true);
    assert.equal(reportView(COPY, '2026-05', 1).first, true);
    const past = reportView(COPY, '2026-10', 1);
    assert.equal(past.latest, false);
    assert.equal(past.ranks, null);
    assert.ok(reportView(COPY, '2026-11', 1).ranks);
  });

  it('카드 순위: 위 다섯 줄, 나머지는 사본의 10줄 밖 묶음까지 더한 "그 밖에" 한 줄, 거래처 줄은 12달 값을 붙인다', () => {
    const r = reportView(COPY, '2026-11', 1).ranks!;
    const top = topOf(r.ps);
    assert.deepEqual(top.rows.map((x) => x.name), ['거래처1', '거래처2', '거래처3', '거래처4', '거래처5']);
    assert.deepEqual(top.rest, { name: '그 밖에 6곳', n: 7, amount: 3_000 + 2_000 + 1_000 + 900, share: 6_900 / 40_000 });
    assert.equal(top.more, true);
    assert.deepEqual(r.ps.rows[0]!.pm, COPY.pm![0]);
    assert.equal(r.ps.rows[0]!.left, 2_500);
    assert.equal(r.ps.rows[1]!.pm, undefined);
    assert.equal(r.is.rows[1]!.name, '품목 없음');
    assert.deepEqual(topOf(r.is), { rows: r.is.rows, rest: null, more: false });
  });

  it('거래처 시트: 사본 마지막 달에서 거꾸로 여섯 달, 기간 글', () => {
    assert.deepEqual(partnerMonths(COPY, COPY.pm![0]!), [
      { label: '11월', amount: 8_000 },
      { label: '10월', amount: 500 },
      { label: '9월', amount: 400 },
      { label: '8월', amount: 300 },
      { label: '7월', amount: 200 },
      { label: '6월', amount: 100 },
    ]);
    assert.equal(spanText('2026-11', 1), '11월');
    assert.equal(spanText('2026-02', 3), '1분기');
    assert.equal(spanText('2026-11', 6), '하반기');
    assert.equal(spanText('2026-11', 12), '2026년');
  });

  it('PDF는 PC와 같은 이름과 묶음. 앞 달은 순위 묶음을 빼고 "없음"으로 그리지 않는다', () => {
    assert.equal(periodText('2026-11', 3), '2026년 4분기');
    assert.equal(periodText('2026-02', 6), '2026년 상반기');
    assert.equal(reportFileName('2026-11', 1), '택스오프 리포트 2026년 11월.pdf');
    const now = Date.parse('2026-11-25T20:52:00+09:00');
    const doc = reportDocOf(COPY, reportView(COPY, '2026-11', 1), now);
    assert.equal(doc.bizName, '가나상사');
    assert.equal(doc.made, '2026년 11월 25일 20:52');
    assert.equal(doc.bankTo, '11월 24일까지');
    assert.equal(doc.balanceDay, '11월 24일');
    assert.deepEqual(doc.partnersSale?.rest, { n: 3, name: '그 밖에 3곳', count: 4, amount: 900, share: 0.03 });
    assert.equal(doc.partnersSale?.count, 8 + 4);
    const html = reportDocHtml(doc);
    for (const want of ['가나상사 리포트', '2026년 11월', '매출은 어디서', '거래처1', '많이 판 품목', '지금 잔액', '확인 못 함']) assert.ok(html.includes(want), want);
    for (const [net, label] of [[-500_000, '줄어든 돈'], [0, '늘어난 돈'], [500_000, '늘어난 돈']] as const) {
      const bank = reportDocHtml({ ...doc, bankLinked: true, bank: { in: 1_000_000, out: 1_000_000 - net, net, ownOut: 0 } }).split('통장</').at(-1)!;
      assert.equal(netLabel(net), label);
      assert.ok(bank.includes(label) && !bank.includes('−'), label);
    }
    const past = reportDocOf(COPY, reportView(COPY, '2026-10', 1), now);
    assert.equal(past.partnersSale, null);
    const pastHtml = reportDocHtml(past);
    assert.ok(!pastHtml.includes('많이 판 거래처') && !pastHtml.includes('많이 판 품목') && !pastHtml.includes('<td>없음</td>'));
    assert.ok(pastHtml.includes('2026년 10월'));
  });

  it('리포트가 없을 때: PC가 켜져 있으면 "PC가 켜지면"이라고 하지 않고 옛 PC와 못 만든 것을 가른다', () => {
    const base = { asOf: 1, counterparties: [] };
    assert.equal(reportWait('offline', { ...base, reportCap: true }), 'off');
    assert.equal(reportWait('connecting', null), 'off');
    assert.equal(reportWait('online', null), 'loading');
    assert.equal(reportWait('online', base), 'loading', '이번 연결의 사본이 오기 전(저장된 옛 사본)');
    assert.equal(reportWait('online', { ...base, reportCap: false }), 'pc_old');
    assert.equal(reportWait('online', { ...base, reportCap: true }), 'not_made');
  });

  it('새 사본에 리포트가 없으면(PC가 읽지 못했거나 한 프레임에 넣으려 뺌) 같은 PC의 마지막 리포트를 둔다', () => {
    const have = { asOf: 1, counterparties: [], report: COPY, ownerDesktopDeviceId: 'pc1' };
    assert.equal(newerCopy(have, { asOf: 2, counterparties: [], ownerDesktopDeviceId: 'pc1' }).report, COPY);
    assert.equal(newerCopy(have, { asOf: 2, counterparties: [], ownerDesktopDeviceId: 'pc2' }).report, undefined, '다른 PC의 리포트는 잇지 않는다');
  });
  it('report.v3 사본: 작년 같은 달 점선, 한 줄 요약, 왜 늘었을까는 매출이 늘어난 쪽만', () => {
    const last = { ...COPY.months.at(-1)!, ly: { s: L(10_000_000), p: L(null) } };
    const w1 = { ...COPY.windows[0]!, prev: { s: L(11_030_000), p: L(342_000) }, why: [{ k: 'p' as const, name: '거래처1', d: 500_000 }, { k: 'i' as const, name: '유지보수', d: -300_000 }, { k: 'p' as const, name: '거래처2', d: 200_000 }] };
    const copy = { ...COPY, months: [...COPY.months.slice(0, -1), last], windows: [w1, ...COPY.windows.slice(1)] };
    const v = reportView(copy, '2026-11', 1);
    assert.equal(v.chart.at(-1)!.lastYear?.amount, 10_000_000);
    assert.equal(v.chart.at(-2)!.lastYear, null, '작년 값이 없는 달은 모름');
    assert.equal(headlineText(v, true), '11월 매출은 1,204만원이에요', '달이 덜 끝났는데 같은 날까지의 작년 값(lys)이 없으면 작년 달 전체와 비교하지 않는다');
    assert.equal(headlineText(v, false), '11월 매출은 1,204만원이에요', 'report.v6 앞 PC가 보낸 지난달 전체와도 비교하지 않는다');
    assert.equal(v.prev, null);
    assert.equal(whyOf(v), null);
    const v6 = reportView({ ...copy, windows: [{ ...w1, prev: { ...w1.prev, sd: { from: '2026-10-01', to: '2026-10-25' } }, lys: L(10_000_000) }, ...COPY.windows.slice(1)] }, '2026-11', 1);
    assert.match(headlineText(v6, false)!, /^11월 매출은 1,204만원, 지난달 1~25일보다 9% 많아요$/);
    assert.equal(headlineText(v6, true), '11월 매출은 1,204만원, 작년 11월 같은 날보다 20% 많아요');
    const why = whyOf(v6)!;
    assert.equal(why.title, '11월 매출이 왜 늘었을까');
    assert.deepEqual(why.rows.map((r) => r.label), ['거래처1', '거래처2']);
  });
});
