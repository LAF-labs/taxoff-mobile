import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import type { PhoneCopyBody } from '@sax/remote';
import { clock } from '../chat';
import { alertLine, dueSoon, exactWon, shortWon, unsureLine, type PayableSummary } from '../money';
import { useMoney } from '../moneyStore';
import { useSession } from '../session';
import { radius, space, usePalette, type Ink } from '../theme';
import { Button, Chevron, Empty, Notice, Screen, T } from '../ui/kit';
import { Kv, KvRow, Section } from '../ui/card';
import { Stack } from '../ui/report';
import type { HomeRoute } from './HomeScreen';

type MoneyWait = 'off' | 'loading' | 'not_made';
const WAIT_TEXT: Record<MoneyWait, string> = {
  off: 'PC가 켜지면 돈 요약을 받아 와요',
  loading: 'PC에서 돈 요약을 받는 중이에요',
  not_made: 'PC가 돈 요약을 아직 만들지 못했어요',
};

const NB = ' ';

export function MoneyScreen({ go }: { go: (to: HomeRoute) => void }) {
  const s = useSession();
  const m = useMoney();
  const p = usePalette();
  const paired = !!s.data.pair;

  if (!paired) {
    return (
      <Screen title="받을 돈" shell scroll={false} testID="money">
        <Empty testID="money-unpaired" title="PC와 연결하면 돈 흐름이 보여요" action={<Button label="PC와 연결" onPress={() => go('pair')} />} />
      </Screen>
    );
  }
  if (m.status === 'loading') {
    return (
      <Screen title="받을 돈" shell scroll={false} testID="money">
        <View style={st.center} testID="money-loading">
          <ActivityIndicator color={p.ink3} />
          <T v="sub" c="ink2">
            PC에서 돈 요약을 받는 중이에요
          </T>
        </View>
      </Screen>
    );
  }
  const cm = s.data.pcCopy?.money;
  if (!m.snap && cm) return <CopyMoney money={cm} copy={s.data.pcCopy!} />;
  if (!m.snap) {
    const wait: MoneyWait = s.pc !== 'online' ? 'off' : s.data.pcCopy ? 'not_made' : 'loading';
    return (
      <Screen title="받을 돈" shell scroll={false} testID="money">
        <Empty
          testID={`money-none-${wait}`}
          title={WAIT_TEXT[wait]}
          action={wait === 'off' ? <Button kind="secondary" label="연결한 PC 보기" onPress={() => go('devices')} /> : undefined}
        />
      </Screen>
    );
  }

  const { summary, cashflow, receivables } = m.snap;
  const month = cashflow.month;
  const noAcct = !summary.hasAccounts;
  const unsure = unsureLine(month, cashflow.snapshot.today);
  const alert = !noAcct ? cashflow.alerts[0] : undefined;
  const recvSoon = dueSoon(receivables);
  const n30 = cashflow.snapshot.next30;
  const monthNo = Number(month.month.slice(5, 7));

  return (
    <Screen title="받을 돈" shell testID="money">
      {alert && <Notice testID={`money-alert-${alert.kind}`}>{alertLine(alert)}</Notice>}

      <View style={{ gap: space.s2 }}>
        {noAcct ? (
          <View style={[st.card, { backgroundColor: p.tint }]} testID="money-no-account">
            <T v="subStrong">연결된 계좌가 아직 없어요</T>
            <T v="sub" c="ink2">
              연결하면 들어온 돈과 나간 돈이 보여요. 지금 받을 돈은 세금계산서 기준이에요.
            </T>
          </View>
        ) : (
          <View style={[st.card, { backgroundColor: p.tint }]} testID="money-month">
            <T v="label" c="ink3">
              {monthNo}월
            </T>
            {}
            <MonthLine label="들어온 돈" n={unsure ? null : month.cash.in.total} />
            <MonthLine label="나간 돈" n={unsure ? null : month.cash.out.total} />
            <MonthLine label="남은 돈" n={unsure ? null : month.cash.net} strong />
            {unsure && (
              <T v="meta" c="attention" testID="money-unsure">
                {unsure}
              </T>
            )}
          </View>
        )}
        <T v="meta" c="ink3" style={{ paddingHorizontal: space.s1 }} testID="money-basis">
          {m.live ? `${when(m.snap.at)} 기준이에요${noAcct ? '' : `. 계좌 ${m.snap.accounts}개를 봤어요`}` : `${relWhen(m.snap.at)}에 PC에서 마지막으로 받은 값이에요`}
        </T>
      </View>

      <SideCard
        testID="money-recv"
        title="받을 돈"
        s={{ unpaidCount: summary.unpaidCount, unpaidTotal: summary.unpaidTotal, overdueCount: summary.overdueCount, overdueTotal: summary.overdueTotal, dueSoonCount: recvSoon.count, dueSoonTotal: recvSoon.total, reviewCount: summary.reviewCount, unconfirmedCount: summary.unconfirmedCount, unconfirmedTotal: summary.unconfirmedTotal }}
        unpaidWord="안 받음"
        onPress={() => go('recv')}
      />
      <SideCard testID="money-pay" title="낼 돈" s={summary.payable} unpaidWord="안 냄" onPress={() => go('pay')} />

      {!noAcct && (
        <View style={{ gap: space.s2 }}>
          <T v="label" c="ink3" style={{ paddingHorizontal: space.s1 }}>
            앞으로 30일
          </T>
          <View style={[st.card, { backgroundColor: p.tint }]} testID="money-next30">
            <Line label="들어올 돈" n={n30.payIn} />
            <Line label="나갈 돈" n={n30.payOut + n30.payOverdue} sub={n30.payOverdue ? `기한 지난 ${exactWon(n30.payOverdue)} 포함` : undefined} />
          </View>
          {(n30.noDuePay > 0 || n30.noDueRecv > 0) && (
            <T v="meta" c="ink3" style={{ paddingHorizontal: space.s1 }} testID="money-nodue">
              {[n30.noDuePay > 0 && `기한 없는 낼 돈 ${n30.noDuePay}건`, n30.noDueRecv > 0 && `기한 없는 받을 돈 ${n30.noDueRecv}건`].filter(Boolean).join(', ')}은 넣지 않았어요
            </T>
          )}
        </View>
      )}

      <T v="meta" c="ink4" style={{ paddingHorizontal: space.s1 }}>
        PC가 계산한 값이에요. 세무나 회계 의견이 아니에요.
      </T>
    </Screen>
  );
}

