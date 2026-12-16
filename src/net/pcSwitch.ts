import type { AppData } from '../storage/state.ts';
import { bookOpen } from '../book.ts';
import { prefOpen } from '../prefs.ts';
import { settled, type PhoneCmd } from '../phoneCmd.ts';

const answeredApprove = (c: PhoneCmd): boolean => !!c.answer?.sentAt && c.answer.decision === 'approve';
const reachedOldPc = (c: PhoneCmd): boolean => (!!c.sentAt || !!c.queuedAt) && c.ack !== 'rejected';

function endWithOldPc(c: PhoneCmd): PhoneCmd[] {
  if (settled(c)) return [c];
  if (c.fromPc) return answeredApprove(c) ? [{ ...c, pcSwitched: true }] : [];
  return reachedOldPc(c) ? [{ ...c, pcSwitched: true }] : [c];
}

export function carryToNewPc(d: AppData): AppData {
  return {
    ...d,
    pcCopy: undefined,
    cmds: d.cmds?.flatMap(endWithOldPc),
    book: d.book?.map((b) => (bookOpen(b) ? { ...b, sentAt: undefined, queuedAt: undefined } : b)),
    vatPref: prefOpen(d.vatPref) ? { ...d.vatPref, sentAt: undefined, queuedAt: undefined } : d.vatPref,
  };
}
