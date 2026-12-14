import type { PairState } from '../storage/state';

export interface ChatWrap {
  pairId?: unknown;
  owner?: unknown;
  data?: unknown;
}

/** ADR-080 뒤 연결은 계정 ID, 그 앞 연결은 이메일로 주인을 가린다. */
export function chatOwnerOf(pair: Pick<PairState, 'accountId' | 'accountEmail' | 'desktopDeviceId'>): string {
  return `${pair.accountId ?? (pair.accountEmail ?? '').trim().toLowerCase()}|${pair.desktopDeviceId}`;
}

export function chatDataFor(w: ChatWrap, pair: Pick<PairState, 'pairId' | 'accountId' | 'accountEmail' | 'desktopDeviceId'>): string | null {
  if (typeof w.data !== 'string') return null;
  if (typeof w.owner === 'string') return w.owner === chatOwnerOf(pair) ? w.data : null;
  return w.pairId === pair.pairId ? w.data : null;
}

export function chatWrapOf(pair: Pick<PairState, 'pairId' | 'accountId' | 'accountEmail' | 'desktopDeviceId'>, data: string): ChatWrap {
  return { pairId: pair.pairId, owner: chatOwnerOf(pair), data };
}
