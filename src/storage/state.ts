import type { Thumb } from '../capture/thumb';
import type { PhoneCmd } from '../phoneCmd';
import type { BookCmd } from '../book';
import type { VatPref } from '../prefs';
import type { CachedPhoneCopy } from '../net/pcCopy';
import type { PcWhy } from '../net/pcWhy';
import type { PxState } from '../net/pxLive';
import type { NotifyPrefs } from '../notify/events';
import type { NoticeKind } from '../notify/inbox';
import type { TextSize } from '../theme';
import { File } from 'expo-file-system';
import { fromUtf8, utf8, xOpen, xSeal } from '@sax/remote';
import { currentEpoch, inflight, liveKey, sameEpoch } from '../inflight';
import { ROOT, writeProtected } from './files';

const AD = utf8('SAX-mobile-state-v1');
const FILE = new File(ROOT, 'state.bin');
const SPARE = new File(ROOT, 'state.new');

export interface PairState {
  pairId: string;
  desktopStatic: string;
  desktopVd: string;
  desktopDeviceId: string;
  kvPub: string;
  mbxId: string;
  tokRead: string;
  tokWrite: string;
  mbxEpoch: number;
  relayHost: string;
  pairedAt: number;
  /** PC가 알리고 첫 기기 토큰과 GET /v1/devices로 확인한 계정(ADR-080 결정 4). ADR-080 앞에 연결한 폰은 없다. */
  accountId?: string;
  /** ADR-080 앞에 연결한 폰만 갖는다. 새 연결은 이메일을 받지 않는다. */
  accountEmail?: string;
  desktopName?: string | null;
}

export interface CashRecord {
  day: string;
  amount: number;
  msgId: string;
  state: 'pending' | 'queued' | 'sent';
}

export interface RecentRecord {
  msgId: string;
  kind: 'receipt' | 'tax_invoice' | 'invoice';
  title: string;
  amount: number | null;
  at: number;
  state: 'pending' | 'queued' | 'sent';
  thumb?: Thumb;
}

export interface SimpleId {
  provider: string;
  name: string;
  birth: string;
  phone: string;
  carrier?: string;
}

export interface AppData {
  v: 1;
  pair: PairState | null;
  ikTs: number;
  lastSeenPc: number | null;
  cash: CashRecord[];
  recent: RecentRecord[];
  queueSeq: number;
  qbundleSeq: number;
  pcCopy?: CachedPhoneCopy | null;
  cmds?: PhoneCmd[];
  /** 폰에서 넣거나 고친 거래처. PC가 받아 사본에 실을 때까지 둔다(tex ADR-066). */
  book?: BookCmd[];
  vatPref?: VatPref;
  pcLog?: PcWhy[];
  px?: PxState;
  notify?: NotifyPrefs;
  pushHash?: string | null;
  pushAsked?: boolean;
  simpleId?: SimpleId | null;
  /** 대화 글을 AI 회사에 보내도 된다고 한 때. 설정에서 끄면 지운다. */
  aiConsentAt?: number;
  textSize?: TextSize;
  /** 마지막으로 [계속 쓰기]를 물은 무료 끝 시각. 끝난 뒤에 물었으면 'null'이다. */
  freeAsked?: string;
  inboxSeenAt?: number;
  /** 알림함에서 지운 알림(id|글). PC 사본에서 사라진 것은 다음 지우기 때 덜어 낸다. */
  inboxGone?: string[];
  noticeOff?: NoticeKind[];
  /** 설정 > 알림 스위치 밑 글: 종류마다 마지막으로 받은 알림. */
  noticeLast?: Partial<Record<NoticeKind | 'gate' | 'end', string>>;
}

export const emptyData = (): AppData => ({ v: 1, pair: null, ikTs: 0, lastSeenPc: null, cash: [], recent: [], queueSeq: 0, qbundleSeq: 0 });

async function openFile(f: File, fileKey: Uint8Array): Promise<AppData> {
  const box = await f.bytes();
  const d = JSON.parse(fromUtf8(xOpen(fileKey, box, AD))) as AppData;
  if (d.v !== 1) return emptyData();
  if (d.pcCopy?.ownerDesktopDeviceId && d.pcCopy.ownerDesktopDeviceId !== d.pair?.desktopDeviceId) delete d.pcCopy;
  // ADR-070: 예전 문서함용 계정 공유 열쇠는 더 이상 받지 않으니 남은 것을 지운다.
  delete (d as { share?: unknown }).share;
  delete (d as { inbox?: unknown }).inbox;
  // ADR-080: AIK 서명 기기 목록과 기기 인증서는 서버 기기 목록으로 바뀌었다.
  delete (d as { deviceList?: unknown }).deviceList;
  delete (d as { seenListVersion?: unknown }).seenListVersion;
  if (d.pair) for (const k of ['aikPub', 'cert', 'certNotAfter']) delete (d.pair as unknown as Record<string, unknown>)[k];
  return { ...emptyData(), ...d };
}

export async function loadData(fileKey: Uint8Array): Promise<AppData> {
  if (!FILE.exists && !SPARE.exists) return emptyData();
  try {
    if (!FILE.exists) throw new Error('state: main missing');
    return await openFile(FILE, fileKey);
  } catch (e) {
    if (!SPARE.exists) throw e;
    return openFile(SPARE, fileKey);
  }
}

let writing: Promise<void> = Promise.resolve();
export function saveData(fileKey: Uint8Array, d: AppData): Promise<void> {
  const e = currentEpoch();
  const box = xSeal(liveKey(fileKey), utf8(JSON.stringify(d)), AD);
  const mine = inflight(() =>
    writing
      .catch(() => undefined)
      .then(async () => {
        sameEpoch(e);
        await writeProtected(SPARE, box);
        sameEpoch(e);
        return writeProtected(FILE, box);
      }),
  );
  writing = mine.catch(() => undefined);
  return mine;
}
