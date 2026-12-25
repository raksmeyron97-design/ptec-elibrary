// app/admin/catalogs/koha-sync/page.tsx
//
// Koha Phase 2: the Physical Library as a read-only projection of Koha.
// Shows whether the integration can reach Koha, what the last run did (or,
// for a preview, would do), and every exception a librarian must look at.
// Starting a run happens in KohaSyncPanel (catalog: write).

import { getLocale, getTranslations } from "next-intl/server";
import { requireRouteAccess } from "@/lib/admin/route-guard";
import { PageHeader } from "@/components/admin/kit";
import { dateTimeFormat, numberFormat } from "@/components/admin/dashboard/formatters";
import { createServiceClient } from "@/lib/supabase/server";
import { getKohaConfig } from "@/lib/koha";
import { kohaCanRead } from "@/lib/koha/config";
import { isFreshFullPreview, isRunning, readKohaSyncState } from "@/lib/koha/sync-server";
import CatalogStats from "../_components/CatalogStats";
import CatalogTabs from "../_components/CatalogTabs";
import KohaProblems from "./_components/KohaProblems";
import KohaSyncPanel, { SyncRecentButton, type PanelState } from "./_components/KohaSyncPanel";
import SyncResult from "./_components/SyncResult";

export const dynamic = "force-dynamic";

export default async function KohaSyncPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { can } = await requireRouteAccess("catalog.koha-sync");
  const t = await getTranslations("adminCatalog.kohaSync");
  const tu = await getTranslations("adminCatalog.ui");
  const locale = await getLocale();
  const nf = numberFormat(locale);
  const when = (iso: string) =>
    dateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(iso));

  const config = getKohaConfig();
  const configured = kohaCanRead(config);
  const host = (() => { try { return config.baseUrl ? new URL(config.baseUrl).host : null; } catch { return null; } })();
  const db = createServiceClient();
  const [stateOrMissing, records, linked] = await Promise.all([
    readKohaSyncState(),
    db.from("catalog_books").select("id", { count: "exact", head: true }),
    db.from("catalog_books").select("id", { count: "exact", head: true }).not("koha_biblio_id", "is", null),
  ]);
  const missingTable = stateOrMissing === "missing_table";
  const state = missingTable ? null : stateOrMissing;
  const summary = state?.last_summary ?? {};
  const counts = summary.counts ?? {};
  const exceptions = summary.exceptions ?? [];
  const exceptionsTotal = summary.exceptionsTotal ?? exceptions.length;
  const ran = state?.last_run_at ?? null;
  // A run that read only recent changes did not count the whole of Koha.
  const readNote = state?.last_run_mode === "incremental" ? t("stats.readRecent") : t("stats.readFull");
  const linkedShare =
    records.error || linked.error || !records.count ? null : Math.floor(((linked.count ?? 0) / records.count) * 100);

  const panel: PanelState = {
    configured: configured && !missingTable,
    running: isRunning(state),
    initialized: !!state?.initialized_at,
    previewReady: isFreshFullPreview(state),
    counts,
  };
  const kind = (await searchParams)?.kind;

  return (
    <div className="adm-page cat">
      <PageHeader title={t("title")} description={t("intro")} actions={!missingTable && <SyncRecentButton state={panel} />} />
      <CatalogStats
        label={t("stats.label")}
        unknown={tu("unknown")}
        items={[
          { label: t("stats.records"), value: ran ? nf.format(counts.kohaRecords ?? 0) : null, note: readNote },
          { label: t("stats.copies"), value: ran ? nf.format(counts.kohaItems ?? 0) : null, note: readNote },
          { label: t("stats.linked"), value: linkedShare === null ? null : `${nf.format(linkedShare)}%`, note: t("stats.linkedNote") },
          { label: t("stats.look"), value: ran ? nf.format(exceptionsTotal) : null, note: t("stats.lookNote") },
        ]}
      />
      <CatalogTabs active="koha" canCards={can("catalog.create")} />

      {missingTable && <p role="status" className="cat-hint adm-word--wait">{t("missingTable")}</p>}

      <dl className="cat-state">
        <div>
          <dt>{t("connection")}</dt>
          <dd>
            <b className={configured ? "adm-word--ok" : "adm-word--wait"}>
              {configured ? t("connected") : config.mode === "off" ? t("off") : t("notConfigured")}
            </b>
            {host && <span className="cat-code">{host}</span>}
            {config.libraryId && <span>{t("library", { id: config.libraryId })}</span>}
          </dd>
        </div>
        <div>
          <dt>{t("access")}</dt>
          <dd>
            <b>{config.mode === "write" ? t("readWrite") : t("readOnly")}</b>
            <span>{t("accessNote")}</span>
          </dd>
        </div>
        <div>
          <dt>{t("lastRun")}</dt>
          <dd>
            {ran ? (
              <>
                <b className={state?.last_run_status === "failed" ? "adm-word--bad" : undefined}>
                  {state?.last_run_status === "failed" ? t("failed", { date: when(ran) }) : when(ran)}
                </b>
                <span>
                  {!state?.last_run_applied ? t("kind.preview") : state.last_run_mode === "incremental" ? t("kind.recent") : t("kind.full")}
                  {summary.durationMs ? `, ${t("seconds", { n: nf.format(Math.round(summary.durationMs / 1000)) })}` : ""}
                </span>
              </>
            ) : (
              <b>{t("never")}</b>
            )}
          </dd>
        </div>
        <div>
          <dt>{t("nextRun")}</dt>
          <dd>
            <b>{configured && state?.initialized_at ? t("every15") : t("paused")}</b>
            <span>{!configured ? t("pausedOff") : state?.initialized_at ? t("byItself") : t("pausedFirst")}</span>
          </dd>
        </div>
      </dl>

      {state?.last_error && (
        <p role="alert" className="cat-hint adm-word--bad">
          {t("lastError")} <span lang="en">{state.last_error}</span>
        </p>
      )}
      {!configured && (
        <p className="cat-hint">
          {t("setup")} {config.problems.length > 0 && <span lang="en">{config.problems.join(" ")}</span>}
        </p>
      )}

      {!missingTable && <KohaSyncPanel state={panel} />}

      {ran && state && (
        <SyncResult
          applied={!!state.last_run_applied}
          note={when(ran)}
          counts={counts}
          errors={[...new Set(summary.errors ?? [])]}
          errorsTotal={summary.errorsTotal ?? 0}
        />
      )}
      {ran && (
        <KohaProblems
          exceptions={exceptions}
          total={exceptionsTotal}
          kind={typeof kind === "string" ? kind : ""}
          canEdit={can("catalog.edit")}
        />
      )}
    </div>
  );
}
