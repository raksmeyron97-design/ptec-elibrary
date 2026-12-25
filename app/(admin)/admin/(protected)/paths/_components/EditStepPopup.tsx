"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import type { StepResourceType } from "@/app/actions/learning-paths";
import Popup from "@/components/admin/content/Popup";
import { useLastTarget } from "@/components/admin/ebooks/useReturnFocus";
import { BTN_PRIMARY, BTN_QUIET, FIELD_GRID_CLASS, Field, FormSelect } from "@/components/admin/kit/form";
import { RESOURCE_TYPES } from "./AddStepsPopup";
import ResourceFinder from "./ResourceFinder";
import StepCover from "./StepCover";
import type { EditableStep } from "./path-editor";

const FORM_ID = "edit-path-step";

/** One step: what it is, how long it takes and what the learner should do. */
export default function EditStepPopup({ step, onSave, onClose }: { step: EditableStep | null; onSave: (step: EditableStep) => void; onClose: () => void }) {
  const t = useTranslations("adminPaths.builder");
  const shown = useLastTarget(step);
  return (
    <Popup
      open={step !== null}
      onClose={onClose}
      title={t("editStep")}
      foot={
        <>
          <button type="button" className={BTN_QUIET} onClick={onClose}>{t("cancel")}</button>
          <button type="submit" form={FORM_ID} className={BTN_PRIMARY}>{t("saveStep")}</button>
        </>
      }
    >
      {shown && <StepFields key={`${shown._key}-${step !== null}`} step={shown} onSave={onSave} />}
    </Popup>
  );
}

function StepFields({ step, onSave }: { step: EditableStep; onSave: (step: EditableStep) => void }) {
  const t = useTranslations("adminPaths.builder");
  const [draft, setDraft] = useState(step);
  const [finding, setFinding] = useState(!step.resource_id && step.resource_type !== "external");
  const [tried, setTried] = useState(false);
  const patch = (next: Partial<EditableStep>) => setDraft((prev) => ({ ...prev, ...next }));
  const missing = draft.resource_type === "external" ? !draft.external_url?.trim() : !draft.resource_id;

  return (
    <form
      id={FORM_ID}
      className="af-fields"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (!missing) onSave(draft);
      }}
    >
      <FormSelect
        name=""
        label={t("resourceType")}
        value={draft.resource_type}
        onChange={(v) => {
          if (v === draft.resource_type) return;
          patch({ resource_type: v as StepResourceType, resource_id: null, resource_title: null, external_url: null, coverUrl: null, resourceUnavailable: false });
          setFinding(v !== "external");
        }}
        options={RESOURCE_TYPES.map((rt) => ({ value: rt, label: t(`resourceTypeLabel.${rt}`) }))}
      />
      {draft.resource_type === "external" ? (
        <div className={FIELD_GRID_CLASS}>
          <Field label={t("linkTitle")}>{(p) => <input {...p} value={draft.resource_title ?? ""} onChange={(e) => patch({ resource_title: e.target.value })} />}</Field>
          <Field label={t("linkUrl")} required error={tried && missing ? t("badUrl") : undefined}>
            {(p) => <input {...p} type="url" inputMode="url" placeholder="https://" value={draft.external_url ?? ""} onChange={(e) => patch({ external_url: e.target.value })} />}
          </Field>
        </div>
      ) : (
        <div>
          {draft.resource_id && (
            <div className="ct-step">
              <StepCover url={draft.coverUrl} type={draft.resource_type} />
              <div>
                <p className="adm-title" dir="auto">{draft.resource_title}</p>
                {draft.resourceUnavailable && <p className="ct-warn">{t("unavailable")}</p>}
              </div>
              <button type="button" className="adm-link" aria-expanded={finding} onClick={() => setFinding((v) => !v)}>{t("change")}</button>
            </div>
          )}
          {finding && (
            <div className="pt-4">
              <ResourceFinder
                key={draft.resource_type}
                type={draft.resource_type}
                addedIds={draft.resource_id ? [draft.resource_id] : []}
                actionLabel={t("choose")}
                onPick={(hit) => {
                  patch({ resource_id: hit.id, resource_title: hit.title, coverUrl: hit.coverUrl, resourceUnavailable: !hit.published });
                  setFinding(false);
                }}
              />
            </div>
          )}
          {tried && missing && <p role="alert" className="af-error">{t("chooseOne")}</p>}
        </div>
      )}
      <div className={FIELD_GRID_CLASS}>
        <Field label={t("minutes")}>
          {(p) => <input {...p} type="number" min={0} value={draft.est_minutes ?? ""} onChange={(e) => patch({ est_minutes: e.target.value ? Number(e.target.value) : null })} />}
        </Field>
        <label className="af-choice self-end">
          <input type="checkbox" checked={draft.is_required ?? true} onChange={(e) => patch({ is_required: e.target.checked })} />
          <span><b>{t("required")}</b></span>
        </label>
        <Field label={t("instructionEn")}>
          {(p) => <textarea {...p} rows={2} value={draft.instruction ?? ""} onChange={(e) => patch({ instruction: e.target.value })} />}
        </Field>
        <Field label={t("instructionKm")}>
          {(p) => <textarea {...p} lang="km" rows={2} value={draft.instruction_km ?? ""} onChange={(e) => patch({ instruction_km: e.target.value })} />}
        </Field>
      </div>
    </form>
  );
}
