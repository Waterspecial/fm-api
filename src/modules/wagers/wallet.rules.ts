// Credit amounts. Credits have no cash value and can't be bought or cashed out.
export const SIGNUP_GRANT = 1000;
export const WEEKLY_TOPUP = 100;
export const TOPUP_BELOW = 1000;

/** "2026-W52": the key that allows one top-up a week. */
export function isoWeek(date: Date): string {
  const d = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
  // The Thursday of this week decides which year the week belongs to.
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((d.getTime() - yearStart) / 86_400_000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}
