"use client";

import { useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Bold, Italic, Redo2, Subscript, Superscript, Undo2 } from "lucide-react";

import AcademicText from "@/components/ui/publications/AcademicText";
import SearchableSelect from "@/components/ui/search/SearchableSelect";
import type { PublicationReference } from "@/lib/publications";
import { countCitationsByReference, removeCitationTokensForReference } from "@/lib/publications/citations";
import { detectKhmerFieldLanguageMismatch } from "@/lib/publications/reference-metadata";
import { PAIR } from "../../../journals/_components/FormParts";
import { MUTED, SECONDARY } from "../../../journals/_components/styles";
import ManuscriptEditor, { type ManuscriptEditorHandle } from "./ManuscriptEditor";
import ReferencesEditor from "./ReferencesEditor";
import { ICON_BUTTON, PartHead, Quiet } from "./parts";
import { SOURCE_ID, renumber, type EditorLocale } from "./shared";

const LOCALES = ["en", "km"] as const;
const FORMATS = [
  { key: "bold", mark: ["**", "**"], Icon: Bold },
  { key: "italic", mark: ["*", "*"], Icon: Italic },
  { key: "sub", mark: ["<sub>", "</sub>"], Icon: Subscript },
  { key: "sup", mark: ["<sup>", "</sup>"], Icon: Superscript },
] as const;
const INSERT_ID = "insert-citation";

