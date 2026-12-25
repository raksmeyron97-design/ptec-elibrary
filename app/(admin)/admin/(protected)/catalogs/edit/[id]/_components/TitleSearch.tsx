"use client";
// "No ISBN at hand? Search Open Library by title and author" — for a book
// whose ISBN the librarian does not have (docs/CATALOG-REVIEW.md, Slice 7; PTEC
// decision: no AI, no OCR). A result only SUGGESTS AN ISBN: "Use this ISBN" puts
// it in the field, and the details still come through Fetch by ISBN, with its
// exact-identity and title-mismatch checks. Nothing here fills another field.

import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import { Search } from "lucide-react";
import { ButtonBusy, BTN_SECONDARY, INPUT_CLASS, LABEL_CLASS } from "@/components/admin/kit/form";
import { searchOpenLibraryByTitle, type TitleSearchResponse } from "../../../isbn-actions";

export default function TitleSearch({
  readTitle,
  readAuthor,
  onUseIsbn,
  disabled,
  defaultOpen = false,
  initialTitle = "",
  initialAuthor = "",
}: {
  readTitle: () => string;
  readAuthor: () => string;
  onUseIsbn: (isbn13: string) => void;
  disabled?: boolean;
  /** Open on arrival — the Khmer review queue, where ISBNs are rarest. */
  defaultOpen?: boolean;
  /** The record's saved title and author: what a panel open on arrival starts from. */
  initialTitle?: string;
  initialAuthor?: string;
}) {
  const t = useTranslations("adminCatalog.titleSearch");
  const ti = useTranslations("adminCatalog.isbn");
  const id = useId();
  const [open, setOpen] = useState(defaultOpen);
  const [title, setTitle] = useState(defaultOpen ? initialTitle : "");
  const [author, setAuthor] = useState(defaultOpen ? initialAuthor : "");
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<TitleSearchResponse | null>(null);

  function toggle() {
    if (!open) {
      // Start from the record as it stands in the form; the librarian may shorten either.
      setTitle(readTitle());
      setAuthor(readAuthor());
    }
    setOpen(!open);
  }

  async function run() {
    if (busy || title.trim().length < 2) return;
    setBusy(true);
    setAnswer(null);
    try {
      setAnswer(await searchOpenLibraryByTitle(title, author || null));
    } catch {
      setAnswer({ status: "error", kind: "unreachable" });
    } finally {
      setBusy(false);
    }
  }

  // Enter searches; it never saves the form around it.
  function enterSearches(e: React.KeyboardEvent) {
    if (e.key !== "Enter") return;
    e.preventDefault();
    void run();
  }

  return (
    <div>
      <button type="button" onClick={toggle} aria-expanded={open} aria-controls={open ? `${id}-panel` : undefined} className="adm-link text-start">
        <Search aria-hidden="true" />
        {t("toggle")}
      </button>

      {open && (
        <div id={`${id}-panel`} className="ccf-tool">
          <p className="adm-meta">{t("hint")}</p>
          <div className="ccf-search">
            <div>
              <label className={LABEL_CLASS} htmlFor={`${id}-title`}>{t("title")}</label>
              <input
                id={`${id}-title`}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onKeyDown={enterSearches}
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label className={LABEL_CLASS} htmlFor={`${id}-author`}>{t("author")}</label>
              <input
                id={`${id}-author`}
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                onKeyDown={enterSearches}
                className={INPUT_CLASS}
              />
            </div>
            <button type="button" onClick={() => void run()} disabled={disabled || busy || title.trim().length < 2} className={BTN_SECONDARY}>
              {busy ? <ButtonBusy label={t("searching")} /> : t("search")}
            </button>
          </div>

          <div aria-live="polite">
            {answer?.status === "invalid" && <p className="af-note af-note--wait">{t("tooShort")}</p>}
            {answer?.status === "rate_limited" && <p className="af-note af-note--wait">{ti("err.rate_limited")}</p>}
            {answer?.status === "error" && <p className="af-note af-note--wait">{t("failed", { reason: ti(`outcomeError.${answer.kind}`) })}</p>}
            {answer?.status === "ok" && answer.results.length === 0 && (
              <div className="af-note">
                <p className="af-note-title">{t("noResultTitle")}</p>
                <p>{t("noResultBody")}</p>
              </div>
            )}
            {answer?.status === "ok" && answer.results.length > 0 && (
              <ul className="af-rows">
                {answer.results.map((r) => (
                  <li key={r.key}>
                    <p className="adm-title">{r.subtitle ? `${r.title}: ${r.subtitle}` : r.title}</p>
                    <p className="adm-meta">
                      {[r.authors.join(", "), r.year, r.publishers[0], r.languages.join("/")].filter(Boolean).join(" · ") || "—"}
                    </p>
                    {r.isbn13s.length ? (
                      <div className="ccf-links">
                        {r.isbn13s.map((isbn) => (
                          <button key={isbn} type="button" onClick={() => onUseIsbn(isbn)} className="adm-link">
                            {t("useIsbn", { isbn })}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <p className="adm-meta">{t("noIsbn")}</p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
