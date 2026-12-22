const VOWEL_KEYS: Record<string, string> = { ᅪ: 'ᅩᅡ', ᅫ: 'ᅩᅢ', ᅬ: 'ᅩᅵ', ᅯ: 'ᅮᅥ', ᅰ: 'ᅮᅦ', ᅱ: 'ᅮᅵ', ᅴ: 'ᅳᅵ' };
const FINAL_KEYS = 'ㄱ ㄲ ㄱㅅ ㄴ ㄴㅈ ㄴㅎ ㄷ ㄹ ㄹㄱ ㄹㅁ ㄹㅂ ㄹㅅ ㄹㅌ ㄹㅍ ㄹㅎ ㅁ ㅂ ㅂㅅ ㅅ ㅆ ㅇ ㅈ ㅊ ㅋ ㅌ ㅍ ㅎ'.split(' ').map((k) => k.normalize('NFKD'));
/** 두벌식으로 친 순서. 조합 중인 끝 글자('ㄱ', '온겨')도 이어질 이름의 앞부분이 된다. */
const typedKeys = (s: string) => s.normalize('NFKD').replace(/[\u1161-\u1175\u11a8-\u11c2]/g, (c) => (c < '\u11a8' ? (VOWEL_KEYS[c] ?? c) : FINAL_KEYS[c.charCodeAt(0) - 0x11a8]!));

/** PC 찾기(taxoff shell-lists.js findIn)와 같은 규칙: 글자 그대로 있는 것이 먼저, 없으면 자판으로 친 순서로 찾는다. */
export function findIn<X>(list: readonly X[], q: string, words: (x: X) => ReadonlyArray<string | null | undefined>): X[] {
  const t = q.trim().toLowerCase();
  if (!t) return [...list];
  const hits = (key: (s: string) => string) => list.filter((x) => words(x).some((w) => !!w && key(w.toLowerCase()).includes(key(t))));
  const same = hits((w) => w);
  return same.length ? same : hits(typedKeys);
}
