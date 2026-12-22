import { certDocOf, certInputsFor, parseKrw, type PhoneDraft } from '@sax/chat-core';
import { ulid, type PhoneCopyBody, type VatDefault } from '@sax/remote';
import type { ChatItem } from '../chat';
import { kstDay } from '../kst';
import { cardOf, type ChatPort, type OfflineReply } from '../offline/chat';
import { won } from '../ui/kit';

const ANSWER_MS = 700;
const none: OfflineReply = { items: [], chips: [], drafts: [], screens: [] };
const bare = (name: string) => name.replace(/\(주\)|\s/g, '');

/** 말 속의 금액. "올려 줘", "줄여 줘"처럼 얼마만큼 바꾸라는 말은 금액으로 읽지 않는다(0이면 얼마인지 묻는다). */
export function wonIn(text: string): number {
  if (/올려|늘려|줄여|깎|빼|낮춰|내려/.test(text)) return 0;
  const found = [...text.matchAll(/(?<![가-힣\d-])[\d.,일이삼사오육칠팔구십백천만억 ]*[\d백천만억](?: ?원|(?![가-힣\d-])|(?=[으에을를만짜]))/g)];
  return Math.max(0, ...found.map((m) => parseKrw(m[0]) ?? 0).filter((n) => n >= 100));
}

/** 둘러보기의 대화. 아무 데도 보내지 않고, 정해 둔 일만 알아듣는다. */
export class TourChat implements ChatPort {
  reactionSink: ChatPort['reactionSink'] = null;
  private log: ChatItem[] = [];
  private made: PhoneDraft[] = [];
  private readonly heard = new Set<() => void>();
  private readonly copy: () => PhoneCopyBody;
  private readonly vat: () => VatDefault;

  constructor(copy: () => PhoneCopyBody, vat: () => VatDefault) {
    this.copy = copy;
    this.vat = vat;
  }

  private tell(): void {
    for (const f of this.heard) f();
  }

  items = async () => [...this.log];
  archivedPages = async () => 0;
  drafts = async () => [...this.made];
  usage = async () => ({ percent: 0, resetAt: Date.now() + 7 * 86_400_000 });

  subscribe(f: () => void): () => void {
    this.heard.add(f);
    return () => this.heard.delete(f);
  }

  async keep(items: ChatItem[]): Promise<void> {
    this.log = [...this.log.filter((x) => !items.some((n) => n.id === x.id)), ...items].sort((a, b) => ('at' in a ? a.at : a.from) - ('at' in b ? b.at : b.from));
    this.tell();
  }

  async forget(ids: string[]): Promise<void> {
    this.log = this.log.filter((x) => !ids.includes(x.id));
    this.tell();
  }

  async react(id: string, emoji: string | null): Promise<void> {
    this.log = this.log.map((x) => (x.kind === 'msg' && x.id === id ? { ...x, myReaction: emoji ?? undefined } : x));
    this.tell();
  }

  async entrust(draftId: string): Promise<PhoneDraft | null> {
    this.made = this.made.map((d) => (d.id === draftId ? { ...d, state: 'entrusted' } : d));
    this.tell();
    return this.made.find((d) => d.id === draftId) ?? null;
  }

  async send(text: string, replyTo: string | null = null): Promise<OfflineReply> {
    const to = this.log.find((x) => x.id === replyTo);
    const said: ChatItem = { kind: 'msg', id: ulid(), from: 'me', at: Date.now(), text, ...(to?.kind === 'msg' && to.text ? { replyTo: { text: to.text, mine: to.from === 'me' } } : {}) };
    await new Promise((r) => setTimeout(r, ANSWER_MS));
    const a = this.answer(text);
    const at = Date.now();
    await this.keep([said, { kind: 'msg', id: ulid(), from: 'pc', via: 'phone', at, text: a.text }, ...(a.card ? [{ kind: 'msg' as const, id: ulid(), from: 'pc' as const, via: 'phone' as const, at: at + 1, card: a.card }] : [])]);
    return { ...none, chips: a.chips ?? [] };
  }

  private answer(text: string): { text: string; card?: ReturnType<typeof cardOf>; chips?: OfflineReply['chips'] } {
    const copy = this.copy();
    const cert = certDocOf(text);
    if (cert) return { text: '카드를 만들었어요. 맞으면 발급하기를 눌러 주세요.', card: cardOf({ type: 'cert', cert: { id: ulid(), code: cert.code, inputs: certInputsFor(cert, text, kstDay()) } }) };
    if (/받을\s*돈|못\s*받은|미수/.test(text) && copy.money) {
      const r = copy.money.receivable;
      return { text: `받을 돈은 ${r.unpaidCount}건, ${won(r.unpaidTotal)}이에요. ${r.overdueCount}건 ${won(r.overdueTotal)}은 기한이 지났어요.` };
    }
    if (/매출|얼마\s*(벌|팔)/.test(text) && copy.report) {
      const m = copy.report.months.at(-1)!;
      const total = Object.values(m.sales).reduce((n, x) => n + (x?.a ?? 0), 0);
      return { text: `이번 달 매출은 ${won(total)}이에요.` };
    }
    if (/발급한|보낸\s*(것|세금계산서)|내역/.test(text)) {
      return { text: '최근에 발급한 세금계산서예요.', card: cardOf({ type: 'table', table: 'history', title: '발급한 세금계산서', rows: (copy.issued ?? []).slice(0, 5).map((r) => ({ date: r.day, counterparty: r.name, total: r.total, approvalNo: r.approvalNo ?? null })), copy: 'fresh' }) };
    }
    const cp = copy.counterparties.find((c) => text.replace(/\s/g, '').includes(bare(c.name)));
    if (cp) {
      const amount = wonIn(text.replace(cp.name, '').replace(bare(cp.name), ''));
      if (!amount) return { text: '얼마로 발급할까요?', chips: [500_000, 1_000_000].map((n) => ({ label: won(n), text: `${bare(cp.name)}에 ${won(n)} 발급해 줘` })) };
      const draft: PhoneDraft = { id: ulid(), ref: 'D1', counterpartyId: cp.ref, amount, vat: /포함/.test(text) ? 'included' : /별도/.test(text) ? 'separate' : this.vat(), item: cp.last?.item ?? cp.item ?? null, state: 'open', at: Date.now() };
      this.made = [...this.made, draft];
      return { text: '카드를 만들었어요. 맞으면 발급하기를 눌러 주세요.', card: cardOf({ type: 'card', draft, counterparty: cp.name }) };
    }
    const names = copy.counterparties.slice(0, 3).map((c) => ({ label: c.name, text: `${bare(c.name)}에 세금계산서 발급해 줘` }));
    if (/세금\s*계산서|발급|끊어/.test(text)) return { text: '어디에 발급할까요?', chips: names };
    return { text: '둘러보기에서는 정해 둔 답만 해요. 이렇게 말해 보세요.', chips: [names[0]!.text, '사업자등록증명 발급해 줘', '이번 달 매출이 얼마야?', '받을 돈 알려 줘'].map((x) => ({ label: x, text: x })) };
  }
}