/**
 * 세금계산서가 한 장도 없으면 0원 대신 아직 모른다고 한다(PC 받을 돈 빈 화면과 같은 글).
 * 홈택스 자료를 한 번도 받지 않았으면 모른다, 받았으면 없다. 사본에 그 줄이 없는 PC면 null(그대로 보인다)
 */
function nothingYet(copy: PhoneCopyBody, side: 'recv' | 'pay'): { title: string; sub?: string } | null {
  const s = side === 'recv' ? copy.money?.receivable : copy.money?.payable;
  const r = copy.report;
  if (!s || !r || s.unpaidCount || s.reviewCount || s.unconfirmedCount) return null;
  const any = side === 'recv' ? copy.issued?.length : r.months.some((m) => !!m.purchase.inv.a);
  if (any === undefined || any) return null;
  if (r.hometaxTo === null || r.hometaxTo === undefined) {
    return side === 'recv'
      ? { title: '홈택스 자료를 받으면 받을 돈이 보여요' }
      : { title: '홈택스 자료를 받으면 낼 돈이 보여요' };
  }
  return side === 'recv'
    ? { title: '발급한 세금계산서가 없어요', sub: '세금계산서를 발급하면 받을 날과 입금을 여기서 챙겨요.' }
    : { title: '매입 세금계산서가 없어요', sub: '세금계산서를 받으면 낼 날과 출금을 여기서 챙겨요.' };
}

