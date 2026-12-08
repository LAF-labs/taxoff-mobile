
/** 이메일은 ADR-080 앞에 연결한 폰에만 있다. 없으면 계정 줄을 내지 않는다. */
export function identityLines(i: { accountEmail: string | null; desktopName: string | null }): { account: string | null; pc: string } {
  return { account: i.accountEmail, pc: i.desktopName ?? '알려 준 이름 없음' };
}
