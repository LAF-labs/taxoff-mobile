import { p256 } from '@noble/curves/nist.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { b64, concat, ecdsaDerToRaw, fromB64, pxAttestChallenge, utf8, validPxPub, type PxHw } from '../vendor/sax-remote/src/index.ts';
import type { AttestState } from './approval';

export const PX_USER_AUTH = { ios: 'biometryCurrentSet', android: 'BIOMETRIC_STRONG' } as const;

export interface ApprovalKey {
  readonly attestState: AttestState;
  sign(ctx: string, bytes: Uint8Array): Promise<{ sigAlg: 'p256'; sig: string } | null>;
}

export function fakeApprovalKey(attestState: AttestState, opts: { cancel?: boolean } = {}): ApprovalKey {
  const sk = p256.utils.randomSecretKey();
  return {
    attestState,
    async sign(ctx, bytes) {
      if (attestState === 'none') throw new Error('approval_key.none');
      if (opts.cancel) return null;
      const sig = p256.sign(sha256(concat(utf8(ctx), bytes)), sk, { prehash: false });
      return { sigAlg: 'p256', sig: b64(sig) };
    },
  };
}

export const PX_TAG = 'com.lafco.tex.px.v1';
const PX_PROMPT = '세금계산서 발급 승인';

export interface PxNative {
  pxPublic(tag: string): Promise<string | null>;
  pxCreate(tag: string, challengeB64?: string): Promise<string>;
  pxSign(tag: string, dataB64: string, prompt: string): Promise<string | null>;
  pxDelete(tag: string): Promise<void>;
  /** 키 증명 인증서 체인(DER base64, 키 인증서가 맨 앞). Android만. */
  pxAttest?(tag: string): Promise<string[]>;
}

export interface PxDevice extends ApprovalKey {
  readonly hw: PxHw;
  ensure(): Promise<Uint8Array | null>;
  attest?(): Promise<string[]>;
}

const pubOf = (s: string | null): Uint8Array | null => {
  if (!s) return null;
  try {
    const pub = fromB64(s);
    return validPxPub(pub) ? pub : null;
  } catch {
    return null;
  }
};

/** androidDeviceId를 주면 Android 키다: 이 연결 기기에 묶어 만들고 증명 체인을 함께 낸다(tex ADR-107). */
export function deviceApprovalKey(native: Partial<PxNative> | null | undefined, androidDeviceId?: string): PxDevice | null {
  if (!native?.pxPublic || !native.pxCreate || !native.pxSign || !native.pxDelete) return null;
  const n = native as PxNative;
  if (androidDeviceId && !n.pxAttest) return null;
  const tag = androidDeviceId ? `${PX_TAG}.${androidDeviceId}` : PX_TAG;
  const create = () => (androidDeviceId ? n.pxCreate(tag, b64(pxAttestChallenge(androidDeviceId))) : n.pxCreate(tag));
  return {
    hw: androidDeviceId ? 'android_tee' : 'ios_se',
    attestState: androidDeviceId ? 'hw' : 'ios_se',
    ...(androidDeviceId ? { attest: () => n.pxAttest!(tag) } : {}),
    async ensure() {
      try {
        return pubOf((await n.pxPublic(tag)) ?? (await create()));
      } catch {
        return null;
      }
    },
    async sign(ctx, bytes) {
      let der: string | null;
      try {
        der = await n.pxSign(tag, b64(concat(utf8(ctx), bytes)), PX_PROMPT);
      } catch (e) {
        if (/px_missing|px_sign_failed:-(25293|25300)$/.test(String((e as Error)?.message ?? e))) await n.pxDelete(tag).catch(() => undefined);
        return null;
      }
      if (der === null) return null;
      const raw = ecdsaDerToRaw(fromB64(der));
      return raw ? { sigAlg: 'p256', sig: b64(raw) } : null;
    },
  };
}
