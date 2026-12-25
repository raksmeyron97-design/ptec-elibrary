import { dateTimeFormat } from "@/components/admin/dashboard/formatters";

const OPTIONS = { day: "numeric", month: "short", year: "numeric" } as const;
// Day first, as the other book pages write it; the dashboard's is month first.
const ENGLISH = new Intl.DateTimeFormat("en-GB", { ...OPTIONS, timeZone: "Asia/Phnom_Penh" });

/** "17 Dec 2026" / "17 ធ្នូ 2026", the same on the server and in the browser. */
export function bookDate(iso: string | null | undefined, locale: string): string | null {
  if (!iso) return null;
  const value = new Date(iso);
  if (Number.isNaN(value.getTime())) return null;
  return locale === "km" ? dateTimeFormat("km", OPTIONS).format(value) : ENGLISH.format(value);
}
