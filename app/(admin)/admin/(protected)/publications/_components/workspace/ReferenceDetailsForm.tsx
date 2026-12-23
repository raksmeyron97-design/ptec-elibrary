"use client";

// One reference. `text` is what the public page prints; the parts live in
// `meta` and can write `text` on request, never by themselves.

import { useId, useState } from "react";
import { useTranslations } from "next-intl";

import { Field } from "@/components/admin/kit/form";
import SearchableSelect from "@/components/ui/search/SearchableSelect";
import type { PublicationReference } from "@/lib/publications";
import {
  formatReadableReference,
  hasStructuredReferenceContent,
  type ReferenceAuthor,
  type ReferenceType,
  type StructuredReferenceMetadata,
} from "@/lib/publications/reference-metadata";
import { Fold, PAIR } from "../../../journals/_components/FormParts";
import { MUTED, SECONDARY } from "../../../journals/_components/styles";
import { TextField } from "./parts";

const TYPES = ["journal-article", "book", "book-chapter", "thesis-dissertation", "conference-paper", "website", "other"] as const satisfies readonly ReferenceType[];
const IN_A_CONTAINER = ["journal-article", "book-chapter", "conference-paper", "website"] as const;

function authorLine(author: ReferenceAuthor): string {
  if (typeof author === "string") return author;
  if (author.literal) return author.literal;
  if (author.family && author.given) return `${author.family}, ${author.given}`;
  return author.family ?? author.given ?? "";
}

function parseAuthorLines(value: string): ReferenceAuthor[] {
  return value
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 50);
}

export default function ReferenceDetailsForm({
  reference,
  onPatch,
}: {
  reference: PublicationReference;
  onPatch: (patch: Partial<PublicationReference>) => void;
}) {
  const t = useTranslations("adminArticles.form.text.ref");
  const tj = useTranslations("adminJournals");
  const id = `ref${useId().replace(/:/g, "")}`;
  const meta: StructuredReferenceMetadata = reference.meta ?? { type: "other" };
  const { type } = meta;
  // As typed: the stored list drops blank lines, and a field that dropped them
  // would not let a second author be started.
  const [authors, setAuthors] = useState(() => (meta.authors ?? []).map(authorLine).filter(Boolean).join("\n"));

  const patchMeta = (patch: Record<string, unknown>) => onPatch({ meta: { ...meta, ...patch } as StructuredReferenceMetadata });
  /** The reference's own DOI and address, and the copy among its parts, stay the same. */
  const patchIdentifier = (key: "doi" | "url", value: string) =>
    onPatch({ [key]: value.trim() || undefined, meta: { ...meta, [key]: value.trim() || undefined } as StructuredReferenceMetadata });

  const formatted = formatReadableReference({ ...meta, doi: reference.doi ?? meta.doi, url: reference.url ?? meta.url });
  const canFormat = hasStructuredReferenceContent(meta) && formatted !== reference.text;

  const part = (key: string, label: string, wide = false) => (
    <TextField
      label={label}
      value={String((meta as unknown as Record<string, unknown>)[key] ?? "")}
      onChange={(v) => patchMeta({ [key]: v })}
      className={wide ? "@lg:col-span-2" : undefined}
    />
  );
  const choice = (key: "type" | "thesisKind", label: string, value: string, options: { value: string; label: string }[]) => (
    <Field label={label} htmlFor={`${id}-${key}`}>
      <SearchableSelect
        menuClassName="adm-menu"
        id={`${id}-${key}`}
        name={`${id}-${key}`}
        options={options}
        value={value}
        onChange={(v) => patchMeta({ [key]: v })}
        ariaLabel={`${label}: ${options.find((o) => o.value === value)?.label ?? ""}`}
        chevron="down"
        searchPlaceholder={tj("searchOptions")}
        searchLabel={tj("searchIn", { field: label })}
        noResultsText={tj("noOptions")}
      />
    </Field>
  );
  const container = IN_A_CONTAINER.find((c) => c === type);

  return (
    <div className="@container space-y-5">
      <TextField id={`${id}-text`} label={t("text")} value={reference.text} onChange={(v) => onPatch({ text: v })} rows={3} />
      <div className={PAIR}>
        <TextField label="DOI" value={reference.doi ?? ""} onChange={(v) => patchIdentifier("doi", v)} />
        <TextField label={t("url")} value={reference.url ?? ""} onChange={(v) => patchIdentifier("url", v)} />
      </div>
      <Fold title={t("parts")} hint={t("partsHint")}>
        <div className={PAIR}>
          {choice("type", t("type"), type, TYPES.map((v) => ({ value: v, label: t(`types.${v}`) })))}
          {part("year", t("year"))}
          <TextField
            label={t("authors")}
            hint={t("authorsHint")}
            rows={3}
            value={authors}
            onChange={(v) => {
              setAuthors(v);
              patchMeta({ authors: parseAuthorLines(v) });
            }}
            className="@lg:col-span-2"
          />
          {part("organization", t("organization"), true)}
          {part("title", t("title"), true)}
          {container && part("containerTitle", t(`container.${container}`), true)}
          {(type === "journal-article" || type === "conference-paper") && (
            <>
              {part("volume", t("volume"))}
              {part("issue", t("issue"))}
            </>
          )}
          {type !== "website" && (
            <>
              {part("pageStart", t("pageStart"))}
              {part("pageEnd", t("pageEnd"))}
            </>
          )}
          {type === "journal-article" && part("articleNumber", t("articleNumber"))}
          {type === "book" && part("edition", t("edition"))}
          {type !== "website" && type !== "thesis-dissertation" && part("publisher", t("publisher"))}
          {type === "thesis-dissertation" && (
            <>
              {choice("thesisKind", t("thesisKind"), meta.thesisKind ?? "thesis", [
                { value: "thesis", label: t("thesis") },
                { value: "dissertation", label: t("dissertation") },
              ])}
              {part("institution", t("institution"))}
            </>
          )}
          {type === "conference-paper" && part("conferenceName", t("conferenceName"), true)}
          {type === "website" && part("accessedDate", t("accessedDate"))}
        </div>
        <button type="button" className={SECONDARY} disabled={!canFormat} onClick={() => onPatch({ text: formatted })}>
          {t("format")}
        </button>
        {meta.originalText && meta.originalText !== reference.text && (
          <div>
            <p className="text-sm font-medium text-text-body">{t("original")}</p>
            <p className={MUTED}>{meta.originalText}</p>
          </div>
        )}
      </Fold>
    </div>
  );
}
