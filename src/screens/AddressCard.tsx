import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { ADDRESS_MAX, shortRoad } from '../phoneCmd';
import type { Job } from '../queue';
import { useQueue } from '../queueStore';
import type { AddressAsk } from '../run';
import { size, space, useDrawnScale } from '../theme';
import { glueAddress } from '../ui/address';
import { Card, CardChoice, CardInput } from '../ui/card';
import { Button, T, TextButton } from '../ui/kit';

const AREA = size.row * 3 + space.s2 * 3 + space.s4;
const FIND = size.row + space.s6;

export function AddressCard({ job, ask }: { job: Job; ask: AddressAsk & { busy: boolean } }) {
  const q = useQueue();
  const scale = useDrawnScale();
  const [search, setSearch] = useState(ask.search);
  const [typed, setTyped] = useState(false);
  const [road, setRoad] = useState(ask.road ?? null);
  const [detail, setDetail] = useState(ask.detail);
  const find = () => {
    if (search.trim() && !ask.busy) q.address(job.id, { op: 'find', search: search.trim() });
  };
  const line = (r: string, on: boolean) => (
    <CardChoice key={r} on={on} a11y={r} onPress={() => setRoad(r)} testID="address-row">
      <T v={on ? 'strong' : 'body'} style={st.road}>
        {glueAddress(shortRoad(r))}
      </T>
    </CardChoice>
  );
  const off = !road || ask.busy || typed;
  let area = null;
  if (ask.busy || typed) area = null;
  else if (road) {
    area = (
      <View style={st.picked}>
        {line(road, true)}
        <View style={st.detail}>
          <T v="label" c="ink2">
            동/호
          </T>
          <CardInput big plain label="동/호" value={detail} onChange={setDetail} placeholder="예: 101호" maxLength={ADDRESS_MAX.detail} testID="address-detail" />
        </View>
      </View>
    );
  } else if (ask.rows.length) {
    area = (
      <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled" contentContainerStyle={st.rows} testID="address-rows">
        {ask.rows.map((r) => line(r, false))}
      </ScrollView>
    );
  } else if (ask.search) {
    area = (
      <View style={st.none} testID="address-none">
        <T v="strong">찾는 주소가 없어요</T>
        <T c="ink2" center>
          {'길 이름과 번호를 넣어 주세요\n예: 신탄진로 12'}
        </T>
      </View>
    );
  }
  return (
    <Card kind="doc" title={job.title} testID={`run-${job.id}`} side={<TextButton label="중지" disabled={ask.busy} onPress={() => q.address(job.id, { op: 'stop' })} testID="address-stop" />}>
      <T v="ask" role="header">
        주소를 골라 주세요
      </T>
      <View style={st.find}>
        <View style={st.grow}>
          <CardInput
            big
            plain
            label="주소"
            value={search}
            editable={!ask.busy}
            maxLength={ADDRESS_MAX.search}
            onChange={(v) => {
              setSearch(v);
              setTyped(true);
              setRoad(null);
              setDetail('');
            }}
            onSubmit={find}
            testID="address-search"
          />
        </View>
        <View style={{ width: FIND * scale }}>
          <Button kind="secondary" small={false} label="찾기" busy={ask.busy} onPress={find} testID="address-find" />
        </View>
      </View>
      <View style={{ height: AREA * scale }}>{area}</View>
      <Button small={false} label="이 주소로 하기" disabled={off} onPress={() => road && q.address(job.id, { op: 'pick', road, detail: detail.trim() })} testID="address-pick" />
    </Card>
  );
}

const st = StyleSheet.create({
  find: { flexDirection: 'row', gap: space.s2 },
  grow: { flex: 1, minWidth: 0 },
  road: { flex: 1 },
  rows: { gap: space.s2 },
  picked: { gap: space.s3 },
  detail: { gap: space.s1 },
  none: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.s1 },
});
