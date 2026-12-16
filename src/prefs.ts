import type { CmdAckBody, PhoneCopyBody, VatDefault } from '@sax/remote';

export interface VatPref {
  cmdId: string;
  vat: VatDefault;
  createdAt: number;
  sentAt?: number;
  queuedAt?: number;
  savedAt?: number;
  failed?: string;
}

type Copy = Pick<PhoneCopyBody, 'vatDefault'> | null | undefined;

const copyVat = (copy: Copy): VatDefault => copy?.vatDefault ?? 'separate';

export const prefOpen = (p: VatPref | null | undefined): p is VatPref => !!p && !p.savedAt && !p.failed;

export function vatDefaultOf(pref: VatPref | null | undefined, copy: Copy): VatDefault {
  return pref && !pref.failed ? pref.vat : copyVat(copy);
}

export function changeVatPref(pref: VatPref | null | undefined, copy: Copy, vat: VatDefault, cmdId: string, now = Date.now()): VatPref | undefined {
  if (vatDefaultOf(pref, copy) === vat && !pref?.failed) return pref ?? undefined;
  if (!prefOpen(pref) && copyVat(copy) === vat) return undefined;
  return { cmdId, vat, createdAt: now };
}

export function applyPrefAck(p: VatPref | null | undefined, a: CmdAckBody, now = Date.now()): VatPref | null | undefined {
  if (!prefOpen(p) || a.cmdId !== p.cmdId) return p;
  if (a.state === 'saved') return { ...p, savedAt: now };
  if (a.state === 'rejected') return { ...p, failed: a.reason ?? 'input_invalid' };
  return p;
}

export function trimVatPref(p: VatPref | null | undefined, copy: Copy): VatPref | undefined {
  return p && !p.failed && copyVat(copy) === p.vat ? undefined : (p ?? undefined);
}

export function prefToQueue(p: VatPref | null | undefined, ttlMs: number, now = Date.now()): VatPref | null {
  return prefOpen(p) && !p.sentAt && (!p.queuedAt || now - p.queuedAt >= ttlMs) ? p : null;
}

const FROM_NOW_ON = /앞으로|이제부터|다음부터|기본|항상|늘|매번/;
const VAT_REQUEST = /(?:부가세|VAT)\s*(포함|별도)(?:으로|로)?\s*(?:만\s*)?(?:$|[.!~]|해|하|쳐|처리|계산|잡|봐|볼|써|적용|바꿔|바꾸|맞춰|기본)/i;
const NOT_A_REQUEST = /[?？]|말고|아니|지\s?(?:마|말|않|못)|안\s?(?:해|돼)/;

export function vatDefaultSaid(text: string): VatDefault | null {
  const m = VAT_REQUEST.exec(text);
  if (!m || !FROM_NOW_ON.test(text) || /\d/.test(text) || NOT_A_REQUEST.test(text)) return null;
  return m[1] === '포함' ? 'included' : 'separate';
}

export const VAT_DEFAULT_SET_TEXT = (vat: VatDefault) => `네, 앞으로 말씀하신 금액은 부가세 ${vat === 'included' ? '포함' : '별도'}으로 볼게요.`;
