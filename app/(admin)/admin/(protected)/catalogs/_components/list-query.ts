import type { createServiceClient } from "@/lib/supabase/server";
import type { CatalogBook } from "@/lib/catalog";
import { CATALOG_LANGUAGES } from "@/lib/catalog-import";

export const PAGE_SIZE = 20;

/** The figures under "Needs attention" that open the list on just those books. */
export const NEEDS = ["nocopy", "copies", "meta", "nolang"] as const;
export type Need = (typeof NEEDS)[number];

export type CatalogListParams = {
  q?: string;
  page?: string;
  sort?: string; // newest | oldest | title | author | category | ddc | available
  cat?: string;
  dept?: string;
  status?: string; // active | deleted | ""
  cover?: string; // has | missing | ""
  need?: string; // one of NEEDS | ""
};

export type BookWithCopies = CatalogBook & {
  catalog_copies: { status: string | null; shelf_location: string | null; holding_library: string | null }[];
};

export type CatalogFilters = {
  q: string;
  cat: string;
  dept: string;
  status: string;
  cover: string;
  sort: string;
  need: Need | "";
};

export function readFilters(sp: CatalogListParams): CatalogFilters {
  return {
    q: (sp.q ?? "").trim(),
    cat: sp.cat ?? "",
    dept: sp.dept ?? "",
    status: sp.status ?? "",
    cover: sp.cover ?? "",
    sort: sp.sort ?? "newest",
    need: (NEEDS as readonly string[]).includes(sp.need ?? "") ? (sp.need as Need) : "",
  };
}

/** One page of the list: search, filter, sort and paginate, all in the database. */
export async function loadCatalogPage(
  supabase: ReturnType<typeof createServiceClient>,
  f: CatalogFilters,
  page: number,
): Promise<{ books: BookWithCopies[]; count: number }> {
  const from = (page - 1) * PAGE_SIZE;

  // A second, inner embed keeps the books that have such a copy; the first one
  // still brings all of a book's copies.
  const columns = "*, catalog_copies(status, shelf_location, holding_library)";
  let query =
    f.need === "copies"
      ? supabase
          .from("catalog_books")
          .select(`${columns}, bad:catalog_copies!inner(id)`, { count: "exact" })
          .in("bad.status", ["damaged", "lost", "missing", "in_repair"])
      : supabase.from("catalog_books").select(columns, { count: "exact" });

  if (f.q) {
    // `.or()` is comma-separated, so strip chars that would break the filter string.
    const safe = f.q.replace(/[,()]/g, " ").trim();
    query = query.or(
      ["title", "author", "isbn", "category", "department", "ddc", "shelf_location", "accession_number"]
        .map((column) => `${column}.ilike.%${safe}%`)
        .join(","),
    );
  }
  if (f.cat) query = query.eq("category", f.cat);
  if (f.dept) query = query.eq("department", f.dept);
  if (f.status === "active") query = query.eq("is_active", true);
  if (f.status === "deleted") query = query.eq("is_active", false);
  if (f.cover === "has") query = query.not("cover_url", "is", null);
  if (f.cover === "missing") query = query.is("cover_url", null);
  if (f.need === "nocopy") query = query.eq("copies_total", 0);
  if (f.need === "meta") query = query.or("isbn.is.null,year.is.null,category.is.null");
  if (f.need === "nolang") query = query.or(`language.is.null,language.not.in.(${CATALOG_LANGUAGES.join(",")})`);

  switch (f.sort) {
    case "oldest":
      query = query.order("created_at", { ascending: true });
      break;
    case "title":
      query = query.order("title", { ascending: true });
      break;
    case "author":
      query = query.order("author", { ascending: true });
      break;
    case "category":
      query = query.order("category", { ascending: true, nullsFirst: false }).order("title", { ascending: true });
      break;
    case "ddc":
      query = query.order("ddc", { ascending: true, nullsFirst: false }).order("title", { ascending: true });
      break;
    case "available":
      query = query.order("copies_available", { ascending: false });
      break;
    default:
      query = query.order("created_at", { ascending: false });
  }

  // Stable tie-breaker, then paginate.
  const { data, count, error } = await query.order("id", { ascending: true }).range(from, from + PAGE_SIZE - 1);
  if (error) console.error("[admin/catalogs] list read failed:", error.message);
  return { books: (data ?? []) as unknown as BookWithCopies[], count: count ?? 0 };
}
