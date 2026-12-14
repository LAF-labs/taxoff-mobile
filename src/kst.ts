const KST_OFFSET_MS = 9 * 3_600_000;
const DAY_MS = 86_400_000;

export const kstDay = (ms = Date.now()): string => new Date(ms + KST_OFFSET_MS).toISOString().slice(0, 10);

export const kstDayNumber = (ms: number): number => Math.floor((ms + KST_OFFSET_MS) / DAY_MS);

export const kstParts = (ms: number): Date => new Date(ms + KST_OFFSET_MS);
