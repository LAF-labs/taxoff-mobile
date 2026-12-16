import { bigWon } from '@sax/remote';
import { kstDay } from './kst.ts';

export interface PayableSummary {
  unpaidCount: number;
  unpaidTotal: number;
  unconfirmedCount?: number;
  unconfirmedTotal?: number;
  overdueCount: number;
  overdueTotal: number;
  dueSoonCount: number;
  dueSoonTotal: number;
  reviewCount: number;
}

const NB = ' ';
const comma = (n: number) => Math.trunc(n).toLocaleString('ko-KR');

export function shortWon(n: number): string {
  const sign = n < 0 ? '−' : '';
  const a = Math.abs(Math.trunc(n));
  if (a < 100_000_000) return `${sign}${comma(a)}원`;
  const eok = Math.floor(a / 100_000_000);
  const man = Math.floor((a % 100_000_000) / 10_000);
  return `${sign}${comma(eok)}억${man ? `${NB}${comma(man)}만원` : '원'}`;
}

export const exactWon = bigWon;

export function md(day: string): string {
  const [, m, d] = day.split('-').map(Number) as [number, number, number];
  return `${m}월${NB}${d}일`;
}

export function fullDay(day: string): string {
  const y = Number(day.slice(0, 4));
  return y === Number(kstDay().slice(0, 4)) ? md(day) : `${y}년${NB}${md(day)}`;
}
