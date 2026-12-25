import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChatItem } from '../chat';
import { useSession } from '../session';
import { oneAmend, type OfflineReply } from './chat';
import type { PhoneScreen } from '@sax/chat-core';
import { setPcOnline, setVatDefault } from './device';
import { ulid } from '@sax/remote';
import { changeVatPref, vatDefaultOf, vatDefaultSaid, VAT_DEFAULT_SET_TEXT } from '../prefs';

export interface ReplyTo {
  id: string;
  text: string;
  mine: boolean;
}

export interface OfflineChatView {
  available: boolean;
  items: ChatItem[];
  busy: boolean;
  chips: OfflineReply['chips'];
  openDrafts?: ReadonlySet<string>;
  screens?: PhoneScreen[];
  send(text: string, reply?: ReplyTo | null): Promise<void>;
  react?(id: string, emoji: string | null): Promise<void>;
  retry(noteId: string): Promise<void>;
  /** 보인 항목을 바꾸거나 더해 남긴다(수정 카드에서 고친 값, 맡긴 표시, 기록 화면에서 연 수정 카드). */
  update?(item: ChatItem): Promise<void>;
  loadOlder?(): void;
  /** AI 회사에 보내도 되는지 아직 묻지 않아 보내지 않고 둔 말. */
  consent?: { text: string; yes(): Promise<void>; no(): void } | null;
}

const SEND_FAILED_TEXT = '연결이 잠깐 끊겨서 보내지 못했어요. 다시 보내 주세요.';

