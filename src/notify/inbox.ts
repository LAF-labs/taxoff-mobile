import type { CopyNotice, PhoneCopyBody } from '@sax/remote';
import { kstDay } from '../kst';

export type { CopyNotice };
export type NoticeKind = CopyNotice['kind'];

export const NOTICE_TITLE: Record<NoticeKind, string> = {
  invoice: '세금계산서',
  doc: '서류',
  recv: '받을 돈',
  deposit: '입금 확인',
  bank: '통장',
};

export const NOTICE_KINDS = Object.keys(NOTICE_TITLE) as NoticeKind[];

const keyOf = (n: CopyNotice) => `${n.id}|${n.text}`;

export function shownNotices(list: readonly CopyNotice[] | undefined, gone: readonly string[] | undefined, off: readonly NoticeKind[] | undefined): CopyNotice[] {
  const g = new Set(gone ?? []);
  const o = new Set(off ?? []);
  return (list ?? []).filter((n) => !g.has(keyOf(n)) && !o.has(n.kind)).sort((a, b) => b.at - a.at);
}

export function dismiss(list: readonly CopyNotice[] | undefined, gone: readonly string[] | undefined, n: CopyNotice | null): string[] {
  const now = new Set((list ?? []).map(keyOf));
  const kept = (gone ?? []).filter((k) => now.has(k));
  return n ? [...kept, keyOf(n)] : [...now];
}

export function whenLabel(at: number, now: number): string {
  const min = Math.floor((now - at) / 60_000);
  if (min < 1) return '방금';
  if (min < 60) return `${min}분 전`;
  if (kstDay(at) === kstDay(now)) return `${Math.floor(min / 60)}시간 전`;
  if (kstDay(at) === kstDay(now - 86_400_000)) return '어제';
  const [, m, d] = kstDay(at).split('-').map(Number);
  return `${m}월 ${d}일`;
}

export const noticesOf = (copy: PhoneCopyBody | null | undefined): CopyNotice[] => copy?.notices ?? [];

export const unreadNotices = (copy: PhoneCopyBody | null | undefined, gone: readonly string[] | undefined, off: readonly NoticeKind[] | undefined, seenAt: number | undefined): number =>
  shownNotices(noticesOf(copy), gone, off).filter((n) => n.at > (seenAt ?? 0)).length;
