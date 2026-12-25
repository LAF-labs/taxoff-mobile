import { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { queueCounts } from '../queue';
import { useQueue } from '../queueStore';
import { useSession } from '../session';
import { dismiss, NOTICE_TITLE, noticesOf, shownNotices, whenLabel, type CopyNotice, type NoticeKind } from '../notify/inbox';
import { space } from '../theme';
import { Empty, Group, Row, Screen, T, tap } from '../ui/kit';
import { NoticeCard } from '../ui/card';
import { type GlyphKind } from '../ui/glyph';
import { SwipeAway } from '../ui/SwipeAway';

const GLYPH: Record<NoticeKind, GlyphKind> = { invoice: 'doc', doc: 'cert', recv: 'money', deposit: 'money', bank: 'money' };

export function InboxScreen({ onNotice, onQueue, now = Date.now() }: { onNotice: (n: CopyNotice) => void; onQueue: () => void; now?: number }) {
  const s = useSession();
  const q = useQueue();
  useEffect(() => {
    void s.update((d) => ({ ...d, inboxSeenAt: Date.now() }));
  }, []);
  const all = noticesOf(s.data.pcCopy);
  const list = shownNotices(all, s.data.inboxGone, s.data.noticeOff);
  const qc = queueCounts(q.jobs, now);
  const backlog = qc.approvals + qc.backlog + s.pending.receipts + s.pending.cash;
  const drop = (n: CopyNotice | null) => {
    tap();
    void s.update((d) => ({ ...d, inboxGone: dismiss(noticesOf(d.pcCopy), d.inboxGone, n) }));
  };

  return (
    <Screen title="알림함" shell testID="inbox" gap={space.s2} scroll={list.length > 0 || backlog > 0}>
      {backlog > 0 && (
        <Group>
          <Row testID="inbox-queue" label="밀린 일" value={`${backlog}건`} onPress={onQueue} chevron />
        </Group>
      )}
      {list.length === 0 ? (
        <Empty testID="inbox-empty" title="알림이 없어요" />
      ) : (
        <>
          <View style={st.clearRow}>
            <Pressable onPress={() => drop(null)} accessibilityRole="button" hitSlop={12} testID="inbox-clear" style={({ pressed }) => [st.clear, pressed && { opacity: 0.5 }]}>
              <T v="sub" c="ink3">
                모두 지우기
              </T>
            </Pressable>
          </View>
          {list.map((n) => (
            <SwipeAway key={`${n.id}|${n.text}`} label={NOTICE_TITLE[n.kind]} onDismiss={() => drop(n)} testID={`inbox-swipe-${n.id}`}>
              <NoticeCard
                glyph={GLYPH[n.kind]}
                title={NOTICE_TITLE[n.kind]}
                titleInk={n.tone === 'late' ? 'late' : n.tone === 'attention' ? 'attention' : 'ink3'}
                when={whenLabel(n.at, now)}
                text={n.text}
                onPress={n.kind === 'bank' ? undefined : () => onNotice(n)}
                a11yHint="옆으로 밀면 지워요"
                testID={`inbox-${n.id}`}
              />
            </SwipeAway>
          ))}
        </>
      )}
    </Screen>
  );
}

const st = StyleSheet.create({
  clearRow: { flexDirection: 'row', justifyContent: 'flex-end' },
  clear: { minHeight: 44, justifyContent: 'center', paddingHorizontal: space.s1 },
});
