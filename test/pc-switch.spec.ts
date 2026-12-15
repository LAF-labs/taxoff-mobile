import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { describe, it } from 'node:test';

const VENDOR: Record<string, string> = {
  '@sax/remote': '../vendor/sax-remote/src/index.ts',
  '@sax/redaction': '../vendor/sax-redaction/src/index.ts',
  '@sax/chat-core': '../vendor/sax-chat-core/src/index.ts',
};
registerHooks({
  resolve(spec, ctx, next) {
    const to = VENDOR[spec];
    return to ? next(new URL(to, import.meta.url).href, ctx) : next(spec, ctx);
  },
});

const { carryToNewPc } = await import('../src/net/pcSwitch.ts');
const { bookToQueue } = await import('../src/book.ts');
const { prefToQueue } = await import('../src/prefs.ts');
type Data = import('../src/storage/state.ts').AppData;

const DAY = 86_400_000;
const base: Data = { v: 1, pair: null, ikTs: 0, lastSeenPc: null, cash: [], recent: [], queueSeq: 0, qbundleSeq: 0 };

describe('PC를 바꿀 때', () => {
  it('옛 PC로 보냈지만 답을 못 받은 거래처 고치기와 부가세 기본값은 새 PC로 다시 보낸다', () => {
    const now = Date.now();
    const data: Data = {
      ...base,
      book: [
        { cmdId: 'b1', save: { bizNo: '211-09-87654', name: '가나식자재' }, createdAt: now - 1000, sentAt: now - 900 },
        { cmdId: 'b2', save: { bizNo: '123-45-67890', name: '한빛' }, createdAt: now - 1000, queuedAt: now - 800 },
        { cmdId: 'b3', save: { bizNo: '111-22-33333', name: '다온' }, createdAt: now - 1000, sentAt: now - 900, ref: 'cp_9', savedAt: now - 800 },
      ],
      vatPref: { cmdId: 'v1', vat: 'included', createdAt: now - 1000, sentAt: now - 900 },
    };
    assert.deepEqual(bookToQueue(data.book!, DAY, now).map((b) => b.cmdId), []);
    assert.equal(prefToQueue(data.vatPref, DAY, now), null);
    const next = carryToNewPc(data);
    assert.deepEqual(bookToQueue(next.book!, DAY, now).map((b) => b.cmdId), ['b1', 'b2']);
    assert.equal(prefToQueue(next.vatPref, DAY, now)?.cmdId, 'v1');
    assert.equal(next.book![2]!.savedAt, now - 800);
  });

  it('옛 PC의 사본은 새 PC 것이 올 때까지 쓰지 않는다', () => {
    const copy = { asOf: 1, counterparties: [], ownerDesktopDeviceId: 'old' } as unknown as Data['pcCopy'];
    assert.equal(carryToNewPc({ ...base, pcCopy: copy }).pcCopy, undefined);
  });
});
