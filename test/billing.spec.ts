import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { askNow, cardUrl, freeState } from '../src/billing.ts';

const ORIGIN = 'https://tax.laf-co.com';
const auth = async () => ({});
const answer = (body: unknown, status = 200) => async () => ({ status, body });
const view = (entitlement: object, status?: string) => freeState(answer({ entitlement, subscription: status ? { status } : null }), ORIGIN, auth);

describe('무료가 끝나기 전에 묻기(taxoff ADR-109)', () => {
  it('끝나는 날마다 한 번, 끝난 뒤 한 번만 묻는다', async () => {
    const near = await view({ state: 'trial', until: 5, ask: true });
    assert.equal(askNow(near, undefined), true);
    assert.equal(askNow(near, '5'), false);
    const ended = await view({ state: 'none', until: null, ask: true });
    assert.equal(askNow(ended, '5'), true);
    assert.equal(askNow(ended, 'null'), false);
    assert.equal(askNow(await view({ state: 'trial', until: 5, ask: false }), undefined), false);
    assert.equal(askNow(await view({ state: 'trial', until: 5, ask: true }, 'canceled'), undefined), false);
  });

  it('묻기를 켜지 않은 서버와 구독 중인 계정에는 아무것도 보이지 않는다', async () => {
    assert.equal(await view({ state: 'trial', until: 5 }), null);
    assert.equal(await view({ state: 'trial', until: 5, ask: false }, 'active'), null);
    assert.equal(await view({ state: 'paid', until: 5, ask: false }), null);
  });

  it('계정 서버의 카드 창 주소만 연다', async () => {
    const url = `${ORIGIN}/v1/billing/card?ref=cus_x`;
    assert.equal(await cardUrl(answer({ checkoutUrl: url }), ORIGIN, auth), url);
    await assert.rejects(cardUrl(answer({ checkoutUrl: 'https://example.com/v1/billing/card?ref=cus_x' }), ORIGIN, auth));
  });
});
