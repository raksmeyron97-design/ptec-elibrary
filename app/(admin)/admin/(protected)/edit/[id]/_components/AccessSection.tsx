"use client";

import { useTranslations } from "next-intl";
import { Check, X } from "lucide-react";
import { Field, FormSection, FormSelect } from "@/components/admin/kit/form";
import type { BookFileAccess } from "@/lib/books/access";
import type { AudienceReading, BookAudience } from "@/lib/books/audience";

/**
 * What the library hands out for this book, and to whom. The same decision the
 * upload form offers, kept in the same column and enforced by the same route.
 */
export default function AccessSection({
  fileAccess,
  onFileAccess,
  audience,
  onAudience,
  storedAudience,
  institutionalAccess,
  reason,
  onReason,
  disabled,
}: {
  fileAccess: BookFileAccess;
  onFileAccess: (value: BookFileAccess) => void;
  audience: AudienceReading;
  onAudience: (value: BookAudience) => void;
  storedAudience: AudienceReading;
  institutionalAccess: boolean;
  reason: string;
  onReason: (value: string) => void;
  disabled: boolean;
}) {
  const t = useTranslations("adminEbooks.edit.access");

  const word = [
    fileAccess === "public" ? "" : fileAccess === "catalogue_only" ? t("badgeCatalogue") : t("badgeReadOnline"),
    audience === "public" ? "" : t("badgeMembers"),
  ].filter(Boolean);

  /* With the switch off only the stored audience and "Everyone" are offered;
     the server refuses anything else then too. */
  const audiences: { value: AudienceReading; label: string }[] = [
    { value: "public", label: t("audPublic") },
    { value: "ptec_members", label: t("audMembers") },
    { value: "ptec_students", label: t("audStudents") },
    { value: "ptec_staff", label: t("audStaff") },
    { value: "unrecognised", label: t("audUnrecognised") },
  ];
  const offered = audiences.filter(
    ({ value }) =>
      value === "public" || value === storedAudience || (institutionalAccess && value !== "unrecognised"),
  );

  return (
    <FormSection
      id="access"
      title={t("title")}
      description={t("sub")}
      action={word.length > 0 && <p className="adm-word adm-word--wait bkf-wrap">{word.join(" · ")}</p>}
    >
      <div>
        {/* Both values are put on the FormData at submit, so neither list posts. */}
        <FormSelect
          name=""
          label={t("fileAccess")}
          options={[
            { value: "public", label: t("optPublic") },
            { value: "read_online", label: t("optReadOnline") },
            { value: "catalogue_only", label: t("optCatalogue") },
          ]}
          value={fileAccess}
          onChange={(value) => onFileAccess(value as BookFileAccess)}
          disabled={disabled}
        />
        {fileAccess === "public" && <Effects yes={[t("readOnline"), t("publicDownload")]} />}
        {fileAccess === "read_online" && (
          <Effects yes={[t("readOnline")]} no={[t("noDownload"), t("noOffline")]} />
        )}
        {fileAccess === "catalogue_only" && (
          <Effects yes={[t("catRecord")]} no={[t("catNoReader"), t("catNoAi")]} warning={t("catWarn")} />
        )}
      </div>

      {/* Shown while the switch is on, or when the book already carries an
          audience, so a restriction set earlier can always be lifted. */}
      {(institutionalAccess || storedAudience !== "public") && (
        <div>
          <FormSelect
            name=""
            label={t("audience")}
            options={offered}
            value={audience}
            onChange={(value) => {
              if (value !== "unrecognised") onAudience(value as BookAudience);
            }}
            disabled={disabled}
          />
          {audience !== "public" && (
            <Effects
              yes={fileAccess === "catalogue_only" ? [t("audRecordPublic")] : [t("audMembersRead"), t("audRecordPublic")]}
              no={[
                ...(fileAccess === "catalogue_only" ? [t("audCatalogueWins")] : []),
                t("audNoDownload"),
                t("audNoAi"),
              ]}
              warning={t("audWarn")}
            />
          )}
          {!institutionalAccess && <p className="af-hint">{t("audSwitchOff")}</p>}
        </div>
      )}

      {fileAccess !== "public" && (
        <Field label={t("message")} hint={t("messageHint")}>
          {(p) => (
            <input
              {...p}
              value={reason}
              onChange={(e) => onReason(e.target.value)}
              disabled={disabled}
              maxLength={200}
              placeholder={t("messagePlaceholder")}
            />
          )}
        </Field>
      )}
    </FormSection>
  );
}

/** What a choice allows and what it takes away. */
function Effects({ yes, no = [], warning }: { yes: string[]; no?: string[]; warning?: string }) {
  return (
    <>
      <ul className="bkf-checks mt-3">
        {yes.map((line) => (
          <li key={line} data-tone="pass">
            <Check strokeWidth={2.5} aria-hidden="true" />
            <span>{line}</span>
          </li>
        ))}
        {no.map((line) => (
          <li key={line} data-tone="pending">
            <X strokeWidth={2.5} aria-hidden="true" />
            <span>{line}</span>
          </li>
        ))}
      </ul>
      {warning && <p className="af-note af-note--wait mt-3">{warning}</p>}
    </>
  );
}
