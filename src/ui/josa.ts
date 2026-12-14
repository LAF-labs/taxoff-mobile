export function josa(word: string, withFinal: string, without: string): string {
  const c = word.trim().slice(-1).charCodeAt(0);
  const fin = c >= 0xac00 && c <= 0xd7a3 ? (c - 0xac00) % 28 : 0;
  return word + (fin !== 0 && !(withFinal === '으로' && fin === 8) ? withFinal : without);
}