function CopyMoney({ money, copy }: { money: NonNullable<PhoneCopyBody['money']>; copy: PhoneCopyBody }) {
  const cf = money.cashflow;
  const noAcct = money.accounts === 0;
  const alert = cf?.alerts?.[0];
  const unsure = !!cf && (!cf.complete || cf.inTotal == null || cf.outTotal == null || cf.net == null);
  const missing = cf?.missing?.filter(Boolean) ?? [];
  const unsureText = `${missing.length ? `${missing.slice(0, 2).join(', ')}${missing.length > 2 ? ` 외 ${missing.length - 2}개` : ''} 계좌` : '일부 계좌'} 거래내역이 이 달을 다 덮지 못해요`;
  const monthNo = cf ? Number(cf.month.slice(5, 7)) : null;
  const n30 = cf && (cf.in30 != null || cf.out30 != null);
  return (
    <Screen title="받을 돈" shell gap={space.s4} testID="money">
      <T v="meta" c="ink3" style={{ textAlign: 'right' }} testID="money-basis">
        {`${relWhen(money.asOf)} 기준`}
      </T>
      {alert && <Notice testID={`money-alert-${alert.kind}`}>{alert.text}</Notice>}

      <SideSection testID="money-recv" title="받을 돈" s={money.receivable} none={nothingYet(copy, 'recv')} />
      <SideSection testID="money-pay" title="낼 돈" s={money.payable} none={nothingYet(copy, 'pay')} />

      <Section title={noAcct || !cf ? '통장' : `${monthNo}월 통장`} testID={noAcct || !cf ? 'money-no-account' : 'money-month'}>
        {noAcct || !cf ? (
          <T v="sub" c="ink3">{noAcct ? '계좌를 연결하면 들어온 돈과 나간 돈이 보여요' : '이번 달 흐름은 아직 못 받았어요'}</T>
        ) : (
          <Kv>
            <KvRow label="들어온 돈" value={unsure && !cf.complete ? '확인 못 함' : moneyText(cf.inTotal)} warn={unsure && !cf.complete} />
            <KvRow label="나간 돈" value={unsure && !cf.complete ? '확인 못 함' : moneyText(cf.outTotal)} warn={unsure && !cf.complete} />
            <KvRow label="남은 돈" value={unsure && !cf.complete ? '확인 못 함' : moneyText(cf.net)} warn={unsure && !cf.complete} total />
          </Kv>
        )}
        {unsure && (
          <T v="meta" c="attention" testID="money-unsure">
            {unsureText}
          </T>
        )}
      </Section>

      {!noAcct && n30 && (
        <Section title="앞으로 30일" testID="money-next30">
          <Kv>
            <KvRow label="들어올 돈" value={moneyText(cf.in30)} />
            <KvRow label="나갈 돈" value={moneyText(cf.out30)} />
            {!!cf.noDueOutCount && <KvRow label="기한 없는 낼 돈" value={`${cf.noDueOutCount}건, 빼고 셈`} quiet testID="money-nodue" />}
          </Kv>
        </Section>
      )}
    </Screen>
  );
}

const moneyText = (n: number | null | undefined) => (typeof n === 'number' ? (Math.abs(n) >= 100_000_000 ? shortWon(n) : exactWon(n)) : '확인 못 함');

/** 받을 돈, 낼 돈 섹션(리포트 받을 돈과 PC 받을 돈과 같은 말): 남은 돈 한 줄 답, 막대, 기한 지남, 기다리는 돈, 입금 확인 전 */
function SideSection({ title, s, none, testID }: { title: string; s: PayableSummary; none?: { title: string; sub?: string } | null; testID: string }) {
  const p = usePalette();
  if (none) {
    return (
      <Section title={title} testID={`${testID}-none`}>
        <T v="sub" c="ink3">{none.title}</T>
      </Section>
    );
  }
  const waiting = s.unpaidTotal - s.overdueTotal;
  return (
    <Section title={title} testID={testID}>
      <View style={{ gap: 2 }}>
        <Amount n={s.unpaidTotal} v="figure" />
        <T v="sub" c="ink2">{s.unpaidCount ? `${s.unpaidCount}건 남았어요` : '남은 것이 없어요'}</T>
      </View>
      {s.unpaidTotal > 0 && <Stack parts={[{ share: waiting, color: p.lineStrong }, { share: s.overdueTotal, color: p.late }]} />}
      {(s.unpaidCount > 0 || !!s.unconfirmedCount) && (
        <Kv>
          {s.overdueCount > 0 && <KvRow label={`기한 지남 ${s.overdueCount}건`} value={moneyText(s.overdueTotal)} late />}
          {s.unpaidCount > 0 && <KvRow label="기다리는 돈" value={moneyText(waiting)} />}
          {!!s.unconfirmedCount && <KvRow label={`입금 확인 전 ${s.unconfirmedCount}건`} value={moneyText(s.unconfirmedTotal ?? 0)} />}
        </Kv>
      )}
    </Section>
  );
}

function MonthLine({ label, n, strong }: { label: string; n: number | null; strong?: boolean }) {
  return (
    <View style={st.line}>
      <T v={strong ? 'subStrong' : 'sub'} c={strong ? 'ink' : 'ink2'} style={{ flex: 1 }}>
        {label}
      </T>
      {n === null ? (
        <T v="value" c="ink4">
          —
        </T>
      ) : (
        <Amount n={n} v={strong ? 'figure' : 'value'} />
      )}
    </View>
  );
}

