"use server";
// What the copies popup needs for one book, read when it opens. The same copies
// and the same Koha facts as the record editor's "Copies" tab (edit/[id]/load-record.ts).

import { requirePermission } from "@/lib/auth/requireAdmin";
import { kohaOwnsLinkedRecords, kohaStaffLinksFor, kohaWritesItems, readKohaLocations } from "@/lib/koha/catalog-writes";
import { fetchCopiesForBook, type CatalogCopy } from "../../copy-actions";
import type { KohaOwned } from "./types";

export type CopiesPopupData = { ok: true; copies: CatalogCopy[]; kohaOwned?: KohaOwned } | { ok: false };

export async function loadCopiesPopup(bookId: string): Promise<CopiesPopupData> {
  const { supabase } = await requirePermission("catalog", "read");
  const { data, error } = await supabase.from("catalog_books").select("*").eq("id", bookId).maybeSingle();
  if (error || !data) return { ok: false };
  try {
    const biblioId: number | null = data.koha_biblio_id ?? null;
    const [copies, locations] = await Promise.all([
      fetchCopiesForBook(bookId),
      biblioId !== null && kohaWritesItems() ? readKohaLocations() : null,
    ]);
    if (biblioId === null || !kohaOwnsLinkedRecords()) return { ok: true, copies };
    return {
      ok: true,
      copies,
      kohaOwned: { biblioId, addItemUrl: kohaStaffLinksFor(biblioId)?.addItem ?? null, writes: kohaWritesItems(), locations },
    };
  } catch (e) {
    console.error("[admin/catalogs] copies popup read failed:", e instanceof Error ? e.message : e);
    return { ok: false };
  }
}
