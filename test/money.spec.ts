import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { describe, it } from 'node:test';

registerHooks({
  resolve(spec, ctx, next) {
    return spec === '@sax/remote' ? next(new URL('../vendor/sax-remote/src/index.ts', import.meta.url).href, ctx) : next(spec, ctx);
  },
});

const { shortWon } = await import('../src/money.ts');

const NB = ' ';
describe('돈 탭 표기(11 §3.4·§3.5)', () => {
  it('억 넘으면 줄이고 그 아래는 원 단위 그대로', () => {
    assert.equal(shortWon(12_340_000), '12,340,000원');
    assert.equal(shortWon(123_456_789), `1억${NB}2,345만원`);
    assert.equal(shortWon(200_000_000), '2억원');
    assert.equal(shortWon(-150_000_000), `−1억${NB}5,000만원`);
  });
});
