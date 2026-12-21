// 전력량 settings shared by the browser and the server (no DB imports here, so the
// browser bundle stays small).

// Stores that see the 전력량 tab on 새 점검 등록. Add a branch name here to open it to that store.
export const POWER_METER_BRANCHES = ['강서'];

// Today's date in Korea time as 'YYYY-MM-DD' (the server runs in UTC).
export function koreaToday(now: Date = new Date()): string {
  return new Date(now.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
