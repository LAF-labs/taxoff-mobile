import type { VatDefault } from '@sax/remote';
import { amendKey, certDocByCode, PhoneChat, PhoneGateway, type ChatMessage, type ReactionId, type PhoneAmend, type PhoneChatPorts, type PhoneCopy, type PhoneDraft, type PhoneGatewayOptions, type PhoneScreen, type PhoneShow, type PhoneTurnResult } from '@sax/chat-core';
import type { ChatCard, ChatItem } from '../chat.ts';
import { maskingSelfCheck, type SelfCheck } from './selfcheck.ts';

interface OfflinePorts {
  origin: string;
  fetch: PhoneGatewayOptions['fetch'];
  authHeaders: PhoneGatewayOptions['authHeaders'];
  store: PhoneChatPorts['store'];
  archive: PhoneChatPorts['archive'];
  shownStore?: PhoneChatPorts['store'];
  reactStore?: PhoneChatPorts['store'];
  copy(): PhoneCopy | null;
  now(): number;
  newId(): string;
  randomHex(): string;
  pcOnline?(): boolean;
  vatDefault?(): VatDefault;
}

export interface OfflineReply {
  items: ChatItem[];
  chips: Array<{ label: string; text: string }>;
  drafts: PhoneDraft[];
  screens: PhoneScreen[];
  unavailable?: { code: string; text: string; retry: boolean };
  reaction?: ReactionId;
}

const won = (n: number) => `${n.toLocaleString('en-US')}원`;
const VAT: Record<string, string> = { separate: '부가세 별도', included: '부가세 포함' };

export function cardOf(s: Exclude<PhoneShow, { type: 'screen' }>, vat: VatDefault = 'separate'): ChatCard {
  if (s.type === 'card') {
    const d = s.draft;
    return {
      title: `${s.counterparty} 세금계산서`,
      rows: [
        { label: '금액', value: won(d.amount), strong: true },
        { label: '부가세', value: VAT[d.vat ?? vat]! },
        ...(d.item ? [{ label: '품목', value: d.item }] : []),
      ],
      draft: { id: d.id, counterpartyId: d.counterpartyId, amount: d.amount, vat: d.vat ?? vat, item: d.item },
    };
  }
  if (s.type === 'amend') return { title: s.card.view.title, rows: [], amend: { id: s.id, card: s.card } };
  if (s.type === 'cert') return { title: certDocByCode(s.cert.code)?.label ?? '증명서', rows: [], cert: s.cert };
  return {
    title: s.title,
    rows: s.rows.map((r) => ({ label: `${r.date.slice(5).replace('-', '/')} ${r.counterparty}`, value: r.total === null ? '금액 없음' : won(r.total) })),
    note: s.copy === 'stale' ? 'PC가 마지막으로 넘긴 기록이에요' : s.copy === 'none' ? '이 폰에는 아직 기록이 없어요' : undefined,
  };
}

export function itemOf(m: ChatMessage, all: ReadonlyMap<string, ChatMessage> = new Map()): ChatItem {
  const to = m.replyTo ? all.get(m.replyTo) : undefined;
  const replyTo = to ? { replyTo: { text: to.text, mine: to.from === 'user' } } : {};
  return m.from === 'user' ? { kind: 'msg', id: m.id, from: 'me', at: m.at, text: m.text, ...(m.reaction ? { reaction: m.reaction } : {}), ...replyTo } : { kind: 'msg', id: m.id, from: 'pc', via: 'phone', at: m.at, text: m.text };
}

type Shown = Exclude<ChatItem, { kind: 'merged' }>;
const isShown = (x: ChatItem): x is Shown => x.kind !== 'merged';
const SHOWN_MAX = 100;

const openAmend = (x: ChatItem): PhoneAmend | null => (x.kind === 'msg' && x.card?.amend && !x.card.sent ? x.card.amend : null);
export const openAmends = (items: readonly ChatItem[]): PhoneAmend[] => items.flatMap((x) => openAmend(x) ?? []);

