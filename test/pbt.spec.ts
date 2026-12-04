import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { describe, it } from 'node:test';
import fc from 'fast-check';
import type { BookCmd } from '../src/book.ts';
import type { Job, JobState } from '../src/queue.ts';

registerHooks({
  resolve(spec, ctx, next) {
    return spec === '@sax/remote' ? next(new URL('../vendor/sax-remote/src/index.ts', import.meta.url).href, ctx) : next(spec, ctx);
  },
});

const { masked } = await import('../src/ui/mask.ts');
const issue = await import('../src/issue.ts');
const queue = await import('../src/queue.ts');
const book = await import('../src/book.ts');
const form = await import('../src/capture/invoice-form.ts');
const phoneCmd = await import('../src/phoneCmd.ts');
const text = await import('../src/ui/text.ts');

const digitsOf = (s: string) => s.replace(/\D/g, '');

describe('속성: 폰 입력과 목록', () => {
  it('+82로 붙여넣은 휴대폰 번호는 010 번호와 같은 모양이 된다(#127)', () => {
    const mobile = fc.tuple(fc.constantFrom('10', '11', '16', '17', '19'), fc.stringMatching(/^\d{7,8}$/));
    const paste = fc.constantFrom((n: string) => `+82 ${n}`, (n: string) => `+82-0${n}`, (n: string) => `+82${n.slice(0, 2)}-${n.slice(2)}`, (n: string) => `82 0${n}`);
    fc.assert(fc.property(mobile, paste, ([head, rest], how) => assert.equal(masked('phone', how(`${head}${rest}`)), masked('phone', `0${head}${rest}`))));
  });

  it('부가세 포함 합계를 나누면 세액은 언제나 공급가액의 10% 버림이고, 합계는 적은 값이거나 1 작다(ab91e7d)', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 1e12 }), (n) => {
        const a = issue.splitAmount(n, 'incl');
        assert.equal(a.tax, Math.floor(a.supply / 10));
        assert.equal(a.total, a.supply + a.tax);
        assert.ok(a.total === n || (a.inexact === true && a.total < n && a.supply + 1 + Math.floor((a.supply + 1) / 10) > n), JSON.stringify({ n, a }));
      }),
    );
  });

  it('PC가 이미 가져간 시작 확인은 시간이 지나도 만료되지 않는다(ab91e7d)', () => {
    const states: JobState[] = ['entrusted', 'phoneWaiting', 'confirmStart'];
    fc.assert(
      fc.property(fc.constantFrom(...states), fc.nat({ max: 30 * 86_400_000 }), (state, later) => {
        const job: Job = { id: 'j', title: '세금계산서', amount: 1_100, createdAt: 0, state };
        const at = queue.stateAt(job, later);
        assert.equal(at, (state === 'confirmStart' || later < queue.EXPIRE_MS) ? state : 'expired');
      }),
    );
  });

  it('종이 세금계산서 확인 화면에서 공급가액을 한 글자씩 쳐도 세액은 10%, 합계는 공급가액 + 세액이다(bdc5acb)', () => {
    fc.assert(
      fc.property(fc.stringMatching(/^[1-9]\d{0,9}$/), (typed) => {
        let cur = form.emptyInvoiceForm();
        cur = { ...cur, docKind: 'tax_invoice' };
        for (let i = 1; i <= typed.length; i++) cur = form.editInvoiceForm(cur, 'supply', typed.slice(0, i), new Set(['supply']));
        const supply = Number(typed);
        assert.equal(form.num(cur.vat), Math.floor(supply / 10));
        assert.equal(form.num(cur.total), supply + Math.floor(supply / 10));
      }),
    );
  });

  it('PC가 저장한 새 거래처는 사본에 아직 없거나 사본 상한에 빠져도 목록에서 사라지지 않는다(81a3189)', () => {
    const saved = fc.record({ n: fc.integer({ min: 0, max: 4 }), savedAt: fc.integer({ min: 1_000, max: 2_000 }), inCopy: fc.boolean() });
    fc.assert(
      fc.property(fc.uniqueArray(saved, { selector: (x) => x.n, minLength: 1, maxLength: 5 }), fc.integer({ min: 0, max: 3_000 }), (xs, asOf) => {
        const bizNo = (n: number) => `12${n}8612345`.slice(0, 10);
        const cmds: BookCmd[] = xs.map((x) => ({ cmdId: `c${x.n}`, save: { name: `거래처${x.n}`, bizNo: bizNo(x.n) }, createdAt: x.savedAt - 500, sentAt: x.savedAt - 400, ref: `cp-${x.n}`, savedAt: x.savedAt }));
        const copy = { asOf, counterparties: xs.filter((x) => x.inCopy).map((x) => ({ ref: `cp-${x.n}`, name: `거래처${x.n}`, bizNo: bizNo(x.n) })) } as unknown as Parameters<typeof book.customersOf>[0];
        const list = book.customersOf(copy, cmds);
        for (const x of xs) assert.ok(list.some((c) => digitsOf(c.bizNo) === bizNo(x.n)), `거래처${x.n}`);
      }),
    );
  });

  it('거래처 이름, 제목, 합계가 어떤 빈 값이어도 진행 카드 제목과 금액 글에 null, undefined, NaN이 새지 않는다(55fdabb)', () => {
    const LEAK = /\b(null|undefined|NaN|Infinity)\b|\[object /;
    const name = fc.oneof(fc.constant(null), fc.constant(undefined), fc.stringMatching(/^\s*$/), fc.constantFrom('새봄꽃집', '일호유통', ' 동네빵집 '));
    const total = fc.oneof(fc.constant(null), fc.constant(undefined), fc.double(), fc.integer({ min: -9e12, max: 9e12 }));
    const phase = fc.constantFrom(undefined, 'login', 'approve', 'stopped', 'done');
    fc.assert(
      fc.property(name, name, total, phase, (cpName, title, amount, ph) => {
        const c = { cmdId: '01JD8Z6Q3B9K2M4N5P7R8S9T0V', req: { v: 1, target: { counterpartyRef: 'cp-1' }, supply: 300_000, item: '꽃', day: '2026-11-26' }, cpName, title, total: amount, createdAt: 1_700_000_000_000, sentAt: 1_700_000_000_100, ack: 'accepted', runId: 'run-1', phase: ph } as unknown as Parameters<typeof phoneCmd.jobOf>[0];
        const t = phoneCmd.jobOf(c).title;
        assert.doesNotMatch(t, LEAK, t);
        assert.ok(t.trim().length > 0);
        if (text.shown(title) === null && text.shown(cpName) !== null) assert.ok(t.includes(cpName!.trim()), t);
        assert.doesNotMatch(text.joinShown([cpName, amount, title], ' '), LEAK);
      }),
    );
  });
});
