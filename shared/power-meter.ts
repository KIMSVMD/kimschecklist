// 전력량 settings shared by the browser and the server (no DB imports here, so the
// browser bundle stays small).

// Stores that see the 전력량 tab on 새 점검 등록. Add a branch name here to open it to that store.
export const POWER_METER_BRANCHES = ['강서'];

// Today's date in Korea time as 'YYYY-MM-DD' (the server runs in UTC).
export function koreaToday(now: Date = new Date()): string {
  return new Date(now.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

// Fixed meter names per store, in input order. A store listed here gets exactly these meters
// (no + / delete on the store screen); other stores number their meters (1번, 2번 …) and can add more.
export const POWER_METER_NAMES: Record<string, string[]> = {
  '강서': [
    'B1 B EPS LE',
    'B1 B EPS LN',
    'B1 B EPS RN',
    'B1 B EPS UPS-B',
    'B1 C EPS LE',
    'B1 C EPS LN',
    'B1 C EPS RN',
    'B1 C EPS CPK-B1-M 수산',
    'B1 C EPS CPK-B1-M 정육',
    'B1 D EPS LE',
    'B1 D EPS LN',
    'B1 D EPS RN',
    'B1 남측 공조실 AH-B1-B',
    'B1 남측 공조실 냉장6호',
    'B2 냉동기계실 냉동 Main Control PNL',
    'B2 냉동기계실 냉장 Main Control PNL',
  ],
};

// Display name of meter i (0-based) for a store.
export function meterName(branch: string, i: number): string {
  return POWER_METER_NAMES[branch]?.[i] ?? `${i + 1}번 계량기`;
}

// 배율: actual kWh = the number on the meter × this. Meters not listed here are ×1.
// Readings are stored as shown on the meter; the multiplier is applied only when calculating.
export const POWER_METER_MULTIPLIERS: Record<string, Record<string, number>> = {
  '강서': {
    'B1 B EPS LE': 30,
    'B1 B EPS UPS-B': 30,
  },
};

export function meterMultiplier(branch: string, i: number): number {
  return POWER_METER_MULTIPLIERS[branch]?.[meterName(branch, i)] ?? 1;
}

// 예상 금액 단가 (원/kWh) — an estimate only, not the real tariff.
export const POWER_PRICE_PER_KWH = 200;
