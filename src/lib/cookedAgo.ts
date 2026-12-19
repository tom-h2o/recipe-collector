/**
 * Cooked history (migration 0097): days and how they are said.
 *
 * A day is the date on the person's own clock, `YYYY-MM-DD`: cooking at 23:30
 * is that day, which `toISOString()` (UTC) would make the next one.
 */
export function localDay(offsetDays = 0, now: Date = new Date()): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offsetDays);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}
