import { useState } from 'react';
import { certChoices, certDocByCode, certPickText, PORTAL_NAME, CERT_PICK_KEYS, CERT_PICK_LABEL, type CertPickKey, type PhoneCertDraft } from '@sax/chat-core';
import { Actions, Card, Kv, KvRow } from '../ui/card';
import { Button, Notice } from '../ui/kit';
import { PickRows, Sheet } from '../ui/sheet';

type Props = { cert: PhoneCertDraft; onChange: (c: PhoneCertDraft) => void; onIssue?: (c: PhoneCertDraft) => Promise<boolean>; sent?: boolean };

/** 홈택스 증명서 발급 카드(ADR-074 결정 3, 캔버스 "폰에서 증명서 시키기"): 사용 용도, 제출처, 주민번호 공개를 고르고 [발급하기]. 승인은 없다. */
export function CertCard({ cert, onChange, onIssue, sent }: Props) {
  const def = certDocByCode(cert.code);
  const [open, setOpen] = useState<CertPickKey | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!def) return null;
  const choices = certChoices(def);
  const live = !!onIssue && !sent;
  const keys = CERT_PICK_KEYS.filter((k) => choices[k] && cert.inputs[k] !== undefined);
  const issue = async () => {
    if (!onIssue || busy) return;
    setBusy(true);
    setFailed(false);
    const ok = await onIssue(cert);
    setBusy(false);
    setFailed(!ok);
  };
  return (
    <Card kind="doc" title={def.label} testID="cert-card">
      <Kv>
        {def.portal !== 'hometax' && <KvRow label="발급처" value={PORTAL_NAME[def.portal]} testID="cert-portal" />}
        {keys.map((k) => (
          <KvRow key={k} label={CERT_PICK_LABEL[k]} value={certPickText(k, cert.inputs[k]!)} onPress={live ? () => setOpen(k) : undefined} testID={`cert-pick-${k}`} />
        ))}
      </Kv>
      {failed && <Notice testID="cert-failed">폰에 저장하지 못해 맡기지 않았어요. 다시 눌러 주세요</Notice>}
      {live && (
        <Actions>
          <Button label="발급하기" onPress={() => void issue()} busy={busy} testID="cert-issue" />
        </Actions>
      )}
      {open && live && (
        <Sheet title={CERT_PICK_LABEL[open]} height="fit" onClose={() => setOpen(null)} testID="cert-pick-sheet">
          <PickRows<string>
            groups={[{ items: (choices[open] ?? []).map((v) => ({ value: v, label: certPickText(open, v) })) }]}
            value={cert.inputs[open] ?? null}
            onPick={(v) => {
              setOpen(null);
              if (v !== cert.inputs[open]) onChange({ ...cert, inputs: { ...cert.inputs, [open]: v } });
            }}
            testID="cert-pick-row"
          />
        </Sheet>
      )}
    </Card>
  );
}
