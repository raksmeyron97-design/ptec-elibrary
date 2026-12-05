// lib/db/missing-column.ts
//
// "This database does not have that column" — the shape a not-yet-applied
// migration takes, from Postgres (42703, undefined_column) or from PostgREST's
// schema cache (PGRST204). Pure, so a fallback ladder can ask it from anywhere.
//
// The ONLY error a select may fall back on by dropping a policy column. Any
// other error says nothing about the column, and retrying without it would
// read a restricted row as unrestricted on a bad moment (0187).

export function isMissingColumn(error: { code?: string } | null | undefined): boolean {
  return !!error && (error.code === "42703" || error.code === "PGRST204");
}
