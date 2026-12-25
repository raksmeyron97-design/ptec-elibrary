"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowDown, ArrowUp, ChevronDown, Copy, Pencil, Plus, Trash2 } from "lucide-react";
import ActionMenu from "@/components/admin/content/ActionMenu";
import { useLastTarget, useReturnFocus } from "@/components/admin/ebooks/useReturnFocus";
import { ConfirmDialog } from "@/components/admin/kit";
import { BTN_SECONDARY, FIELD_GRID_CLASS, Field } from "@/components/admin/kit/form";
import AddStepsPopup from "./AddStepsPopup";
import EditStepPopup from "./EditStepPopup";
import StepCover from "./StepCover";
import { emptyModule, nextKey, stepMinutes, type EditableModule, type EditableStep } from "./path-editor";
import { usePathWords } from "./usePathWords";

function moved<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

/** The parts of a path and the books in them, in the order they are read. */
export default function PathModules({ modules, onChange, tried }: { modules: EditableModule[]; onChange: (update: (modules: EditableModule[]) => EditableModule[]) => void; tried: boolean }) {
  const t = useTranslations("adminPaths.builder");
  const words = usePathWords();
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [addingTo, setAddingTo] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ module: string; step: string } | null>(null);
  const [deleting, setDeleting] = useState<EditableModule | null>(null);
  const deletingShown = useLastTarget(deleting);
  useReturnFocus(deleting !== null);

  const patch = (key: string, next: (module: EditableModule) => EditableModule) => onChange((all) => all.map((m) => (m._key === key ? next(m) : m)));
  const steps = modules.flatMap((m) => m.steps);
  const allClosed = modules.length > 0 && modules.every((m) => closed.has(m._key));

  function toggle(key: string) {
    setClosed((prev) => {
      const next = new Set(prev);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }
  function duplicate(module: EditableModule) {
    onChange((all) => {
      const at = all.findIndex((m) => m._key === module._key);
      const copy = { ...module, _key: nextKey(), title: t("copyOf", { title: module.title }), steps: module.steps.map((s) => ({ ...s, _key: nextKey() })) };
      return [...all.slice(0, at + 1), copy, ...all.slice(at + 1)];
    });
  }

  const target = modules.find((m) => m._key === addingTo);
  const editedModule = modules.find((m) => m._key === editing?.module);
  const editedStep = editedModule?.steps.find((s) => s._key === editing?.step) ?? null;

  return (
    <>
      <div className="ct-head-row">
        <div>
          <h2 className="af-h">{t("modulesTitle")}</h2>
          <p className="af-sub">{[words.shape(modules.length, steps.length), words.time(stepMinutes(steps))].filter(Boolean).join(" · ")}</p>
        </div>
        {modules.length > 1 && (
          <button type="button" className="adm-link" onClick={() => setClosed(allClosed ? new Set() : new Set(modules.map((m) => m._key)))}>
            {allClosed ? t("openAll") : t("closeAll")}
          </button>
        )}
      </div>

      {modules.length === 0 && (
        <div className="af-empty mt-5">
          <b>{t("noModulesTitle")}</b>
          {t("noModulesBody")}
        </div>
      )}

      <ol className="ct-modules">
        {modules.map((module, i) => {
          const open = !closed.has(module._key);
          const name = module.title.trim() || t("moduleN", { index: i + 1 });
          const id = `module-${module._key}`;
          return (
            <li key={module._key}>
              <div className="ct-module-head">
                <span className="ct-module-no" aria-hidden="true">{i + 1}</span>
                <button type="button" className="ct-module-name" aria-expanded={open} aria-controls={id} onClick={() => toggle(module._key)}>
                  <span>
                    <span className="adm-title" dir="auto">{name}</span>
                    <span className="adm-meta">
                      {[t("stepsCount", { count: module.steps.length }), words.time(stepMinutes(module.steps))].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <ChevronDown aria-hidden="true" />
                </button>
                <div className="ct-acts">
                  <button type="button" className="adm-act ct-wide" disabled={i === 0} aria-label={t("moveUpFor", { title: name })} title={t("moveUp")} onClick={() => onChange((all) => moved(all, i, i - 1))}><ArrowUp aria-hidden="true" /></button>
                  <button type="button" className="adm-act ct-wide" disabled={i === modules.length - 1} aria-label={t("moveDownFor", { title: name })} title={t("moveDown")} onClick={() => onChange((all) => moved(all, i, i + 1))}><ArrowDown aria-hidden="true" /></button>
                  <button type="button" className="adm-act ct-wide" aria-label={t("duplicateFor", { title: name })} title={t("duplicate")} onClick={() => duplicate(module)}><Copy aria-hidden="true" /></button>
                  <button type="button" className="adm-act adm-act--danger ct-wide" aria-label={t("deleteFor", { title: name })} title={t("deleteModule")} onClick={() => setDeleting(module)}><Trash2 aria-hidden="true" /></button>
                  <span className="ct-narrow">
                    <ActionMenu
                      label={t("menuFor", { title: name })}
                      groups={[
                        [
                          i > 0 && { key: "up", label: t("moveUp"), icon: ArrowUp, run: () => onChange((all) => moved(all, i, i - 1)) },
                          i < modules.length - 1 && { key: "down", label: t("moveDown"), icon: ArrowDown, run: () => onChange((all) => moved(all, i, i + 1)) },
                          { key: "copy", label: t("duplicate"), icon: Copy, run: () => duplicate(module) },
                        ],
                        [{ key: "delete", label: t("deleteModule"), icon: Trash2, danger: true, run: () => setDeleting(module) }],
                      ]}
                    />
                  </span>
                </div>
              </div>

              {open && (
                <div id={id} className="ct-module-body adm-swap">
                  <div className={FIELD_GRID_CLASS}>
                    <Field label={t("moduleTitleEn")} required error={tried && !module.title.trim() ? t("validation.moduleNoTitle", { index: i + 1 }) : undefined}>
                      {(p) => <input {...p} value={module.title} onChange={(e) => patch(module._key, (m) => ({ ...m, title: e.target.value }))} />}
                    </Field>
                    <Field label={t("moduleTitleKm")}>
                      {(p) => <input {...p} lang="km" value={module.title_km ?? ""} onChange={(e) => patch(module._key, (m) => ({ ...m, title_km: e.target.value }))} />}
                    </Field>
                  </div>
                  <details className="ct-small-fold" open={Boolean(module.description || module.description_km) || undefined}>
                    <summary className="adm-link">{t("moduleDescription")}</summary>
                    <div className={`${FIELD_GRID_CLASS} pt-2`}>
                      <Field label={t("moduleDescEn")}>
                        {(p) => <input {...p} value={module.description ?? ""} onChange={(e) => patch(module._key, (m) => ({ ...m, description: e.target.value }))} />}
                      </Field>
                      <Field label={t("moduleDescKm")}>
                        {(p) => <input {...p} lang="km" value={module.description_km ?? ""} onChange={(e) => patch(module._key, (m) => ({ ...m, description_km: e.target.value }))} />}
                      </Field>
                    </div>
                  </details>

                  {module.steps.length === 0 ? (
                    <p className={tried ? "af-error" : "adm-meta"}>{t("noSteps")}</p>
                  ) : (
                    <ol className="ct-steps-list">
                      {module.steps.map((step, si) => (
                        <StepRow
                          key={step._key}
                          step={step}
                          first={si === 0}
                          last={si === module.steps.length - 1}
                          onEdit={() => setEditing({ module: module._key, step: step._key })}
                          onMove={(by) => patch(module._key, (m) => ({ ...m, steps: moved(m.steps, si, si + by) }))}
                          onRemove={() => patch(module._key, (m) => ({ ...m, steps: m.steps.filter((s) => s._key !== step._key) }))}
                        />
                      ))}
                    </ol>
                  )}
                  <button type="button" className={`${BTN_SECONDARY} mt-4`} onClick={() => setAddingTo(module._key)}>
                    <Plus className="h-4 w-4" aria-hidden="true" /> {t("addStep")}
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <button type="button" className={`${BTN_SECONDARY} mt-5`} onClick={() => onChange((all) => [...all, emptyModule()])}>
        <Plus className="h-4 w-4" aria-hidden="true" /> {t("addModule")}
      </button>

      <AddStepsPopup
        open={addingTo !== null}
        moduleTitle={target?.title ?? ""}
        steps={target?.steps ?? []}
        onClose={() => setAddingTo(null)}
        onAdd={(step) => addingTo && patch(addingTo, (m) => ({ ...m, steps: [...m.steps, step] }))}
      />
      <EditStepPopup
        step={editedStep}
        onClose={() => setEditing(null)}
        onSave={(next) => {
          if (editing) patch(editing.module, (m) => ({ ...m, steps: m.steps.map((s) => (s._key === next._key ? next : s)) }));
          setEditing(null);
        }}
      />
      <ConfirmDialog
        open={deleting !== null}
        title={t("deleteModuleTitle")}
        description={deletingShown ? t("deleteModuleBody", { title: deletingShown.title || t("untitled"), count: deletingShown.steps.length }) : undefined}
        confirmLabel={t("deleteModule")}
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          onChange((all) => all.filter((m) => m._key !== deleting?._key));
          setDeleting(null);
        }}
      />
    </>
  );
}

function StepRow({ step, first, last, onEdit, onMove, onRemove }: { step: EditableStep; first: boolean; last: boolean; onEdit: () => void; onMove: (by: -1 | 1) => void; onRemove: () => void }) {
  const t = useTranslations("adminPaths.builder");
  const words = usePathWords();
  const name = step.resource_title || step.external_url || t("untitledStep");
  return (
    <li className="ct-step">
      <StepCover url={step.coverUrl} type={step.resource_type} />
      <div>
        <button type="button" className="adm-title" dir="auto" onClick={onEdit}>{name}</button>
        <p className="adm-meta">
          {[t(`resourceTypeLabel.${step.resource_type}`), words.time(step.est_minutes ?? null), !(step.is_required ?? true) && t("optional")].filter(Boolean).join(" · ")}
        </p>
        {step.instruction && <p className="ct-soft" dir="auto">{step.instruction}</p>}
        {step.resourceUnavailable && <p className="ct-warn">{t("unavailable")}</p>}
      </div>
      <div className="ct-acts">
        <button type="button" className="adm-act ct-wide" disabled={first} aria-label={t("moveUpFor", { title: name })} title={t("moveUp")} onClick={() => onMove(-1)}><ArrowUp aria-hidden="true" /></button>
        <button type="button" className="adm-act ct-wide" disabled={last} aria-label={t("moveDownFor", { title: name })} title={t("moveDown")} onClick={() => onMove(1)}><ArrowDown aria-hidden="true" /></button>
        <button type="button" className="adm-act ct-wide" aria-label={t("editFor", { title: name })} title={t("editStep")} onClick={onEdit}><Pencil aria-hidden="true" /></button>
        <button type="button" className="adm-act adm-act--danger ct-wide" aria-label={t("deleteFor", { title: name })} title={t("removeStep")} onClick={onRemove}><Trash2 aria-hidden="true" /></button>
        <span className="ct-narrow">
          <ActionMenu
            label={t("menuFor", { title: name })}
            groups={[
              [
                { key: "edit", label: t("editStep"), icon: Pencil, run: onEdit },
                !first && { key: "up", label: t("moveUp"), icon: ArrowUp, run: () => onMove(-1) },
                !last && { key: "down", label: t("moveDown"), icon: ArrowDown, run: () => onMove(1) },
              ],
              [{ key: "delete", label: t("removeStep"), icon: Trash2, danger: true, run: onRemove }],
            ]}
          />
        </span>
      </div>
    </li>
  );
}