/** The two abstracts side by side, one set of buttons for both, and the references they cite. */
export default function TextTab({
  abstracts,
  onChangeAbstract,
  references,
  onChangeReferences,
  preview,
  onPreview,
}: {
  abstracts: Record<EditorLocale, string>;
  onChangeAbstract: (locale: EditorLocale, text: string) => void;
  references: PublicationReference[];
  onChangeReferences: (references: PublicationReference[]) => void;
  /** Held by the form: a link to an abstract has to leave the preview first. */
  preview: boolean;
  onPreview: (on: boolean) => void;
}) {
  const t = useTranslations("adminArticles.form.text");
  const tf = useTranslations("adminArticles.form");
  const tj = useTranslations("adminJournals");
  const editors = useRef<Record<EditorLocale, ManuscriptEditorHandle | null>>({ en: null, km: null });
  /** The toolbar acts on the editor that last held the caret. */
  const [current, setCurrent] = useState<EditorLocale>("en");
  const [announcement, setAnnouncement] = useState("");

  const counts = useMemo(
    () => countCitationsByReference(LOCALES.map((l) => ({ id: SOURCE_ID[l], text: abstracts[l] })), references),
    [abstracts, references],
  );
  const kmMismatch = useMemo(() => detectKhmerFieldLanguageMismatch(abstracts.km), [abstracts.km]);
  const languageName = tf(current === "en" ? "langEn" : "langKm");
  const nameOf = (l: EditorLocale) => (l === "en" ? tj("english") : tj("khmer"));

  function remove(id: string) {
    for (const l of LOCALES) onChangeAbstract(l, removeCitationTokensForReference(abstracts[l], id, references));
    onChangeReferences(renumber(references.filter((r) => r.id !== id)));
  }

  const history = (command: "undo" | "redo", Icon: typeof Undo2) => (
    <button
      type="button"
      className={ICON_BUTTON}
      aria-label={t(command)}
      title={t(command)}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => editors.current[current]?.history(command)}
    >
      <Icon className="h-4 w-4" aria-hidden="true" />
    </button>
  );

  return (
    <>
      <section className="px-5 py-6">
        <PartHead title={t("abstract")} hint={t("abstractHint")}>
          <button type="button" className={SECONDARY} onClick={() => onPreview(!preview)}>
            {preview ? t("write") : t("preview")}
          </button>
        </PartHead>
        <div className={`@container mt-4`}>
          <div className={PAIR}>
            {LOCALES.map((l) => (
              <div key={l} className="min-w-0">
                <div className="mb-1.5 flex items-baseline justify-between gap-2">
                  <label htmlFor={`pf-field-${SOURCE_ID[l]}`} className="text-sm font-medium text-text-body">
                    {t("abstract")}
                    <span className="sr-only" lang={l}>
                      {" "}
                      ({nameOf(l)})
                    </span>
                  </label>
                  <span className="text-[13px] text-text-muted" lang={l} aria-hidden="true">
                    {nameOf(l)}
                  </span>
                </div>
                {/* Hidden, not removed, so undo still works after a look at the preview. */}
                <div hidden={preview}>
                  <ManuscriptEditor
                    ref={(handle) => {
                      editors.current[l] = handle;
                    }}
                    locale={l}
                    value={abstracts[l]}
                    onChange={(text) => onChangeAbstract(l, text)}
                    references={references}
                    id={`pf-field-${SOURCE_ID[l]}`}
                    name={l === "km" ? "abstract_km" : "abstract"}
                    heightClass="h-80"
                    describedBy={l === "km" && kmMismatch ? "abstract-km-mismatch" : undefined}
                    onFocus={() => setCurrent(l)}
                    onRequestCitation={() => document.getElementById(INSERT_ID)?.focus()}
                  />
                </div>
                {preview && (
                  <div lang={l} className="min-h-40 rounded-lg border border-divider bg-paper px-4 py-3 text-[15px] leading-7 text-text-body">
                    {abstracts[l].trim() ? (
                      <AcademicText
                        text={abstracts[l]}
                        references={references}
                        sourceId={`preview-${l}`}
                        linkCitations={false}
                        paragraphClassName="mt-3 first:mt-0"
                        citationLabel={(n) => t("previewRef", { n })}
                        missingCitationLabel={(key) => t("previewMissing", { key })}
                      />
                    ) : (
                      <p className="text-text-muted">{t("previewEmpty")}</p>
                    )}
                  </div>
                )}
                {l === "km" && kmMismatch && (
                  <p id="abstract-km-mismatch" className="mt-1.5 text-[13px] leading-6 text-warning-text [&:lang(km)]:leading-[1.75]">
                    {t("kmMismatch")}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>

        {!preview && (
          <Quiet className="mt-4">
            <div role="group" aria-label={t("toolbar")} aria-describedby="abstract-toolbar-hint" className="flex flex-wrap gap-2.5">
              {FORMATS.map(({ key, mark, Icon }) => (
                <button
                  key={key}
                  type="button"
                  className={ICON_BUTTON}
                  aria-label={t(key)}
                  title={t(key)}
                  // Keeps the caret, and what is selected, in the abstract.
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => editors.current[current]?.format(mark[0], mark[1])}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </button>
              ))}
              {history("undo", Undo2)}
              {history("redo", Redo2)}
              <div className="min-w-0 basis-60">
                <SearchableSelect
                  menuClassName="adm-menu"
                  id={INSERT_ID}
                  name="insert_citation"
                  options={references.map((r, i) => ({ value: r.id, label: `${i + 1}. ${r.text.trim() || t("noText")}` }))}
                  value=""
                  onChange={(id) => {
                    if (!editors.current[current]?.insertCitation([id])) return;
                    setAnnouncement(t("inserted", { n: references.findIndex((r) => r.id === id) + 1, language: languageName }));
                  }}
                  placeholder={t("insertCitation")}
                  ariaLabel={t("insertCitation")}
                  disabled={references.length === 0}
                  chevron="down"
                  searchPlaceholder={tj("searchOptions")}
                  searchLabel={tj("searchIn", { field: t("references") })}
                  noResultsText={tj("noOptions")}
                />
              </div>
            </div>
            <p id="abstract-toolbar-hint" className={`mt-2 ${MUTED}`}>
              {t("actsOn", { language: languageName })}
              {references.length === 0 && <> {t("insertNone")}</>}
            </p>
          </Quiet>
        )}
        <p className="sr-only" aria-live="polite">
          {announcement}
        </p>
      </section>

      <ReferencesEditor
        references={references}
        counts={counts}
        onChange={onChangeReferences}
        onDelete={remove}
        announce={setAnnouncement}
      />
    </>
  );
}
