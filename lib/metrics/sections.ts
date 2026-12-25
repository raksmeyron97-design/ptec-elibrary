/** The sections of a metrics page, in order. Client-safe: tabs use it too. */
export const METRIC_SECTIONS = ["views", "reading", "places", "readers", "related", "how"] as const;
export type MetricSection = (typeof METRIC_SECTIONS)[number];
/** `articles` exists on a journal's page only. */
export const metricSectionId = (section: MetricSection | "articles") => `metrics-${section}`;
