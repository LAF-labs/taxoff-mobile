import { Asset } from 'expo-asset';
import * as Sharing from 'expo-sharing';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { OutboxStore } from '@sax/remote';
import SaxNative from '../../modules/sax-native/src/SaxNativeModule';
import samplePdf from '../../assets/tour-sample.pdf';
import { fakeApprovalKey } from '../approvalKey';
import type { DocItem } from '../docs/box';
import type { DeviceKeys } from '../keyring';
import { kstDay } from '../kst';
import { vatDefaultOf } from '../prefs';
import { SessionContext, type Session } from '../session';
import type { AppData } from '../storage/state';
import { certDocByCode } from '@sax/chat-core';
import { TourChat } from './chat';
import { tourData, tourDocs } from './data';
import { canStep, finished, issuedCopy, received, step, toReceive } from './pc';

const STEP_MS = 900;
const NOT_REAL = '둘러보기라서 실제로 발급하지는 않았어요';

/** 받아서 버린다. 둘러보기에서 적은 것은 어디에도 남기지 않는다. */
const outbox: OutboxStore = {
  list: async () => [],
  put: async () => undefined,
  readPhoto: async () => new Uint8Array(),
  remove: async () => undefined,
};

async function openSample(it: DocItem): Promise<void> {
  const a = await Asset.fromModule(samplePdf).downloadAsync();
  const uri = a.localUri ?? a.uri;
  if (SaxNative?.previewFile) await SaxNative.previewFile(uri, it.name);
  else await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: it.name });
}

/** PC와 연결하지 않고 앱을 써 보는 자리. 모두 메모리에만 있고, 서버와 PC와 홈택스에 닿지 않는다. */
export function TourSession({ keys, initial, children }: { keys: DeviceKeys; initial: AppData; children: ReactNode }) {
  const [data, setData] = useState(() => tourData(initial.textSize));
  const [docs, setDocs] = useState(tourDocs);
  const ref = useRef(data);
  const [chat] = useState(() => new TourChat(() => ref.current.pcCopy!, () => vatDefaultOf(ref.current.vatPref, ref.current.pcCopy)));
  const [px] = useState(() => fakeApprovalKey('ios_se'));

  const [api] = useState(() => {
    const update = async (f: (d: AppData) => AppData) => {
      ref.current = f(ref.current);
      setData(ref.current);
    };
    return { update, sync: async () => undefined, refreshPending: async () => undefined };
  });

  useEffect(() => {
    if (!toReceive(data) && !data.cmds?.some((c) => canStep(c))) return;
    const t = setTimeout(() => {
      const d = received(ref.current);
      const before = d.cmds ?? [];
      const cmds = before.map((c) => (canStep(c) ? step(c, d.pcCopy!) : c));
      const ended = cmds.filter((c, i) => finished(c) && !finished(before[i]!));
      ref.current = { ...d, cmds, pcCopy: ended.reduce((copy, c) => issuedCopy(copy, c), d.pcCopy!) };
      setData(ref.current);
      if (!ended.length) return;
      setDocs((x) => [...ended.map((c) => ({ docId: c.cmdId, name: c.cert ? c.cpName : `${c.cpName} 세금계산서`, docType: c.cert ? certDocByCode(c.cert.playbookId)!.docType : 'tax_invoice', issuedOn: kstDay(), expiresOn: null, bytes: 0, sha256: '' })), ...x]);
      void chat.keep(ended.map((c) => ({ kind: 'note', id: `tour-${c.cmdId}`, at: Date.now(), text: NOT_REAL })));
    }, STEP_MS);
    return () => clearTimeout(t);
  }, [data, chat]);

  const value = useMemo<Session>(
    () => ({ keys, data, outbox, chat, px, tour: { docs, openDoc: openSample }, pending: { receipts: 0, cash: 0 }, pc: 'online', syncing: false, ...api }),
    [keys, data, docs, chat, px, api],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}
