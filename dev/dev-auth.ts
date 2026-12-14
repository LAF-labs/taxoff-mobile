import { CTX, athOf, b64, b64url, ed25519Verify, parseJcs, randomBytes } from '../vendor/sax-remote/src/index.ts';

const TOKEN_MS = 15 * 60_000;
const IAT_SKEW_S = 60;
export const DEV_ACCOUNT_ID = '0b3f6a52-7c1d-4e8a-9f20-5d6c7b8a9e01';

interface Issued {
  deviceId: string;
  role: 'desktop' | 'mobile';
  vx: Uint8Array;
  exp: number;
}

interface DevDevice {
  deviceId: string;
  role: 'desktop' | 'mobile';
  platform: string;
  name: string;
  sx: Uint8Array;
  vx: Uint8Array;
  registeredAt: number;
}

/** 개발용 계정 서비스: 서버가 정한 기기 목록과 기기 토큰(ADR-080 결정 4). */
export class DevAuth {
  #tokens = new Map<string, Issued>();
  #jti = new Set<string>();
  #devices = new Map<string, DevDevice>();
  readonly #origin: string;
  constructor(origin: string) {
    this.#origin = origin;
  }

  enroll(d: DevDevice): void {
    this.#devices.set(d.deviceId, d);
  }

  issue(body: string, dpop: string | undefined, now = Date.now()): { status: number; body: unknown } {
    let deviceId: unknown;
    try {
      deviceId = (JSON.parse(body) as { deviceId?: unknown }).deviceId;
    } catch {
      return { status: 400, body: { error: 'request.param_rejected' } };
    }
    const d = typeof deviceId === 'string' ? this.#devices.get(deviceId) : undefined;
    if (!d) return { status: 401, body: { error: 'account.device_unknown' } };
    if (!this.#dpop(dpop, 'POST', `${this.#origin}/v1/device-tokens`, d.deviceId, d.vx, now)) return { status: 401, body: { error: 'account.dpop_invalid' } };
    const token = `sxd1.${b64url(randomBytes(24))}`;
    const exp = now + TOKEN_MS;
    this.#tokens.set(token, { deviceId: d.deviceId, role: d.role, vx: d.vx, exp });
    return { status: 200, body: { token, expiresAt: exp, scopes: ['relay'], accountId: DEV_ACCOUNT_ID } };
  }

  list(authorization: string | undefined, dpop: string | undefined, htu: string): { status: number; body: unknown } {
    if (!this.check(authorization, dpop, 'GET', htu)) return { status: 401, body: { error: 'account.unauthorized' } };
    const devices = [...this.#devices.values()].map((d) => ({
      deviceId: d.deviceId, role: d.role, platform: d.platform, name: d.name, state: 'active', registeredAt: d.registeredAt, Sx: b64(d.sx), Vx: b64(d.vx), deleteAfter: null, lastSeenAt: null,
    }));
    return { status: 200, body: { devices } };
  }

  check(authorization: string | undefined, dpop: string | undefined, htm: string, htu: string, now = Date.now()): Issued | null {
    const m = /^DPoP (sxd1\.[A-Za-z0-9_-]+)$/.exec(authorization ?? '');
    const t = m ? this.#tokens.get(m[1]!) : undefined;
    if (!t || t.exp <= now) return null;
    return this.#dpop(dpop, htm, htu, m![1]!, t.vx, now) ? t : null;
  }

  #dpop(h: string | undefined, htm: string, htu: string, boundTo: string, vx: Uint8Array, now: number): boolean {
    const parts = (h ?? '').split('.');
    if (parts.length !== 2) return false;
    const bytes = new Uint8Array(Buffer.from(parts[0]!, 'base64url'));
    const sig = new Uint8Array(Buffer.from(parts[1]!, 'base64url'));
    const p = parseJcs(bytes) as { htm?: unknown; htu?: unknown; iat?: unknown; jti?: unknown; ath?: unknown } | null;
    if (!p || typeof p !== 'object' || Object.keys(p).sort().join() !== 'ath,htm,htu,iat,jti') return false;
    if (p.htm !== htm || p.htu !== htu || p.ath !== athOf(boundTo)) return false;
    if (typeof p.iat !== 'number' || Math.abs(p.iat - now / 1000) > IAT_SKEW_S) return false;
    if (typeof p.jti !== 'string' || !/^[A-Za-z0-9_-]{16,64}$/.test(p.jti) || this.#jti.has(p.jti)) return false;
    if (!ed25519Verify(vx, CTX.dpop, bytes, sig)) return false;
    this.#jti.add(p.jti);
    return true;
  }
}
