"use client";
// The Koha sync controls. Buttons exist only for viewers the registry allows
// (useCan); the server re-checks every action. While a run is going, the page
// refreshes itself so its outcome appears without a reload.

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Eye, RefreshCw } from "lucide-react";
import { ConfirmDialog, useToast } from "@/components/admin/kit";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import { useCan } from "@/components/admin/access/AdminCapabilities";
import { applyKohaSync, previewKohaSync, type KohaSyncActionResult } from "../actions";

export interface PanelState {
  configured: boolean;
  running: boolean;
  initialized: boolean;
  /** The last run is a successful full preview from the last 24 h: its counts are what an apply would do. */
  previewReady: boolean;
  counts: Record<string, number>;
}

const PLANNED = [
  "createRecords", "linkRecords", "updateRecords", "unlistRecords", "createCopies", "linkCopies", "updateCopies", "retireCopies",
] as const;

function useRun() {
  const t = useTranslations("adminCatalog.kohaSync");
  const router = useRouter();
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const run = (action: () => Promise<KohaSyncActionResult>, after?: () => void) =>
    startTransition(async () => {
      const r = await action().catch(() => null);
      if (!r) toast.error(t("answer.failed"));
      else if (r.ok) toast.success(t(`answer.${r.code}`));
      else toast.error(r.code ? t(`answer.${r.code}`) : r.error);
      after?.();
      router.refresh();
    });
  return { pending, run };
}

/** The everyday button, in the page's band. */
export function SyncRecentButton({ state }: { state: PanelState }) {
  const t = useTranslations("adminCatalog.kohaSync");
  const canApply = useCan("catalog.koha-sync.apply");
  const { pending, run } = useRun();
  if (!canApply || !state.initialized) return null;
  return (
    <button
      type="button"
      className="adm-btn bg-brand"
      disabled={pending || state.running || !state.configured}
      onClick={() => run(() => applyKohaSync("incremental"))}
    >
      <RefreshCw aria-hidden="true" />
      {t("syncRecent")}
    </button>
  );
}

/** The full sync, in the order it has to be done: preview, check, apply. */
export default function KohaSyncPanel({ state }: { state: PanelState }) {
  const t = useTranslations("adminCatalog.kohaSync");
  const nf = numberFormat(useLocale());
  const router = useRouter();
  const canPreview = useCan("catalog.koha-sync.preview");
  const canApply = useCan("catalog.koha-sync.apply");
  const { pending, run } = useRun();
  const [confirm, setConfirm] = useState(false);

  useEffect(() => {
    if (!state.running) return;
    const timer = setInterval(() => router.refresh(), 5000);
    return () => clearInterval(timer);
  }, [state.running, router]);

  const running = state.running && (
    <p role="status" className="cat-running">
      <RefreshCw aria-hidden="true" />
      {t("running")}
    </p>
  );
  if (!canPreview && !canApply) return running || null;

  const busy = pending || state.running || !state.configured;
  const planned = PLANNED.filter((k) => (state.counts[k] ?? 0) > 0);
  const kind = state.initialized ? "full" : "first";

  return (
    <section className="cat-part" aria-labelledby="koha-full-heading">
      <h2 id="koha-full-heading">{t(`${kind}.title`)}</h2>
      <p className="adm-meta">{t(`${kind}.note`)}</p>
      {running}
      <ol className="cat-steps">
        <li aria-current={state.previewReady ? undefined : "step"}>
          <h3>{t("step.preview")}</h3>
          <p>{t("step.previewNote")}</p>
          {canPreview && (
            <button type="button" className="adm-btn" disabled={busy} onClick={() => run(previewKohaSync)}>
              <Eye aria-hidden="true" />
              {t("preview")}
            </button>
          )}
        </li>
        <li aria-current={state.previewReady ? "step" : undefined}>
          <h3>{t("step.check")}</h3>
          <p>{state.previewReady ? t("step.checkReady") : t("step.checkNote")}</p>
          {state.previewReady && (
            <a href="#koha-numbers" className="adm-link">
              {t("seeNumbers")}
            </a>
          )}
        </li>
        <li aria-current={state.previewReady ? "step" : undefined}>
          <h3>{t("step.apply")}</h3>
          <p>{t("step.applyNote")}</p>
          {canApply && (
            <button type="button" className="adm-btn adm-btn--main" disabled={busy || !state.previewReady} onClick={() => setConfirm(true)}>
              {t(`${kind}.button`)}
            </button>
          )}
        </li>
      </ol>

      <ConfirmDialog
        open={confirm}
        tone="brand"
        title={t(`${kind}.ask`)}
        description={
          <>
            <p>{t("ask.from")}</p>
            <ul className="cat-planned">
              {planned.length ? (
                planned.map((k) => (
                  <li key={k}>
                    <b>{nf.format(state.counts[k] ?? 0)}</b> {t(`planned.${k}`)}
                  </li>
                ))
              ) : (
                <li>{t("planned.nothing")}</li>
              )}
            </ul>
            <p>{t("nothingDeleted")}</p>
          </>
        }
        confirmLabel={t(`${kind}.confirm`)}
        busyLabel={t("starting")}
        busy={pending}
        onCancel={() => setConfirm(false)}
        onConfirm={() => run(() => applyKohaSync("full"), () => setConfirm(false))}
      />
    </section>
  );
}
