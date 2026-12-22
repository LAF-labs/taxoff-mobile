import { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { ChatItem } from '../chat';
import { usePalette } from '../theme';
import type { OfflineChatView } from '../offline/useOfflineChat';
import { HomeScreen, PcPill, type HomeRoute } from './HomeScreen';
import { MoneyScreen } from './MoneyScreen';
import { ReportScreen, type ReportPreview } from './ReportScreen';
import { RecordsScreen } from './RecordsScreen';
import { CustomersScreen, type CustomersPreview } from './CustomersScreen';
import { DocsScreen, type DocsPreview } from './DocsScreen';
import { InboxScreen } from './InboxScreen';
import { SettingsScreen } from './SettingsScreen';
import { captureScreen } from '../feedback';
import { IssueSheet, issueCard, type IssueSheetPreview } from './IssueSheet';
import { useQueue } from '../queueStore';
import { useSession } from '../session';
import { vatDefaultOf } from '../prefs';
import { useCustomers } from '../customers';
import { unreadNotices } from '../notify/inbox';
import type { Counterparty } from '../issue';
import { FloatPill, Shell, type ShellValue } from '../ui/float';
import { T } from '../ui/kit';
import { Drawer, NavGap, NavPush, NavRow } from '../ui/drawer';
import { Glyph, type GlyphKind } from '../ui/glyph';

/** 더보기 메뉴로 오가는 맨 위 화면. 아래 탭바는 없다(2026-11-24 대표). */
export type Tab = 'home' | 'money' | 'report' | 'records' | 'customers' | 'docs' | 'inbox' | 'settings';
export type MainRoute = HomeRoute;

const NAV: Array<{ key: Tab; label: string; icon: GlyphKind }> = [
  { key: 'home', label: '대화', icon: 'chat' },
  { key: 'docs', label: '문서함', icon: 'folder' },
  { key: 'records', label: '발급한 세금계산서', icon: 'doc' },
  { key: 'customers', label: '거래처', icon: 'building' },
  { key: 'money', label: '받을 돈', icon: 'money' },
  { key: 'report', label: '리포트', icon: 'chart' },
];

export function MainScreen({
  tab, onTab, go, onTour, chat, draft, phone, menu, focusAfter, issue: issuePreview, issueCps, drawer: drawerOpen = false, customers: customersPreview, docs, report,
}: {
  tab: Tab; onTab: (t: Tab) => void; go: (to: MainRoute) => void; onTour?: () => void; chat?: ChatItem[]; draft?: string; phone?: OfflineChatView; menu?: boolean; focusAfter?: number;
  issue?: IssueSheetPreview; issueCps?: Counterparty[]; drawer?: boolean; customers?: CustomersPreview; docs?: DocsPreview; report?: ReportPreview;
}) {
  const p = usePalette();
  const q = useQueue();
  const s = useSession();
  const customers = useCustomers();
  const vat = vatDefaultOf(s.data.vatPref, s.data.pcCopy);
  const [drawer, setDrawer] = useState(drawerOpen);
  const [issueOpen, setIssueOpen] = useState(!!issuePreview);
  // 리포트 "대화에서 더 묻기": 대화 칸에 질문을 채워 둔다(보내기는 사장님이)
  const [ask, setAsk] = useState<string | null>(null);
  useEffect(() => {
    if (tab !== 'home') setAsk(null);
  }, [tab]);
  const unread = unreadNotices(s.data.pcCopy, s.data.inboxGone, s.data.noticeOff, s.data.inboxSeenAt);
  const goMain = (to: MainRoute) => {
    if (to === 'settings' || to === 'inbox') return onTab(to);
    if (to !== 'issue') return go(to);
    onTab('home');
    setIssueOpen(true);
  };
  useEffect(() => {
    // 거래처 화면에서 등록증을 찍었으면 거래처 화면이 자세히로 연다.
    if (!q.pickId || tab === 'customers') return;
    const cp = customers.counterparties.find((c) => c.id === q.pickId);
    if (!cp) return;
    q.clearPick();
    onTab('home');
    q.addCard(issueCard({ cp }, q.prefill, vat));
    q.setPrefill(null);
  }, [q.pickId, customers.counterparties, tab]);
  const close = useCallback(() => setDrawer(false), []);
  const pick = (t: Tab) => {
    setDrawer(false);
    if (t !== tab) onTab(t);
  };
  const right = s.tour ? (
    <FloatPill testID="tour-end" label="둘러보기 끝내기" onPress={() => go('pair')}>
      <T v="subStrong">둘러보기 끝내기</T>
    </FloatPill>
  ) : s.data.pair ? <PcPill pc={s.pc} lastSeen={s.data.lastSeenPc} onPress={() => go('devices')} /> : null;
  const shell = useMemo<ShellValue>(() => ({ onMenu: () => void captureScreen().finally(() => setDrawer(true)), badge: unread > 0, right }), [unread, s.pc, s.data.lastSeenPc, !!s.data.pair]);

  const scene =
    tab === 'home' ? (
      <HomeScreen go={goMain} onTour={onTour} chat={chat} draft={ask ?? draft} phone={phone} menu={menu} focusAfter={focusAfter} onIssue={() => setIssueOpen(true)} onDocs={() => onTab('docs')} />
    ) : tab === 'money' ? (
      <MoneyScreen go={goMain} />
    ) : tab === 'report' ? (
      <ReportScreen go={goMain} onMoney={() => onTab('money')} onAsk={(t) => (setAsk(t), onTab('home'))} preview={report} />
    ) : tab === 'records' ? (
      <RecordsScreen go={goMain} onHome={() => onTab('home')} onDocs={() => onTab('docs')} phone={phone} />
    ) : tab === 'customers' ? (
      <CustomersScreen
        go={goMain}
        preview={customersPreview}
        onIssue={(cp) => {
          onTab('home');
          q.addCard(issueCard({ cp }, null, vat));
        }}
      />
    ) : tab === 'docs' ? (
      <DocsScreen
        preview={docs ?? (s.tour && { items: s.tour.docs })}
        onAsk={(text) => {
          setAsk(text);
          onTab('home');
        }}
      />
    ) : tab === 'inbox' ? (
      <InboxScreen
        onQueue={() => go('queue')}
        onNotice={(n) => {
          if (n.kind === 'doc') return onTab('docs');
          if (n.kind !== 'invoice') return onTab('money');
          const cp = customers.counterparties.find((c) => c.id === n.cp);
          if (!cp) return;
          onTab('home');
          q.addCard(issueCard({ cp }, n.amount ? { amount: n.amount, vat: n.vat ?? 'separate', item: n.item ?? null } : null, vat));
        }}
      />
    ) : (
      <SettingsScreen onPair={() => go('pair')} onDevices={() => go('devices')} />
    );

  const nav = (
    <>
      {NAV.map((n) => (
        <NavRow key={n.key} testID={`nav-${n.key}`} icon={<Glyph kind={n.icon} size={22} color={n.key === tab ? p.ink : p.ink2} />} label={n.label} on={n.key === tab} onPress={() => pick(n.key)} />
      ))}
      <NavGap />
      <NavRow testID="nav-inbox" icon={<Glyph kind="bell" size={22} color={tab === 'inbox' ? p.ink : p.ink2} />} label="알림함" on={tab === 'inbox'} count={tab === 'inbox' ? 0 : unread} onPress={() => pick('inbox')} />
      <NavPush />
      <NavRow testID="nav-settings" icon={<Glyph kind="settings" size={22} color={tab === 'settings' ? p.ink : p.ink2} />} label="설정" on={tab === 'settings'} onPress={() => pick('settings')} />
    </>
  );

  return (
    <View style={[st.fill, { backgroundColor: p.canvas }]}>
      <Shell.Provider value={shell}>
        <Drawer open={drawer} onClose={close} menu={nav}>
          <View style={[st.fill, { backgroundColor: p.canvas }]}>{scene}</View>
        </Drawer>
      </Shell.Provider>
      {issueOpen && (
        <IssueSheet
          preview={issuePreview}
          counterparties={issueCps}
          onClose={() => {
            setIssueOpen(false);
            q.setPrefill(null);
          }}
          onPick={(pick) => {
            setIssueOpen(false);
            const pre = q.prefill;
            q.setPrefill(null);
            if (pick.cp) return q.addCard(issueCard(pick, pre, vat));
            // 처음 적은 거래처는 장부에도 넣는다. 저장하지 못해도 카드는 띄우고, 발급은 등록번호로 간다.
            void customers.add({ bizNo: pick.bizNo, name: pick.name }).then((id) => q.addCard(issueCard(id ? { cp: { id, name: pick.name.trim(), bizNo: pick.bizNo, issued: 0 } } : pick, pre, vat)));
          }}
          onCapture={() => {
            setIssueOpen(false);
            go('bizreg');
          }}
        />
      )}
    </View>
  );
}

const st = StyleSheet.create({
  fill: { flex: 1 },
});
