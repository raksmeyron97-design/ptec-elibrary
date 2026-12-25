import type { GeneratedCopy } from "@/lib/catalog";

/** A place in Koha's own shelving-location list. */
export type ShelfOption = { code: string; label: string };

/**
 * The record comes from Koha. `writes` (Phase 6, KOHA_WRITE_ITEMS=on): its
 * copies are created and edited here and written to Koha first. Without it
 * they are added in Koha (Phase 5); the actions enforce the same either way.
 */
export type KohaOwned = { biblioId: number; addItemUrl: string | null; writes?: boolean; locations?: ShelfOption[] | null };

/** A new copy that is not saved yet. */
export type PendingRow = GeneratedCopy & { clientId: string };