/** 아직 맡기지 않은 고치기 카드는 같은 계산서에 하나만 둔다. 나중에 온 것이 앞 카드를 대신한다. */
export function oneAmend<T extends ChatItem>(items: readonly T[]): T[] {
  const last = new Map(items.flatMap((x) => { const a = openAmend(x); return a ? [[amendKey(a.card), x] as const] : []; }));
  return items.filter((x) => { const a = openAmend(x); return !a || last.get(amendKey(a.card)) === x; });
}

const withVatDefault = (ports: OfflinePorts): PhoneCopy | null => {
  const copy = ports.copy();
  return copy && { ...copy, vatDefault: ports.vatDefault?.() ?? 'separate' };
};

export class OfflineChat {
  readonly core: PhoneChat;
  private readonly gateway: PhoneGateway;
  private readonly ports: OfflinePorts;
  private check: Promise<SelfCheck> | null = null;
  reactionSink: ((r: ReactionId) => void) | null = null;
  private shown: Promise<Shown[]> | null = null;
  private reacts: Promise<Record<string, string>> | null = null;
  private readonly kept = new Set<() => void>();
  private shownQueue: Promise<void> = Promise.resolve();

  constructor(ports: OfflinePorts) {
    this.ports = ports;
    this.gateway = new PhoneGateway({ origin: ports.origin, fetch: ports.fetch, authHeaders: ports.authHeaders });
    this.core = new PhoneChat({ model: this.gateway, store: ports.store, archive: ports.archive, copy: () => withVatDefault(ports), openAmends: async () => openAmends(await this.loadShown()), now: ports.now, newId: ports.newId, randomHex: ports.randomHex, pcOnline: () => ports.pcOnline?.() ?? false, onReaction: (r) => this.reactionSink?.(r) });
  }

  ready(): Promise<SelfCheck> {
    this.check ??= maskingSelfCheck(this.ports.randomHex);
    return this.check;
  }

  async send(text: string, replyTo: string | null = null): Promise<OfflineReply> {
    const c = await this.ready();
    if (!c.ok) return { items: [], chips: [], drafts: [], screens: [], unavailable: { code: 'chat.unavailable', text: this.ports.pcOnline?.() ? '지금은 폰에서 답할 수 없어요. 앱을 껐다 켠 뒤 다시 말씀해 주세요.' : '지금은 폰에서 답할 수 없어요. PC를 켜면 이어서 할게요.', retry: false } };
    const r = this.toReply(await this.core.send(text, replyTo));
    if (r.items.length) await this.remember(r.items.filter(isShown));
    return r;
  }

  async items(olderPages = 0): Promise<ChatItem[]> {
    const shown = await this.loadShown();
    const total = await this.core.archivedPages();
    const from = Math.max(0, total - olderPages);
    const older = await Promise.all(Array.from({ length: total - from }, (_, i) => this.core.archivedPage(from + i)));
    const all = [...older.flat(), ...(await this.core.messages())];
    const byId = new Map(all.map((m) => [m.id, m]));
    const mine = await this.loadReacts();
    const msgs = all.filter((m) => !m.hidden).map((m) => itemOf(m, byId)).filter(isShown).map((x) => (x.kind === 'msg' && mine[x.id] ? { ...x, myReaction: mine[x.id] } : x));
    const first = from === 0 ? 0 : (msgs[0]?.at ?? 0);
    return [...msgs, ...shown.filter((x) => x.at >= first)].sort((a, b) => a.at - b.at);
  }

  async react(id: string, emoji: string | null): Promise<void> {
    const all = { ...(await this.loadReacts()) };
    if (emoji) all[id] = emoji;
    else delete all[id];
    this.reacts = Promise.resolve(all);
    await this.ports.reactStore?.save(JSON.stringify(all));
  }

