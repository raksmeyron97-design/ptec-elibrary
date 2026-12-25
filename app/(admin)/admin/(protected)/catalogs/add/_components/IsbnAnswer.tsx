"use client";
// What the lookup of an ISBN brought back: what each source said, the records
// already here, and the books to choose from.

import Link from "next/link";
import { useTranslations } from "next-intl";
import { BTN_PRIMARY, BTN_SECONDARY } from "@/components/admin/kit/form";
import type { IsbnLookupResponse } from "../../isbn-actions";
import type { IsbnCandidate } from "@/lib/isbn/types";
import CatalogCover from "../../_components/CatalogCover";
import CandidateCover from "../../_components/record/CandidateCover";

type Ok = Extract<IsbnLookupResponse, { status: "ok" }>;

export default function IsbnAnswer({
  answer,
  onUse,
  onManual,
  onLookUpAnyway,
}: {
  answer: Ok;
  onUse: (c: IsbnCandidate) => void;
  onManual: (isbn?: string) => void;
  onLookUpAnyway: () => void;
}) {
  const t = useTranslations("adminCatalog.isbn");
  return (
    <>
      <Sources answer={answer} />

      {answer.koha.status === "error" && <p className="af-note af-note--wait mt-5">{t("koha.error", { message: answer.koha.message })}</p>}
      {answer.koha.status === "checked" && answer.koha.matches.length > 0 && (
        <div className="af-note af-note--wait mt-5">
          <p className="af-note-title">{t("koha.found", { count: answer.koha.matches.length })}</p>
          <ul>
            {answer.koha.matches.map((m) => (
              <li key={m.biblioId}>#{m.biblioId} {m.title}{m.author ? ` · ${m.author}` : ""}</li>
            ))}
          </ul>
        </div>
      )}

      {answer.local.length > 0 && (
        <section aria-labelledby="isbn-local" className="ccf-part">
          <h2 id="isbn-local" className="af-h">{t("localTitle")}</h2>
          <p className="af-sub">{t("localBody")}</p>
          <ul className="af-rows mt-5">
            {answer.local.map((r) => (
              <li key={r.id} className="ccf-found">
                <CatalogCover coverUrl={r.coverUrl ?? null} seed={r.id} category={r.category} />
                <div>
                  <p className="adm-title">{r.title}</p>
                  {r.author && <p>{r.author}</p>}
                  <p className="adm-meta">{t("copiesCount", { count: r.copiesTotal })}</p>
                  {!r.isActive && <p className="adm-word adm-word--bad">{t("unlisted")}</p>}
                </div>
                <div className="ccf-acts">
                  <Link href={`/admin/catalogs/edit/${r.id}`} className={BTN_SECONDARY}>{t("openRecord")}</Link>
                  <Link href={`/admin/catalogs/edit/${r.id}?tab=copies`} className={BTN_PRIMARY}>{t("addCopies")}</Link>
                </div>
              </li>
            ))}
          </ul>
          {!answer.lookedUp && (
            <button type="button" className="adm-link mt-4" onClick={onLookUpAnyway}>{t("lookUpAnyway")}</button>
          )}
        </section>
      )}

      {answer.lookedUp && answer.candidates.length > 0 && (
        <section aria-labelledby="isbn-results" className="ccf-part">
          <h2 id="isbn-results" className="af-h">{t("resultsTitle", { count: answer.candidates.length })}</h2>
          <p className="af-sub">{t("resultsHint")}</p>
          <ul className="af-rows mt-5">
            {answer.candidates.map((c) => (
              <Candidate key={`${c.provider}:${c.providerRecordId}`} c={c} onUse={() => onUse(c)} />
            ))}
          </ul>
        </section>
      )}

      {answer.lookedUp && answer.candidates.length === 0 && (
        <section className="ccf-part">
          <h2 className="af-h">{t("noResultsTitle")}</h2>
          <p className="af-sub">{t("noResultsBody")}</p>
          <button type="button" className={`${BTN_PRIMARY} mt-4`} onClick={() => onManual(answer.isbn13)}>{t("manual")}</button>
        </section>
      )}
    </>
  );
}

function Sources({ answer }: { answer: Ok }) {
  const t = useTranslations("adminCatalog.isbn");
  const ts = useTranslations("adminCatalog.isbnFetch.step");
  const { koha, local } = answer;
  const said = (n: number) => (n ? t("outcome.found", { count: n, cached: "false" }) : t("outcome.not_found", { cached: "false" }));
  const rows: { key: string; name: string; tone: string; text: string }[] = [
    { key: "catalog", name: ts("name.catalog"), tone: local.length ? "warn" : "skipped", text: said(local.length) },
    koha.status === "not_connected" ? { key: "koha", name: "Koha", tone: "skipped", text: ts("kohaNotConnected") }
      : koha.status === "error" ? { key: "koha", name: "Koha", tone: "warn", text: ts("kohaError") }
      : { key: "koha", name: "Koha", tone: koha.matches.length ? "warn" : "skipped", text: said(koha.matches.length) },
    ...answer.outcomes.map((o) => ({
      key: o.provider,
      name: t(`provider.${o.provider}`),
      tone: o.status === "found" ? "done" : o.status === "error" ? "warn" : "skipped",
      text:
        o.status === "found" ? t("outcome.found", { count: o.count, cached: String(o.cached) })
        : o.status === "not_found" ? t("outcome.not_found", { cached: String(o.cached) })
        : o.status === "skipped" ? t("outcome.skipped")
        : t(`outcomeError.${o.kind}`),
    })),
  ];
  return (
    <ul className="ccf-sources ccf-sources--wide" aria-label={t("sources")}>
      {rows.map((row) => (
        <li key={row.key} data-tone={row.tone}>
          <span>{row.name}</span> <span>{row.text}</span>
        </li>
      ))}
    </ul>
  );
}

function Candidate({ c, onUse }: { c: IsbnCandidate; onUse: () => void }) {
  const t = useTranslations("adminCatalog.isbn");
  const meta = [c.publisher, c.year, c.pageCount ? t("pages", { count: c.pageCount }) : null, c.edition].filter(Boolean).join(" · ");
  return (
    <li className="ccf-found">
      <CandidateCover source={c.coverSource} title={c.title} alt={t("coverAlt", { title: c.title })} />
      <div>
        <p className="adm-title">{c.subtitle ? `${c.title}: ${c.subtitle}` : c.title}</p>
        <p>{c.authors.length ? c.authors.join("; ") : <span className="ccf-quiet">{t("noAuthor")}</span>}</p>
        {meta && <p className="adm-meta">{meta}</p>}
        <p className="adm-meta">ISBN {c.isbn13}{c.isbn10 ? ` · ${c.isbn10}` : ""} · {t(`provider.${c.provider}`)}</p>
        {(c.subjects.length > 0 || c.description) && (
          <details className="ccf-more">
            <summary>{t("details")}</summary>
            {c.subjects.length > 0 && <p><b>{t("subjects")}:</b> {c.subjects.join(", ")}</p>}
            {c.description && <p>{c.description}</p>}
          </details>
        )}
      </div>
      <button type="button" className={BTN_PRIMARY} onClick={onUse}>{t("use")}</button>
    </li>
  );
}
