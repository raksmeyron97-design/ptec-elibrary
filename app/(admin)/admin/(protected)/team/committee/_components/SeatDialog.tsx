"use client";

import { useId, useMemo, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Search } from "lucide-react";
import DialogShell from "@/components/admin/roles/DialogShell";
import {
  BTN_PRIMARY,
  BTN_QUIET,
  ButtonBusy,
  Field,
  FIELD_GRID_CLASS,
  FormSelect,
  Switch,
} from "@/components/admin/kit/form";
import { Portrait, useNames, useOwnText } from "../../_components/parts";
import type { CommitteeCandidate, CommitteeMemberRow, CommitteeSectionRow } from "../actions";

export type SeatDraft = {
  committee_section_id: string;
  role_km: string;
  role_en: string;
  responsibility_km: string;
  responsibility_en: string;
  display_order: string;
  is_published: boolean;
};

function draftFrom(seat: CommitteeMemberRow | null): SeatDraft {
  return {
    committee_section_id: seat?.committee_section_id ?? "",
    role_km: seat?.role_km ?? "",
    role_en: seat?.role_en ?? "",
    responsibility_km: seat?.responsibility_km ?? "",
    responsibility_en: seat?.responsibility_en ?? "",
    display_order: String(seat?.display_order ?? 0),
    is_published: seat?.is_published ?? false,
  };
}

/**
 * Add or edit one seat.
 *
 * Adding starts with finding the PERSON, never describing one: the search lists
 * team members who have no seat yet, and the only way out of an empty result is
 * the form for a new team member.
 */
export default function SeatDialog({
  seat,
  sections,
  candidates,
  busy,
  error,
  onClose,
  onSubmit,
}: {
  /** The seat to edit; null adds one. */
  seat: CommitteeMemberRow | null;
  sections: CommitteeSectionRow[];
  candidates: CommitteeCandidate[];
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (draft: SeatDraft, teamMemberId: string | null) => void;
}) {
  const t = useTranslations("adminTeam");
  const names = useNames();
  const own = useOwnText();
  const formId = useId();
  const [query, setQuery] = useState("");
  const [personId, setPersonId] = useState<string | null>(null);
  const [draft, setDraft] = useState<SeatDraft>(() => draftFrom(seat));
  const set = (patch: Partial<SeatDraft>) => setDraft((prev) => ({ ...prev, ...patch }));

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    const found = q
      ? candidates.filter((c) =>
          [c.name_en, c.name_km, c.position_en, c.position_km].some((v) => v?.toLowerCase().includes(q)),
        )
      : candidates;
    // The chosen person stays in view while the search goes on.
    const chosen = candidates.find((c) => c.id === personId);
    const list = found.slice(0, 8);
    return chosen && !list.includes(chosen) ? [chosen, ...list] : list;
  }, [candidates, query, personId]);

  const ready = seat !== null || personId !== null;

  return (
    <DialogShell
      open
      title={seat ? t("seat.editTitle") : t("seat.addTitle")}
      subtitle={
        seat
          ? t("seat.editHint", { name: seat.person ? names(seat.person).main : t("seat.gone") })
          : t("seat.addHint")
      }
      busy={busy}
      onClose={onClose}
      closeLabel={t("close")}
      footer={
        <>
          <button type="button" className={BTN_QUIET} onClick={onClose} disabled={busy}>{t("cancel")}</button>
          <button type="submit" form={formId} className={BTN_PRIMARY} disabled={busy || !ready}>
            {busy ? <ButtonBusy label={t("saving")} /> : seat ? t("seat.save") : t("seat.add")}
          </button>
        </>
      }
    >
      <form
        id={formId}
        className="af-fields"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) onSubmit(draft, personId);
        }}
      >
        {error && <div role="alert" className="af-note af-note--bad">{error}</div>}

        {!seat && (
          <fieldset>
            <legend className="af-label">{t("seat.who")}</legend>
            <div className="adm-find team-find-person">
              <Search aria-hidden="true" />
              <input
                type="text"
                role="searchbox"
                autoComplete="off"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                // Enter looks; it must not add the person already ticked.
                onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
                placeholder={t("seat.search")}
                aria-label={t("seat.search")}
              />
            </div>
            {matches.length === 0 ? (
              <div className="team-none">
                {t("seat.noneFound")}{" "}
                <Link href="/admin/team/new" className="adm-link">{t("add")}</Link>
              </div>
            ) : (
              <div className="ppl-choices team-people-list">
                {matches.map((c) => {
                  const { main, mainLang, other, otherLang } = names(c);
                  return (
                    <label key={c.id} className="af-choice">
                      <input type="radio" name="person" checked={c.id === personId} onChange={() => setPersonId(c.id)} />
                      <Portrait src={c.photo_url} name={c.name_en} />
                      <span>
                        <b lang={mainLang}>{main}</b> {other && <span className="ppl-quiet" lang={otherLang}>{other}</span>}
                        <small>
                          {own(c.position_km, c.position_en) ?? t("row.noPosition")}
                          {!c.is_published && ` · ${t("draft")}`}
                        </small>
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </fieldset>
        )}

        <div className={FIELD_GRID_CLASS}>
          <Field label={t("seat.roleKm")}>
            {(p) => <input {...p} lang="km" value={draft.role_km} onChange={(e) => set({ role_km: e.target.value })} />}
          </Field>
          <Field label={t("seat.roleEn")}>
            {(p) => <input {...p} value={draft.role_en} onChange={(e) => set({ role_en: e.target.value })} />}
          </Field>
          <Field label={t("seat.workKm")}>
            {(p) => <textarea {...p} lang="km" rows={3} value={draft.responsibility_km} onChange={(e) => set({ responsibility_km: e.target.value })} />}
          </Field>
          <Field label={t("seat.workEn")}>
            {(p) => <textarea {...p} rows={3} value={draft.responsibility_en} onChange={(e) => set({ responsibility_en: e.target.value })} />}
          </Field>
          <FormSelect
            name=""
            label={t("seat.section")}
            hint={t("seat.sectionHint")}
            value={draft.committee_section_id}
            onChange={(committee_section_id) => set({ committee_section_id })}
            options={[
              { value: "", label: t("noSection") },
              ...sections.map((s) => ({
                value: s.id,
                label: s.is_active ? names(s).main : t("seat.sectionHidden", { name: names(s).main }),
              })),
            ]}
          />
          <Field label={t("seat.order")} hint={t("seat.orderHint")}>
            {(p) => <input {...p} type="number" min={0} value={draft.display_order} onChange={(e) => set({ display_order: e.target.value })} />}
          </Field>
        </div>

        <Switch
          checked={draft.is_published}
          onChange={(is_published) => set({ is_published })}
          label={t("seat.publish")}
          description={t("seat.publishHint")}
        />
      </form>
    </DialogShell>
  );
}
