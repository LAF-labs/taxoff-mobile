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
const { cmdsToQueue, issueRequest, jobOf, settled } = await import('../src/phoneCmd.ts');
const { actionFor, isClosedJob } = await import('../src/queue.ts');
type Data = import('../src/storage/state.ts').AppData;
type Cmd = import('../src/phoneCmd.ts').PhoneCmd;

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

  it('옛 PC에 이미 보낸 발급은 결과를 못 받는 일로 끝내 치울 수 있게 하고, 아직 안 보낸 발급은 새 PC로 간다', () => {
    const t0 = Date.now() - 3_600_000;
    const mk = (cmdId: string, o: Partial<Cmd> = {}): Cmd => ({
      cmdId,
      req: issueRequest({ target: { counterpartyRef: 'cp_old' }, supply: 1000, item: 'a', now: t0 }),
      cpName: '가나',
      total: 1100,
      createdAt: t0,
      ...o,
    });
    const running = mk('A', { sentAt: t0 + 1000, ack: 'accepted', runId: 'r1', phase: 'issue' });
    const queued = mk('B', { queuedAt: t0 + 1000 });
    const unsent = mk('C');
    const done = mk('D', { sentAt: t0 + 1000, ack: 'accepted', runId: 'r2', phase: 'done', result: { approvalNo: '1' } as Cmd['result'] });
    const fromPcAsked = mk('E', { fromPc: true, phase: 'approve' });
    const fromPcApproved = mk('F', { fromPc: true, phase: 'approve', answer: { reqId: 'q', stepId: 's', decision: 'approve', actionHash: 'h', sig: 'g', exp: t0 + 1e6, sentAt: t0 + 5 } });
    const before = [running, queued, unsent, done];
    assert.deepEqual(before.map((c) => jobOf(c, t0 + 2000).state), ['running', 'entrusted', 'entrusted', 'done']);
    assert.equal(settled(running, t0 + 30 * 86_400_000), false);

    const next = carryToNewPc({ ...base, cmds: [running, queued, unsent, done, fromPcAsked, fromPcApproved] }).cmds!;
    assert.deepEqual(next.map((c) => c.cmdId), ['A', 'B', 'C', 'D', 'F']);
    const byId = Object.fromEntries(next.map((c) => [c.cmdId, c]));
    for (const id of ['A', 'B', 'F']) {
      const job = jobOf(byId[id]!);
      assert.equal(job.state, 'verify', id);
      assert.deepEqual(actionFor(job, job.state), { key: 'dismiss', label: '치우기' }, id);
      assert.equal(isClosedJob(job, job.state), false, id);
      assert.equal(settled(byId[id]!), true, id);
    }
    assert.deepEqual(cmdsToQueue(next, DAY).map((c) => c.cmdId), ['C']);
    assert.equal(jobOf(byId.C!).state, 'entrusted');
    assert.equal(byId.D!.pcSwitched, undefined);
  });
});
