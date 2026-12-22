import { DeviceTokenCache, VM_PURPOSES, deviceAuthHeaders, requestDeviceToken, softSigner, type DpopSigner, type HttpJson } from '@sax/remote';
import { HTTP_LIMIT_MS } from '../config';
import { deviceModel } from '../deviceModel';
import { DevicesError, parseDevices } from '../devices';
import { accountOrigin } from './account';

export const fetchJson: HttpJson = async (r) => {
  const limit = new AbortController();
  const timer = setTimeout(() => limit.abort(), HTTP_LIMIT_MS);
  try {
    const res = await fetch(r.url, { method: r.method, headers: r.headers, body: r.body, signal: limit.signal });
    const text = await res.text();
    let body: unknown;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = null;
    }
    return { status: res.status, body };
  } finally {
    clearTimeout(timer);
  }
};

async function withVm<T>(vm: Uint8Array, f: (k: DpopSigner) => Promise<T>): Promise<T> {
  const k = softSigner(vm, VM_PURPOSES);
  try {
    return await f(k);
  } finally {
    k.destroy();
  }
}

let cache: { pairId: string; c: DeviceTokenCache } | null = null;

export function clearDeviceToken(): void {
  cache?.c.clear();
  cache = null;
}

export type Htm = 'GET' | 'POST' | 'PUT' | 'DELETE';

const withModel: HttpJson = (req) => fetchJson({ ...req, body: JSON.stringify({ ...(JSON.parse(req.body!) as object), model: deviceModel() }) });
const tokenFor = (deviceId: string, vm: Uint8Array) => withVm(vm, (k) => requestDeviceToken(withModel, accountOrigin(), deviceId, k));

/** deviceId는 이 폰의 기기 번호다. 서버 기기 목록에 있는 그 번호와 Vm 서명으로 15분 토큰을 받는다(ADR-080 결정 4). */
export function deviceAuthFor(pairId: string, deviceId: string, vm: Uint8Array): (htm: Htm, htu: string) => Promise<Record<string, string>> {
  if (!cache || cache.pairId !== pairId) {
    cache = { pairId, c: new DeviceTokenCache(() => tokenFor(deviceId, vm)) };
  }
  const c = cache.c;
  return async (htm, htu) => {
    const token = await c.token();
    return withVm(vm, (k) => deviceAuthHeaders(token, k, htm, htu));
  };
}

export type PcCheck = { ok: true; newDesktop: boolean } | { ok: false; why: 'account_mismatch' | 'desktop_unknown' };

const NEW_DESKTOP_MS = 24 * 3_600_000;

/**
 * 저장 전에 PC를 서버 기기 목록으로 확인한다(ADR-080 결정 4). 첫 기기 토큰의 계정이 PC가 알린 계정과 같고,
 * GET /v1/devices에 그 PC가 같은 Sx, Vx로 쓰는 중이어야 한다. 오늘 붙은 PC이고 계정에 더 오래된 PC가 있으면 newDesktop.
 */
export async function checkPairedPc(o: { deviceId: string; vm: Uint8Array; accountId: string; desktopDeviceId: string; desktopStatic: string; desktopVd: string }, now = Date.now()): Promise<PcCheck> {
  const t = await tokenFor(o.deviceId, o.vm);
  if (t.accountId !== o.accountId) return { ok: false, why: 'account_mismatch' };
  const url = `${accountOrigin().replace(/\/+$/, '')}/v1/devices`;
  const r = await fetchJson({ method: 'GET', url, headers: await withVm(o.vm, (k) => deviceAuthHeaders(t.token, k, 'GET', url)) });
  const list = r.status === 200 ? parseDevices(r.body) : null;
  if (!list) throw new DevicesError(r.status, 'devices.bad_response');
  const pcs = list.filter((d) => d.role === 'desktop' && d.state === 'active');
  const pc = pcs.find((d) => d.deviceId === o.desktopDeviceId);
  const raw = ((r.body as { devices: Array<Record<string, unknown>> }).devices).find((d) => d.deviceId === o.desktopDeviceId);
  if (!pc || raw?.Sx !== o.desktopStatic || raw.Vx !== o.desktopVd) return { ok: false, why: 'desktop_unknown' };
  const isNew = (d: { registeredAt: number }) => now - d.registeredAt < NEW_DESKTOP_MS;
  return { ok: true, newDesktop: isNew(pc) && pcs.some((d) => d !== pc && !isNew(d)) };
}
