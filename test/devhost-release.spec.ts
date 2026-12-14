import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { MobilePairing, allowDevLanHosts, b64, checkHtu, devLanHostsAllowed, encodeQr, randomBytes, relayOrigin, relayUrl } from '../vendor/sax-remote/src/index.ts';
import { RELAY_ALLOWLIST, resolveDevConfig } from '../src/devhost.ts';
import { TEST_ACCOUNT_ID, mockPhone, pairOnce, pairWorld } from './remote-support.ts';

const qrFor = (relayHost: string) =>
  encodeQr({ intent: 'pair', relayHost, roomId: randomBytes(16), desktopStatic: randomBytes(32), psk: randomBytes(32), exp: Math.floor(Date.now() / 1000) + 120 });

describe('릴리스 설정에서 *.local 릴레이 거절(#124)', () => {
  afterEach(() => allowDevLanHosts(false));

  it('릴리스 설정(__DEV__=false)에서 QR 릴레이 ws://x.local은 거절', () => {
    for (const isDevice of [true, false]) {
      const cfg = resolveDevConfig({ isDev: false, isDevice, envHost: 'evil.local:8787' });
      assert.deepEqual(cfg, { devLocal: false, devStack: false, devRelayHost: 'localhost:8787', allowLan: false, relayAllowlist: RELAY_ALLOWLIST });
      allowDevLanHosts(cfg.allowLan);
      for (const host of ['x.local:8787', 'evil.local:8787', 'localhost:8787']) {
        const m = new MobilePairing({ keys: mockPhone().keys, relayAllowlist: cfg.relayAllowlist });
        assert.equal(m.scan(qrFor(host)), false, host);
        assert.equal(m.failure, 'relay_not_allowed', host);
      }
      assert.equal(devLanHostsAllowed(), false);
      assert.throws(() => relayUrl('x.local:8787', '/v1/rooms/x', true), /insecure only/);
      assert.throws(() => relayOrigin('x.local:8787', true), /insecure only/);
      assert.throws(() => checkHtu('http://x.local:8787/v1/device-tokens'), /bad htu/);
    }
  });

  it('시뮬레이터 개발 빌드: localhost만, mDNS 평문은 꺼짐', () => {
    const cfg = resolveDevConfig({ isDev: true, isDevice: false, envHost: 'mac.local:8787' });
    assert.equal(cfg.devLocal, true);
    assert.equal(cfg.allowLan, false);
    assert.deepEqual(cfg.relayAllowlist, [...RELAY_ALLOWLIST, 'localhost:8787']);
  });

  it('실기기 개발 빌드: 소문자 <이름>.local:포트만 개발 호스트, 그때만 mDNS 평문을 켠다', () => {
    const cfg = resolveDevConfig({ isDev: true, isDevice: true, envHost: 'mac-mini.local:8787' });
    assert.deepEqual(cfg, {
      devLocal: false, devStack: true, devRelayHost: 'mac-mini.local:8787', allowLan: true, relayAllowlist: [...RELAY_ALLOWLIST, 'mac-mini.local:8787'],
    });
    allowDevLanHosts(cfg.allowLan);
    assert.equal(relayOrigin('mac-mini.local:8787', true), 'http://mac-mini.local:8787');
    assert.equal(checkHtu('http://mac-mini.local:8787/v1/x'), 'http://mac-mini.local:8787/v1/x');
    const m = new MobilePairing({ keys: mockPhone().keys, relayAllowlist: cfg.relayAllowlist });
    assert.equal(m.scan(qrFor('evil.local:8787')), false);
    assert.equal(m.failure, 'relay_not_allowed');
    for (const envHost of [undefined, '192.168.0.4:8787', 'evil.example:8787', 'Mac.local:8787', 'a.b.local:8787', 'mac.local']) {
      const c = resolveDevConfig({ isDev: true, isDevice: true, envHost });
      assert.equal(c.devStack, false, String(envHost));
      assert.equal(c.allowLan, false, String(envHost));
      assert.deepEqual(c.relayAllowlist, RELAY_ALLOWLIST, String(envHost));
    }
  });
});

describe('PAIR_OK(ADR-080 결정 4)', () => {
  it('PC가 알린 기기 번호, Vd, 계정을 kvSig 확인 뒤 돌려준다', async () => {
    const w = await pairWorld({ desktopName: '사무실 PC' });
    const { phone } = await pairOnce(w);
    assert.equal(phone.desktopDeviceId, w.desk.deviceId);
    assert.equal(b64(phone.desktopVd), b64(w.desk.keys.vd.publicKey));
    assert.deepEqual(phone.identity, { accountId: TEST_ACCOUNT_ID, desktopName: '사무실 PC' });
  });
});
