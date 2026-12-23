import { useEffect } from 'react';
import { Alert } from 'react-native';
import { askNow, freeState } from '../billing';
import { kstParts } from '../kst';
import { accountOrigin } from '../net/account';
import { deviceAuthFor, fetchJson } from '../net/devauth';
import { useSession } from '../session';
import { openCard } from './billingCard';

/** 앱을 열 때 무료가 곧 끝나는지 보고 한 번 묻는다(taxoff ADR-109). Android에서만 쓴다.
 * 묻는 동안 앱이 잠기면 답을 버린다. 그때의 열쇠는 지워졌고, 다시 열면 새 열쇠로 묻는다. */
export function BillingAskHost() {
  const s = useSession();
  const pairId = s.data.pair?.pairId;
  useEffect(() => {
    if (!pairId) return;
    let live = true;
    void freeState(fetchJson, accountOrigin(), deviceAuthFor(pairId, s.keys.deviceId, s.keys.vm))
      .then((f) => {
        if (!live || !f || !askNow(f, s.data.freeAsked)) return;
        const d = f.until === null ? null : kstParts(f.until);
        const answered = (then?: () => void) => () => {
          if (!live) return;
          void s.update((x) => ({ ...x, freeAsked: String(f.until) }));
          then?.();
        };
        Alert.alert(d ? `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일에 무료가 끝나요` : '무료가 끝났어요', '매월 19,900원에 계속 쓸 수 있어요.', [
          { text: '나중에', style: 'cancel', onPress: answered() },
          { text: '계속 쓰기', onPress: answered(() => void openCard(pairId, s.keys)) },
        ]);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [pairId]);
  return null;
}
