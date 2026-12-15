import type { AppData } from '../storage/state.ts';
import { bookOpen } from '../book.ts';
import { prefOpen } from '../prefs.ts';

export function carryToNewPc(d: AppData): AppData {
  return {
    ...d,
    pcCopy: undefined,
    book: d.book?.map((b) => (bookOpen(b) ? { ...b, sentAt: undefined, queuedAt: undefined } : b)),
    vatPref: prefOpen(d.vatPref) ? { ...d.vatPref, sentAt: undefined, queuedAt: undefined } : d.vatPref,
  };
}
