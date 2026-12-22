import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { PhoneCopyBody } from '@sax/remote';
import { clock } from '../chat';
import { exactWon, shortWon, type PayableSummary } from '../money';
import { netLabel } from '../report';
import { useSession } from '../session';
import { space, usePalette, type Ink } from '../theme';
import { Button, Empty, Notice, Screen, T } from '../ui/kit';
import { Kv, KvRow, Section } from '../ui/card';
import { Stack } from '../ui/report';
import type { HomeRoute } from './HomeScreen';

type MoneyWait = 'off' | 'loading' | 'not_made';
const WAIT_TEXT: Record<MoneyWait, string> = {
  off: 'PC가 켜지면 돈 요약을 받아 와요',
  loading: 'PC에서 돈 요약을 받는 중이에요',
  not_made: 'PC가 돈 요약을 아직 만들지 못했어요',
};


export function MoneyScreen({ go }: { go: (to: HomeRoute) => void }) {
  const s = useSession();
  const paired = !!s.data.pair;

  if (!paired) {
    return (
      <Screen title="받을 돈" shell scroll={false} testID="money">
        <Empty testID="money-unpaired" title="PC와 연결하면 돈 흐름이 보여요" action={<Button label="PC와 연결" onPress={() => go('pair')} />} />
      </Screen>
    );
  }
  const cm = s.data.pcCopy?.money;
  if (cm) return <CopyMoney money={cm} copy={s.data.pcCopy!} />;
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

      <SideSection testID="money-recv" title="받을 돈" unconfirmed="입금 확인 전" s={money.receivable} none={nothingYet(copy, 'recv')} />
      <SideSection testID="money-pay" title="낼 돈" unconfirmed="출금 확인 전" s={money.payable} none={nothingYet(copy, 'pay')} />

      <Section title={noAcct || !cf ? '통장' : `${monthNo}월 통장`} testID={noAcct || !cf ? 'money-no-account' : 'money-month'}>
        {noAcct || !cf ? (
          <T v="sub" c="ink3">{noAcct ? '계좌를 연결하면 들어온 돈과 나간 돈이 보여요' : '이번 달 흐름은 아직 못 받았어요'}</T>
        ) : (
          <Kv>
            <KvRow label="들어온 돈" value={unsure && !cf.complete ? '확인 못 함' : moneyText(cf.inTotal)} warn={unsure && !cf.complete} />
            <KvRow label="나간 돈" value={unsure && !cf.complete ? '확인 못 함' : moneyText(cf.outTotal)} warn={unsure && !cf.complete} />
            <KvRow label={unsure && !cf.complete ? netLabel(null) : netLabel(cf.net)} value={unsure && !cf.complete ? '확인 못 함' : moneyText(typeof cf.net === 'number' ? Math.abs(cf.net) : cf.net)} warn={unsure && !cf.complete} total />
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
function SideSection({ title, unconfirmed, s, none, testID }: { title: string; unconfirmed: string; s: PayableSummary; none?: { title: string; sub?: string } | null; testID: string }) {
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
          {!!s.unconfirmedCount && <KvRow label={`${unconfirmed} ${s.unconfirmedCount}건`} value={moneyText(s.unconfirmedTotal ?? 0)} />}
        </Kv>
      )}
    </Section>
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
  nowrap: { flexShrink: 0, ...({ whiteSpace: 'nowrap' } as object) },
});
