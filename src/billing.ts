import type { HttpJson } from '@sax/remote';

type Auth = (htm: 'GET' | 'POST', htu: string) => Promise<Record<string, string>>;

/** 무료로 쓰는 동안과 끝난 뒤에만 있다. ask는 지금 [계속 쓰기]를 보일지다(taxoff ADR-109). */
export interface FreeState {
  until: number | null;
  ask: boolean;
  canceled: boolean;
}

/** 묻는 흐름을 켜지 않은 서버이거나 이미 구독 중이면 null이다. */
export async function freeState(http: HttpJson, origin: string, auth: Auth): Promise<FreeState | null> {
  const url = `${origin.replace(/\/+$/, '')}/v1/billing/subscription`;
  const r = await http({ method: 'GET', url, headers: await auth('GET', url) });
  const b = r.body as { subscription?: { status?: string } | null; entitlement?: { state?: string; until?: number | null; ask?: boolean } } | null;
  if (r.status !== 200 || !b?.entitlement) throw new Error(`billing: ${r.status}`);
  const { state, until, ask } = b.entitlement;
  const sub = b.subscription?.status;
  if (typeof ask !== 'boolean' || state === 'paid' || sub === 'active' || sub === 'past_due') return null;
  return { until: until ?? null, ask, canceled: sub === 'canceled' };
}

/** 카드를 등록하는 주소. 계정 서버의 카드 창이 아니면 열지 않는다. */
export async function cardUrl(http: HttpJson, origin: string, auth: Auth): Promise<string> {
  const base = `${origin.replace(/\/+$/, '')}/v1/billing`;
  const url = `${base}/checkout`;
  const r = await http({ method: 'POST', url, headers: await auth('POST', url) });
  const to = (r.body as { checkoutUrl?: unknown } | null)?.checkoutUrl;
  if (r.status !== 200 || typeof to !== 'string' || !to.startsWith(`${base}/card?ref=`)) throw new Error(`billing: ${r.status}`);
  return to;
}

/** 무료가 끝나는 날마다 한 번, 끝난 뒤 한 번 묻는다. 스스로 해지한 사람에게는 묻지 않는다. */
export const askNow = (f: FreeState | null, asked: string | undefined): boolean => !!f && f.ask && !f.canceled && asked !== String(f.until);
