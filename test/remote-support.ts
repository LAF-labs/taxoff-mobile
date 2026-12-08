import {
  DesktopPairing, MemoryRelay, MobilePairing, VD_PURPOSES, VM_PURPOSES, ed25519Keygen, sha256Hash, softNoiseStatic,
  softSigner, toHex, uuid4, x25519Keygen, type DesktopKeys, type PhoneKeys,
} from '../vendor/sax-remote/src/index.ts';

const RELAY = 'relay.sax.test';
export const TEST_ACCOUNT_ID = '0b3f6a52-7c1d-4e8a-9f20-5d6c7b8a9e01';

interface MockDesktop {
  keys: DesktopKeys;
  deviceId: string;
}

function mockDesktop(): MockDesktop {
  const s = x25519Keygen();
  const vd = ed25519Keygen();
  const kv = x25519Keygen();
  const keys: DesktopKeys = {
    noise: softNoiseStatic(s.secretKey),
    vd: softSigner(vd.secretKey, VD_PURPOSES),
    kvPublic: () => kv.publicKey,
  };
  return { keys, deviceId: uuid4() };
}
interface MockPhone {
  keys: PhoneKeys;
  vm: ReturnType<typeof softSigner>;
}

export function mockPhone(name = '사장님 폰'): MockPhone {
  const s = x25519Keygen();
  const vm = ed25519Keygen();
  const km = x25519Keygen();
  return {
    keys: { noise: softNoiseStatic(s.secretKey), vmPub: vm.publicKey, kmPub: km.publicKey, deviceId: uuid4(), name, platform: 'ios' },
    vm: softSigner(vm.secretKey, VM_PURPOSES),
  };
}

interface PairWorld {
  relay: MemoryRelay;
  desk: MockDesktop;
  phone: MockPhone;
  pc: DesktopPairing;
  mob: MobilePairing;
  enrolled: Enrolled[];
}

interface Enrolled {
  deviceId: string;
  roomId: Uint8Array;
  phoneState: string;
}

export async function pairWorld(o: {
  relay?: MemoryRelay; desk?: MockDesktop; phone?: MockPhone; enrollFails?: boolean; now?: () => number; desktopName?: string;
} = {}): Promise<PairWorld> {
  const relay = o.relay ?? new MemoryRelay();
  relay.tokenHash = (t) => toHex(sha256Hash(t));
  const desk = o.desk ?? mockDesktop();
  const phone = o.phone ?? mockPhone();
  const enrolled: Enrolled[] = [];
  let mob: MobilePairing | null = null;
  const pc = new DesktopPairing({
    keys: desk.keys, deviceId: desk.deviceId, accountId: TEST_ACCOUNT_ID, relayHost: RELAY, now: o.now,
    enrollPhone: async (p) => {
      if (o.enrollFails) throw new Error('relay.room_unavailable');
      enrolled.push({ deviceId: p.deviceId, roomId: p.roomId, phoneState: mob?.state ?? 'none' });
    },
    registerMailbox: async (id, r, w) => relay.registerMailbox(id, toHex(sha256Hash(r)), toHex(sha256Hash(w))),
    desktopName: o.desktopName,
  });
  mob = new MobilePairing({
    keys: phone.keys, relayAllowlist: [RELAY], now: o.now,
    pairOkTimeoutMs: 5000,
  });
  return { relay, desk, phone, pc, mob, enrolled };
}

export async function pairOnce(w: PairWorld) {
  const { qr } = w.pc.offer();
  const pcLink = await w.relay.joinRoom(w.pc.roomId, 'desktop');
  const pcRun = w.pc.run(pcLink);
  if (!w.mob.scan(qr)) throw new Error(`scan failed: ${w.mob.failure}`);
  const phLink = await w.relay.joinRoom(w.mob.roomId, 'mobile');
  const phRun = w.mob.run(phLink);
  await pcRun;
  await until(() => w.mob.state === 'show_sas' || w.mob.state === 'failed');
  if (w.pc.state !== 'awaiting_sas') throw new Error(`pc state ${w.pc.state}`);
  const r = await w.pc.submitSas(w.mob.sas!);
  if (!r.ok) throw new Error('sas rejected');
  const m = await phRun;
  if (!m) throw new Error(`phone failed: ${w.mob.failure}`);
  return { pc: r.result, phone: m };
}

async function until(f: () => boolean, ms = 3000): Promise<void> {
  const t0 = Date.now();
  while (!f()) {
    if (Date.now() - t0 > ms) throw new Error('until: timeout');
    await new Promise((r) => setTimeout(r, 2));
  }
}
