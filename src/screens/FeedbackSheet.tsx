import { useState } from 'react';
import SaxNative from '../../modules/sax-native/src/SaxNativeModule';
import { useSession } from '../session';
import { accountOrigin } from '../net/account';
import { deviceAuthFor, fetchJson } from '../net/devauth';
import { NOTE_MAX, screenShot, sendFeedback, type FeedbackResult } from '../feedback';
import { Actions } from '../ui/card';
import { CheckRow, NoteField } from '../ui/form';
import { Button, T } from '../ui/kit';
import { Sheet } from '../ui/sheet';

const DONE: Record<FeedbackResult | 'signed_out', string> = {
  sent: '보냈어요. 고마워요',
  signed_out: 'PC와 연결한 뒤에 보낼 수 있어요',
  limited: '조금 뒤에 다시 보내 주세요',
  retry: '보내지 못했어요. 잠시 뒤 다시 해 주세요',
  failed: '보내지 못했어요',
};

export function FeedbackSheet({ onClose, onSent }: { onClose: () => void; onSent: (text: string) => void }) {
  const s = useSession();
  const [note, setNote] = useState('');
  const [withShot, setWithShot] = useState(false);
  const [busy, setBusy] = useState(false);
  const [bad, setBad] = useState<string | null>(null);
  const shot = screenShot();
  const send = async () => {
    const text = note.trim();
    const pair = s.data.pair;
    if (!text || busy) return;
    if (!pair || s.tour) return setBad(DONE.signed_out);
    setBusy(true);
    const v = SaxNative?.appVersion?.();
    const appVersion = v?.version ? `${v.version}${v.build ? ` (${v.build})` : ''}` : 'unknown';
    const r = await sendFeedback(fetchJson, accountOrigin(), deviceAuthFor(pair.pairId, s.keys.deviceId, s.keys.vm), { appVersion, note: text, withShot }).catch((): FeedbackResult => 'failed');
    setBusy(false);
    if (r === 'sent') onSent(DONE.sent);
    else setBad(DONE[r]);
  };
  return (
    <Sheet
      title="의견 보내기"
      onClose={onClose}
      testID="feedback-sheet"
      footer={
        <Actions>
          <Button label="보내기" onPress={() => void send()} busy={busy} disabled={!note.trim()} testID="feedback-send" />
        </Actions>
      }
    >
      <NoteField value={note} onChange={setNote} label="의견" placeholder="불편한 점이나 바라는 점을 적어 주세요" maxLength={NOTE_MAX} testID="feedback-note" />
      {bad ? (
        <T v="sub" c="attention" testID="feedback-bad">
          {bad}
        </T>
      ) : null}
      {shot ? (
        <CheckRow
          label="보던 화면 같이 보내기"
          on={withShot}
          onChange={setWithShot}
          testID="feedback-shot"
          thumb={`data:image/jpeg;base64,${shot}`}
        />
      ) : null}
    </Sheet>
  );
}
