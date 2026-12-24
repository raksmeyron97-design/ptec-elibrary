/** The sections of a metrics page, in order. Client-safe: tabs use it too. */
export const METRIC_SECTIONS = ["views", "reading", "places", "readers", "related", "how"] as const;
export type MetricSection = (typeof METRIC_SECTIONS)[number];
export const metricSectionId = (section: MetricSection) => `metrics-${section}`;