export function useOfflineChat(): OfflineChatView {
  const s = useSession();
  const pcRef = useRef(s.pc);
  pcRef.current = s.pc;
  useEffect(() => setPcOnline(() => pcRef.current === 'online'), []);
  const dataRef = useRef(s.data);
  dataRef.current = s.data;
  useEffect(() => setVatDefault(() => vatDefaultOf(dataRef.current.vatPref, dataRef.current.pcCopy)), []);
  const chat = s.chat;
  const [log, setLog] = useState<ChatItem[]>([]);
  const [older, setOlder] = useState(0);
  const [archived, setArchived] = useState(0);
  const [openDrafts, setOpenDrafts] = useState<ReadonlySet<string>>(new Set());
  const [extra, setExtra] = useState<ChatItem[]>([]);
  const [chips, setChips] = useState<OfflineReply['chips']>([]);
  const [screens, setScreens] = useState<PhoneScreen[]>([]);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const [asking, setAsking] = useState<{ text: string; reply: ReplyTo | null } | null>(null);
  const [pending, setPending] = useState<ChatItem | null>(null);

  useEffect(() => {
    if (!chat) return;
    chat.reactionSink = (reaction) => setPending((p) => (p && p.kind === 'msg' ? { ...p, reaction } : p));
    return () => void (chat.reactionSink = null);
  }, [chat]);

  useEffect(() => {
    if (!chat) return;
    let live = true;
    const read = () => {
      void chat.items(older).then((x) => live && setLog(x), () => undefined);
      void chat.archivedPages().then((n) => live && setArchived(n), () => undefined);
      void chat.drafts().then((ds) => live && setOpenDrafts(new Set(ds.filter((d) => d.state === 'open').map((d) => d.id))), () => undefined);
    };
    read();
    const off = chat.subscribe(read);
    return () => {
      live = false;
      off();
    };
  }, [chat, older]);

  const send = useCallback(
    async (text: string, reply: ReplyTo | null = null, agreed = !!s.data.aiConsentAt) => {
      if (!chat || sending.current) return;
      const replyTo = reply ? { replyTo: reply } : {};
      const vat = vatDefaultSaid(text);
      if (vat) {
        const at = Date.now();
        const said: ChatItem[] = [
          { kind: 'msg', id: `off-me-${at}`, from: 'me', at, text, ...replyTo },
          { kind: 'msg', id: `off-vat-${at}`, from: 'pc', via: 'phone', at: at + 1, text: VAT_DEFAULT_SET_TEXT(vat) },
        ];
        setChips([]);
        setScreens([]);
        setExtra((x) => [...x, ...said]);
        void chat.keep(said);
        await s.update((d) => ({ ...d, vatPref: changeVatPref(d.vatPref, d.pcCopy, vat, ulid()) }));
        void s.sync();
        return;
      }
      if (!agreed) return setAsking({ text, reply });
      sending.current = true;
      setBusy(true);
      setChips([]);
      setScreens([]);
      setPending({ kind: 'msg', id: 'off-pending', from: 'me', at: Date.now(), text, state: 'sending', ...replyTo });
      const fail = (why: string, retry: boolean): ChatItem[] => {
        const at = Date.now();
        return [
          { kind: 'msg', id: `off-me-${at}`, from: 'me', at, text, state: 'failed', ...replyTo },
          { kind: 'note', id: `off-${at}`, at: at + 1, text: why, failed: retry ? { retry: text } : {} },
        ];
      };
      try {
        const r = await chat.send(text, reply?.id ?? null);
        const failed = r.unavailable ? fail(r.unavailable.text, r.unavailable.retry) : [];
        if (failed.length) void chat.keep(failed);
        setExtra((x) => [...x, ...r.items, ...failed]);
        setChips(r.chips);
        setScreens(r.screens);
        if (r.drafts.length) setOpenDrafts((o) => new Set([...o, ...r.drafts.filter((d) => d.state === 'open').map((d) => d.id)]));
      } catch {
        const failed = fail(SEND_FAILED_TEXT, true);
        void chat.keep(failed);
        setExtra((x) => [...x, ...failed]);
      } finally {
        setPending(null);
        sending.current = false;
        setBusy(false);
      }
    },
    [chat, s.update, s.sync, s.data.aiConsentAt],
  );

  const retry = useCallback(
    async (noteId: string) => {
      const all = [...log, ...extra.filter((x) => !log.some((l) => l.id === x.id))];
      const i = all.findIndex((x) => x.id === noteId);
      const n = all[i];
      if (!chat || !n || n.kind !== 'note' || !n.failed?.retry || sending.current) return;
      const text = n.failed.retry;
      const prev = all[i - 1];
      const mine = prev?.kind === 'msg' && prev.state === 'failed' ? prev : null;
      const gone = [noteId, ...(mine ? [mine.id] : [])];
      setExtra((x) => x.filter((y) => !gone.includes(y.id)));
      setLog((l) => l.filter((y) => !gone.includes(y.id)));
      await chat.forget(gone);
      await send(text, mine?.replyTo?.id ? { ...mine.replyTo, id: mine.replyTo.id } : null);
    },
    [chat, log, extra, send],
  );

  const react = useCallback(
    async (id: string, emoji: string | null) => {
      if (!chat) return;
      setLog((l) => l.map((x) => (x.kind === 'msg' && x.id === id ? { ...x, myReaction: emoji ?? undefined } : x)));
      await chat.react(id, emoji);
    },
    [chat],
  );

  const update = useCallback(
    async (item: ChatItem) => {
      if (!chat) return;
      const swap = (xs: ChatItem[]) => xs.map((x) => (x.id === item.id ? item : x));
      setLog(swap);
      setExtra((xs) => (xs.some((x) => x.id === item.id) ? swap(xs) : [...xs, item]));
      await chat.keep([item]);
    },
    [chat],
  );

  const loadOlder = useCallback(() => setOlder((n) => (n < archived ? n + 1 : n)), [archived]);

  const consent = asking && {
    text: asking.text,
    yes: async () => {
      setAsking(null);
      await s.update((d) => ({ ...d, aiConsentAt: Date.now() }));
      await send(asking.text, asking.reply, true);
    },
    no: () => setAsking(null),
  };

  const shownIds = new Set(log.map((x) => x.id));
  return { available: !!chat, items: oneAmend([...log, ...extra.filter((x) => !shownIds.has(x.id)), ...(pending ? [pending] : [])]), busy, chips, openDrafts, screens, send, retry, react, update, loadOlder, consent };
}
