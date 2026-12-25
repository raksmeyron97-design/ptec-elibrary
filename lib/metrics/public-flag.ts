import "server-only";

/**
 * PUBLIC_METRICS: the public pages <record>/metrics of books, theses,
 * journal articles and journals (docs/CONTENT-METRICS.md).
 *
 * OFF unless the value is exactly `on`, in every environment. Off means that
 * the pages answer 404 and that neither the record pages nor the admin link
 * to them. Read on each request: CI builds the image without this variable.
 */
export function publicMetricsEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.PUBLIC_METRICS?.trim().toLowerCase() === "on";
}
