import { queueTabParam, type QueueTab } from "@/lib/review/queues";

/**
 * The address of one view of the queue. Without `page` it is page 1: a new tab,
 * status or page size never keeps a page number that belonged to another list.
 *
 * "All submitted" is written out as ?tab=pending. The bare address opens the
 * reviewer's own queue when they have one, so it cannot stand for that tab.
 */
export function queueHref(opts: { tab: QueueTab; status?: string; size?: string; page?: number }): string {
  const params = new URLSearchParams({ tab: queueTabParam(opts.tab) ?? "pending" });
  if (opts.status && opts.status !== "all") params.set("status", opts.status);
  if (opts.size) params.set("size", opts.size);
  if (opts.page && opts.page > 1) params.set("page", String(opts.page));
  return `/admin/review?${params}`;
}
