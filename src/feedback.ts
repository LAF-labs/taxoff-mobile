import SaxNative from '../modules/sax-native/src/SaxNativeModule';
import type { HttpJson } from '@sax/remote';

export const NOTE_MAX = 2000;

let lastScreen: string | null = null;

/** 설정으로 가기 직전 보던 화면을 찍어 둔다(메모리에만). 의견을 보내면 지운다. */
export async function captureScreen(): Promise<void> {
  lastScreen = (await SaxNative?.snapshot?.().catch(() => null)) ?? null;
}

export const screenShot = () => lastScreen;

export type FeedbackResult = 'sent' | 'limited' | 'retry' | 'failed';

type Auth = (htm: 'POST', htu: string) => Promise<Record<string, string>>;

export async function sendFeedback(http: HttpJson, origin: string, auth: Auth, m: { appVersion: string; note: string; withShot: boolean }): Promise<FeedbackResult> {
  const url = `${origin.replace(/\/+$/, '')}/v1/feedback`;
  const shot = m.withShot ? lastScreen : null;
  const body = JSON.stringify({ appVersion: m.appVersion, note: m.note, ...(shot ? { shot } : {}) });
  let status: number;
  let code: unknown;
  try {
    const r = await http({ method: 'POST', url, headers: { ...(await auth('POST', url)), 'content-type': 'application/json' }, body });
    status = r.status;
    code = (r.body as { error?: unknown } | null)?.error;
  } catch {
    return 'retry';
  }
  if (status === 202) {
    lastScreen = null;
    return 'sent';
  }
  if (status === 429) return 'limited';
  return status >= 500 || code === 'account.mail_unavailable' ? 'retry' : 'failed';
}
