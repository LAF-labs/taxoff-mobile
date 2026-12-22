import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { outLine } from '../src/net/pcWhy.ts';
import { actionFor } from '../src/queue.ts';
import { cmdsToQueue, jobOf, type PhoneCmd } from '../src/phoneCmd.ts';

const NOW = Date.UTC(2026, 10, 23, 3);
const cmd = (o: Partial<PhoneCmd> = {}): PhoneCmd => ({ cmdId: `c${Math.random()}`, req: { counterpartyRef: 'cp', supply: 1000, tax: 100, item: '물품', day: '2026-11-23' }, cpName: 'A상사', total: 1100, createdAt: NOW, ...o });

describe('PC가 꺼져 있을 때 맡긴 발급을 큐로', () => {
  it('PC에 닿지 않았고 큐에도 없는 것만 넣는다', () => {
    const fresh = cmd();
    const sent = cmd({ sentAt: NOW });
    const acked = cmd({ ack: 'accepted' });
    const queued = cmd({ queuedAt: NOW - 1000 });
    const old = cmd({ queuedAt: NOW - 25 * 3_600_000 });
    assert.deepEqual(cmdsToQueue([fresh, sent, acked, queued, old], 86_400_000, NOW).map((c) => c.cmdId), [fresh.cmdId, old.cmdId]);
  });
});

describe('맡긴 일이 어디까지 갔는지', () => {
  const line = (pc: string, o: Partial<PhoneCmd>) => outLine(pc, jobOf(cmd({ createdAt: Date.now(), req: { ...cmd().req, day: '2999-01-01' }, ...o })).out!).text;
  it('PC에 닿은 것이 아니면 보냈다고 하지 않는다', () => {
    assert.equal(line('online', {}), 'PC로 보내는 중');
    assert.equal(line('offline', {}), '아직 못 보냈어요. 연결되면 바로 보내요');
    assert.equal(line('offline', { queueTriedAt: 1 }), '아직 못 보냈어요. 연결되면 바로 보내요');
    assert.equal(line('queued', { queuedAt: 1 }), '맡겼어요. PC가 켜지면 바로 발급해요');
    assert.equal(line('offline', { sentAt: 1 }), 'PC 답을 기다리는 중');
    assert.equal(line('relink', {}), '다시 연결하면 바로 발급해요');
    assert.equal(jobOf(cmd({ sentAt: 1, ack: 'accepted', runId: 'r' })).out, undefined);
  });
  it('큐에 넣다가 답을 못 받은 일은 취소하지 못하고, 같은 번호로 다시 넣는다', () => {
    const c = cmd({ createdAt: Date.now(), queueTriedAt: 1 });
    assert.equal(actionFor(jobOf(c), 'entrusted'), null);
    assert.equal(actionFor(jobOf(cmd({ createdAt: Date.now() })), 'entrusted')?.key, 'cancel');
    assert.deepEqual(cmdsToQueue([c], 86_400_000).map((x) => x.cmdId), [c.cmdId]);
  });
});