  private loadReacts(): Promise<Record<string, string>> {
    this.reacts ??= (async () => {
      try {
        const raw = await this.ports.reactStore?.load();
        const v = raw ? (JSON.parse(raw) as unknown) : null;
        return v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).filter(([, e]) => typeof e === 'string')) : {};
      } catch {
        return {};
      }
    })();
    return this.reacts;
  }

  private loadShown(): Promise<Shown[]> {
    this.shown ??= (async () => {
      try {
        const raw = await this.ports.shownStore?.load();
        const v = raw ? (JSON.parse(raw) as unknown) : null;
        return Array.isArray(v) ? (v as Shown[]).filter((x) => x && typeof x === 'object' && (x.kind === 'msg' || x.kind === 'note') && typeof x.id === 'string' && typeof x.at === 'number') : [];
      } catch {
        return [];
      }
    })();
    return this.shown;
  }

  /** 보인 항목을 남기거나 바꾼다(실패 줄, 수정 카드의 고친 값, 기록 화면에서 연 수정 카드). 다른 화면도 다시 읽게 알린다. */
  async keep(items: ChatItem[]): Promise<void> {
    await this.remember(items.filter(isShown));
    for (const f of this.kept) f();
  }

  forget(ids: string[]): Promise<void> {
    return this.serialShown(async () => this.write((await this.loadShown()).filter((x) => !ids.includes(x.id))));
  }

  private remember(items: Shown[]): Promise<void> {
    return this.serialShown(async () => this.write(oneAmend([...(await this.loadShown()).filter((x) => !items.some((n) => n.id === x.id)), ...items]).slice(-SHOWN_MAX)));
  }

  private serialShown(f: () => Promise<void>): Promise<void> {
    const run = this.shownQueue.then(f);
    this.shownQueue = run.catch(() => undefined);
    return run;
  }

  private async write(all: Shown[]): Promise<void> {
    this.shown = Promise.resolve(all);
    try {
      await this.ports.shownStore?.save(JSON.stringify(all));
    } catch {
      // 못 남겨도 지금 대화는 그대로
    }
  }

  subscribe(f: () => void): () => void {
    const off = this.core.subscribe(f);
    this.kept.add(f);
    return () => {
      off();
      this.kept.delete(f);
    };
  }

  archivedPages(): Promise<number> {
    return this.core.archivedPages();
  }

  drafts(): Promise<PhoneDraft[]> {
    return this.core.drafts();
  }

  entrust(draftId: string): Promise<PhoneDraft | null> {
    return this.core.entrust(draftId);
  }

  discard(draftId: string): Promise<boolean> {
    return this.core.discard(draftId);
  }

  usage() {
    return this.gateway.usage();
  }

  private toReply(r: PhoneTurnResult): OfflineReply {
    if (r.kind === 'unavailable') return { items: [], chips: [], drafts: [], screens: [], unavailable: { code: r.code, text: r.text, retry: r.retry } };
    if (r.kind === 'reaction') return { items: [], chips: [], drafts: [], screens: [], reaction: r.reaction };
    const at = this.ports.now();
    const items: ChatItem[] = [];
    r.show.forEach((s, i) => {
      if (s.type !== 'screen') items.push({ kind: 'msg', id: `${r.id}-${i}`, from: 'pc', via: 'phone', at, card: cardOf(s, this.ports.vatDefault?.()) });
    });
    return { items, chips: r.ask?.chips ?? [], drafts: r.show.flatMap((s) => (s.type === 'card' ? [s.draft] : [])), screens: r.show.flatMap((s) => (s.type === 'screen' ? [s.screen] : [])) };
  }
}

/** 화면이 대화에 쓰는 것. 진짜 대화와 둘러보기 대화가 같은 모양이다. */
export type ChatPort = Pick<OfflineChat, 'reactionSink' | 'items' | 'archivedPages' | 'drafts' | 'subscribe' | 'send' | 'keep' | 'forget' | 'react' | 'entrust' | 'usage'>;
