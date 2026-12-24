import "server-only";

/**
 * PUBLIC_METRICS: the public page /books/[slug]/metrics (docs/CONTENT-METRICS.md).
 *
 * OFF unless the value is exactly `on`, in every environment. Off means that
 * the page answers 404 and that neither the book page nor the admin links to
 * it. Read on each request: CI builds the image without this variable.
 */
export function publicMetricsEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.PUBLIC_METRICS?.trim().toLowerCase() === "on";
}
