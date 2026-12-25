"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import type { StepResourceType } from "@/app/actions/learning-paths";
import Popup from "@/components/admin/content/Popup";
import { BTN_PRIMARY, FIELD_GRID_CLASS, Field, FormSelect } from "@/components/admin/kit/form";
import ResourceFinder from "./ResourceFinder";
import { nextKey, type EditableStep } from "./path-editor";

export const RESOURCE_TYPES: StepResourceType[] = ["book", "research", "catalog", "publication", "external"];

const newStep = (step: Partial<EditableStep>): EditableStep => ({
  _key: nextKey(), resource_type: "book", resource_id: null, resource_title: null, external_url: null, instruction: null, instruction_km: null, est_minutes: null, is_required: true, ...step,
});

/** Stays open, so a whole module can be filled in one go. */
export default function AddStepsPopup({
  open,
  moduleTitle,
  steps,
  onAdd,
  onClose,
}: {
  open: boolean;
  moduleTitle: string;
  steps: EditableStep[];
  onAdd: (step: EditableStep) => void;
  onClose: () => void;
}) {
  const t = useTranslations("adminPaths.builder");
  const [type, setType] = useState<StepResourceType>("book");
  const [badUrl, setBadUrl] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  function addLink(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const url = String(data.get("url") ?? "").trim();
    const ok = /^https?:\/\/\S+\.\S+/i.test(url);
    setBadUrl(!ok);
    if (!ok) return;
    onAdd(newStep({ resource_type: "external", external_url: url, resource_title: String(data.get("name") ?? "").trim() || url }));
    formRef.current?.reset();
  }

  return (
    <Popup
      open={open}
      onClose={onClose}
      title={moduleTitle ? t("addStepsTo", { title: moduleTitle }) : t("addStep")}
      foot={
        <>
          <span className="adm-meta">{t("stepsCount", { count: steps.length })}</span>
          <button type="button" className={BTN_PRIMARY} onClick={onClose}>{t("done")}</button>
        </>
      }
    >
      <div className="af-fields">
        <FormSelect name="" label={t("resourceType")} value={type} onChange={(v) => setType(v as StepResourceType)} options={RESOURCE_TYPES.map((rt) => ({ value: rt, label: t(`resourceTypeLabel.${rt}`) }))} />
        {type === "external" ? (
          <form ref={formRef} onSubmit={addLink} noValidate>
            <div className={FIELD_GRID_CLASS}>
              <Field label={t("linkTitle")}>{(p) => <input {...p} name="name" />}</Field>
              <Field label={t("linkUrl")} required error={badUrl ? t("badUrl") : undefined}>
                {(p) => <input {...p} name="url" type="url" inputMode="url" placeholder="https://" />}
              </Field>
            </div>
            <button type="submit" className="adm-btn mt-4">{t("addLink")}</button>
          </form>
        ) : (
          <ResourceFinder
            key={type}
            type={type}
            actionLabel={t("add")}
            addedIds={steps.filter((s) => s.resource_type === type && s.resource_id).map((s) => s.resource_id as string)}
            onPick={(hit) => onAdd(newStep({ resource_type: type, resource_id: hit.id, resource_title: hit.title, coverUrl: hit.coverUrl, resourceUnavailable: !hit.published }))}
          />
        )}
      </div>
    </Popup>
  );
}