function SideCard({ title, s, unpaidWord, onPress, none, testID }: { title: string; s: PayableSummary; unpaidWord: string; onPress?: () => void; none?: { title: string; sub?: string } | null; testID?: string }) {
  const p = usePalette();
  if (none) {
    return (
      <View style={[st.card, { backgroundColor: p.tint }]} accessibilityRole="summary" testID={testID && `${testID}-none`}>
        <T v="subStrong">{title}</T>
        <View style={{ gap: space.s0 }}>
          <T v="strong">{none.title}</T>
          {none.sub && (
            <T v="sub" c="ink2">
              {none.sub}
            </T>
          )}
        </View>
      </View>
    );
  }
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : 'summary'}
      accessibilityLabel={`${title} ${exactWon(s.unpaidTotal)}, ${s.unpaidCount}건${onPress ? '. 목록 보기' : ''}`}
      style={({ pressed }) => [st.card, { backgroundColor: pressed && onPress ? p.sunken : p.tint }]}
      testID={testID}
    >
      <View style={st.head}>
        <T v="subStrong" style={{ flex: 1 }}>
          {title}
        </T>
        {onPress && <Chevron color={p.ink4} />}
      </View>
      <View style={st.big}>
        <Amount n={s.unpaidTotal} v="figure" />
        <T v="sub" c="ink2">{`${s.unpaidCount}건${NB}${unpaidWord}`}</T>
      </View>
      {}
      <View style={[st.sep, { backgroundColor: p.line }]} />
      {s.overdueCount > 0 && <Line label="기한 지남" n={s.overdueTotal} count={s.overdueCount} ink="late" />}
      {s.dueSoonCount > 0 && <Line label="7일 안" n={s.dueSoonTotal} count={s.dueSoonCount} />}
      {s.unconfirmedCount ? <Line label="입금 확인 전" n={s.unconfirmedTotal ?? 0} count={s.unconfirmedCount} /> : null}
      {s.overdueCount === 0 && s.dueSoonCount === 0 && !s.unconfirmedCount && (
        <T v="sub" c="ink3" testID={testID && `${testID}-calm`}>
          {s.unpaidCount === 0 ? `남은 것이 없어요` : `기한 지난 것도, 7일 안에 올 것도 없어요`}
        </T>
      )}
    </Pressable>
  );
}

function Line({ label, n, count, ink = 'ink', sub }: { label: string; n: number; count?: number; ink?: Ink; sub?: string }) {
  return (
    <View style={st.line}>
      <View style={{ flex: 1, gap: 2 }}>
        <T v="sub" c={ink === 'late' ? 'late' : 'ink2'}>
          {count !== undefined ? `${label}${NB}${count}건` : label}
        </T>
        {sub && (
          <T v="meta" c="ink3">
            {sub}
          </T>
        )}
      </View>
      <Amount n={n} v="value" ink={ink === 'late' ? 'late' : count === 0 ? 'ink3' : 'ink'} />
    </View>
  );
}

export function Amount({ n, v = 'value', ink = 'ink' }: { n: number; v?: 'value' | 'figure'; ink?: Ink }) {
  const [exact, setExact] = useState(false);
  const big = Math.abs(n) >= 100_000_000;
  const text = big && !exact ? shortWon(n) : exactWon(n);
  const body = (
    <T v={v} c={ink} lines={1} style={st.nowrap}>
      {text}
    </T>
  );
  if (!big) return body;
  return (
    <Pressable onPress={() => setExact((x) => !x)} accessibilityRole="button" accessibilityLabel={exactWon(n)} accessibilityHint="누르면 정확한 금액을 보여요" hitSlop={8}>
      {body}
    </Pressable>
  );
}

function when(ts: number): string {
  const d = new Date(ts);
  return `${d.getMonth() + 1}월 ${d.getDate()}일 ${clock(ts)}`;
}
function relWhen(ts: number, now = Date.now()): string {
  const d = new Date(ts);
  const t = new Date(now);
  if (d.toDateString() === t.toDateString()) return `오늘 ${clock(ts)}`;
  if (new Date(now - 86_400_000).toDateString() === d.toDateString()) return `어제 ${clock(ts)}`;
  return when(ts);
}

const st = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.s3, paddingBottom: space.s7 },
  card: { borderRadius: radius.lg, padding: space.s4, gap: space.s2 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.s2 },
  big: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', columnGap: space.s2 },
  sep: { height: StyleSheet.hairlineWidth },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.s3, minHeight: 32 },
  nowrap: { flexShrink: 0, ...({ whiteSpace: 'nowrap' } as object) },
});
