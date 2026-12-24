/** A calendar day in Phnom Penh as YYYY-MM-DD, `offsetDays` from the given
 *  moment. Cambodia is UTC+7 all year, so a fixed shift is exact. */
export function phnomPenhDate(at: Date, offsetDays = 0): string {
  return new Date(at.getTime() + 7 * 3_600_000 + offsetDays * 86_400_000).toISOString().slice(0, 10);
}
