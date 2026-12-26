"use client";

// Save, on a search result. Two kinds of saving exist and this keeps both:
//   • a thesis or an article is kept in THIS BROWSER (the shared
//     BookmarkButton, lib/theses|publications/local-bookmarks.ts);
//   • an e-book is kept on the reader's ACCOUNT (saved_books), so a signed-out
//     reader is sent to sign in and brought back to this search.
// Print books, learning paths and news have nowhere to be saved to, so they
// get no button rather than one that goes nowhere.

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Bookmark } from "lucide-react";
import { useTranslations } from "next-intl";
import { getSavedBookIds, toggleSaveBook } from "@/app/actions/saved-books";
import BookmarkButton from "@/components/ui/detail/BookmarkButton";
import { useSession } from "@/components/providers/SessionProvider";
import type { SearchResult } from "@/app/api/search/native/route";

type SavedBooks = {
  /** `null` until the reader's saved books are known; a toggle waits for that. */
  saved: ReadonlySet<string> | null;
  /** `null` while /api/me has not answered: nobody is sent to sign in on a guess. */
  signedIn: boolean | null;
  toggle: (result: SearchResult) => void;
};

const SavedBooksContext = createContext<SavedBooks>({ saved: null, signedIn: null, toggle: () => {} });

/** One lookup for the list on screen, shared by its rows and the preview. */
export function SavedBooksProvider({ results, children }: { results: SearchResult[] | null; children: ReactNode }) {
  const { user, loading } = useSession();
  const userId = user?.id ?? null;
  const [saved, setSaved] = useState<ReadonlySet<string> | null>(null);
  const ids = useMemo(() => (results ?? []).filter((r) => r.type === "book").map((r) => r.id).join(","), [results]);

  useEffect(() => {
    if (!userId || !ids) return;
    let stale = false;
    getSavedBookIds(ids.split(","))
      .then((found) => { if (!stale) setSaved(new Set(found)); })
      .catch(() => {});
    return () => { stale = true; };
  }, [userId, ids]);

  const toggle = useCallback((result: SearchResult) => {
    const mark = (on: boolean) =>
      setSaved((previous) => {
        const next = new Set(previous);
        if (on) next.add(result.id);
        else next.delete(result.id);
        return next;
      });
    const was = saved?.has(result.id) ?? false;
    mark(!was);
    toggleSaveBook(result.id, result.ref).then((answer) => mark(answer.saved), () => mark(was));
  }, [saved]);

  const value = useMemo(() => ({ saved, signedIn: loading ? null : userId !== null, toggle }), [saved, loading, userId, toggle]);
  return <SavedBooksContext.Provider value={value}>{children}</SavedBooksContext.Provider>;
}

export default function SaveResult({
  result,
  labelled = false,
  className,
  onSave,
}: {
  result: SearchResult;
  /** Show the word beside the icon (the preview); otherwise icon only (a row). */
  labelled?: boolean;
  className: string;
  onSave: () => void;
}) {
  const t = useTranslations("search");
  const { saved, signedIn, toggle } = useContext(SavedBooksContext);

  if (result.type === "research" || result.type === "publication") {
    return (
      <span className="contents" onClickCapture={onSave}>
        <BookmarkButton
          id={result.id}
          contentType={result.type === "research" ? "thesis" : "publication"}
          plain
          motion
          label={labelled ? { saved: t("actionSaved"), unsaved: t("actionSave") } : undefined}
          iconLabel={{ save: t("actionSave"), remove: t("actionUnsave") }}
          className={className}
        />
      </span>
    );
  }
  if (result.type !== "book") return null;

  const isSaved = saved?.has(result.id) ?? false;
  return (
    <button
      type="button"
      aria-pressed={isSaved}
      aria-label={labelled ? undefined : isSaved ? t("actionUnsave") : t("actionSave")}
      title={labelled ? undefined : t("actionSave")}
      disabled={signedIn === null || (signedIn && saved === null)}
      onClick={() => {
        onSave();
        if (signedIn) toggle(result);
        else window.location.assign(`/auth/login?callbackUrl=${encodeURIComponent(window.location.pathname + window.location.search)}`);
      }}
      className={className}
    >
      <Bookmark aria-hidden="true" className={isSaved ? "sr-saved" : ""} />
      {labelled && (isSaved ? t("actionSaved") : t("actionSave"))}
    </button>
  );
}
