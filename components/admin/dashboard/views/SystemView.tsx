import Link from "next/link";
import { getTranslations, getLocale } from "next-intl/server";
import { Cpu, DatabaseBackup, FileText, HardDrive, type LucideIcon } from "lucide-react";
import { getSystemData } from "@/lib/admin/intelligence";
import { getHealthPulseOnce } from "@/lib/admin/overview-cache";
import {
  adminActionLabelKey,
  groupConsecutiveActivity,
  isSensitiveAdminAction,
  HEALTH_THRESHOLDS,
  type DashboardFilters,
  type HealthCheck,
  type HealthCheckKey,
} from "@/lib/admin/dashboard-shared";
import DashPanel from "../DashPanel";
import DataFreshnessBar from "../DataFreshnessBar";
import Figure, { Meter } from "../Figure";
import { dateTimeFormat, numberFormat, relativeFromNow } from "../formatters";

type HealthStatus = "healthy" | "warning" | "critical" | "collecting" | "unknown" | "notConfigured";

/** Every state is written out beside its colour. "Not configured" is neutral
 *  on purpose: nobody wired it up yet, which is a setup task, not a failure. */
const STATUS_CLASS: Record<HealthStatus, string> = {
  healthy: "dash-status--ok",
  warning: "dash-status--warn",
  critical: "dash-status--crit",
  collecting: "dash-status--info",
  unknown: "dash-status--neutral",
  notConfigured: "dash-status--neutral",
};

const T = HEALTH_THRESHOLDS;

/** Each check's name and icon, and the end of its meter: the value where the
 *  verdict turns critical, or a little past the warning when none does. */
const CHECKS: Record<HealthCheckKey, { name: string; icon: LucideIcon; warnAt?: number; full?: number }> = {
  backupAge: { name: "backup", icon: DatabaseBackup, warnAt: T.backupWarnHours, full: T.backupCriticalHours },
  brokenFiles: { name: "files", icon: FileText },
  storageErrors: { name: "storage", icon: HardDrive, warnAt: T.storageWarnPct, full: T.storageCriticalPct },
  aiFailures: { name: "ai", icon: Cpu, warnAt: T.aiWarnPct, full: T.aiWarnPct * 1.25 },
};
const ORDER: HealthCheckKey[] = ["backupAge", "brokenFiles", "storageErrors", "aiFailures"];

/** Generic humaniser for audit actions without a translation ("entity.verb"
 *  → "verb entity"); the machine name stays available in the tooltip. */
function fallbackActionLabel(action: string): string {
  const a = action.toLowerCase();
  const dot = a.lastIndexOf(".");
  if (dot > 0) {
    const entity = a.slice(0, dot).replace(/[_-]+/g, " ");
    const verb = a.slice(dot + 1).replace(/[_-]+/g, " ");
    return `${verb} ${entity}`;
  }
  return a.replace(/[._-]+/g, " ");
}

/**
 * Operational visibility for ADMIN_ROLES only (gated by the page): the backup
 * and file figures, then each health check with its measured value against its
 * threshold, beside what administrators did lately.
 *
 * The verdicts come from the same `computeHealthPulse` read as the line in the
 * header and the Overview, so the three can never disagree.
 */
export default async function SystemView({ filters }: { filters: DashboardFilters }) {
  const [t, tHealth, locale, data, pulse] = await Promise.all([
    getTranslations("adminDashboard.system"),
    getTranslations("adminDashboard.health"),
    getLocale(),
    getSystemData(filters),
    getHealthPulseOnce(filters).catch(() => null),
  ]);
  const nf = numberFormat(locale);
  const df = dateTimeFormat(locale, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  const now = new Date(data.generatedAt).getTime();
  const { storage } = data;

  const checks = ORDER.flatMap((key) => pulse?.checks.find((c) => c.key === key) ?? []);

  const statusOf = (check: HealthCheck): HealthStatus => {
    if (check.key === "brokenFiles" && data.lastFileHealthCheckAt === null) return "unknown";
    if (check.level === "ok") return "healthy";
    if (check.level === "warn") return "warning";
    if (check.level === "critical") return "critical";
    if (check.key === "backupAge") return "notConfigured";
    if (check.key === "storageErrors" && storage.collecting) return "collecting";
    if (check.key === "aiFailures" && data.ai.total === 0) return "collecting";
    return "unknown";
  };
  const toneOf = (key: HealthCheckKey) => {
    const level = pulse?.checks.find((c) => c.key === key)?.level;
    return level === "critical" ? ("crit" as const) : level === "warn" ? ("warn" as const) : undefined;
  };
  const toneLabelOf = (key: HealthCheckKey) => {
    const tone = toneOf(key);
    return tone && t(`status.${tone === "crit" ? "critical" : "warning"}`);
  };

  const share = (count: number) =>
    storage.zimaTotal > 0
      ? t("ofRequests", {
          pct: Math.round((count / storage.zimaTotal) * 1000) / 10,
          count: nf.format(storage.zimaTotal),
        })
      : undefined;

  const measured = (check: HealthCheck, reported: boolean) => {
    if (check.value === null || !reported) return "–";
    if (check.key === "backupAge") return t("hours", { hours: nf.format(check.value) });
    return check.key === "brokenFiles" ? nf.format(check.value) : `${check.value}%`;
  };

  return (
    <div className="dash-view">
      <div className="dash-row">
        <DashPanel id="ops" title={t("opsTitle")}>
          <div className="dash-figures mt-4">
            <Figure
              name={t("backupAge")}
              value={data.backupAgeHours === null ? "–" : t("hoursAgo", { hours: nf.format(data.backupAgeHours) })}
              meter={
                data.backupAgeHours === null
                  ? null
                  : {
                      pct: (data.backupAgeHours / T.backupCriticalHours) * 100,
                      warnAt: (T.backupWarnHours / T.backupCriticalHours) * 100,
                      color: toneOf("backupAge") ? "var(--dash-warn-ink)" : "var(--ptec-success)",
                    }
              }
              note={
                data.backupAgeHours === null ? t("backupNotTracked") : t("backupWarns", { hours: T.backupWarnHours })
              }
              tone={toneOf("backupAge")}
              toneLabel={toneLabelOf("backupAge")}
            />
            <Figure
              name={t("brokenFiles")}
              value={nf.format(data.brokenFiles)}
              note={
                <>
                  {t("lastCheckAt", {
                    when: data.lastFileHealthCheckAt ? df.format(new Date(data.lastFileHealthCheckAt)) : t("never"),
                  })}{" "}
                  {data.brokenFiles > 0 && (
                    <Link href={data.brokenFilesHref} className="dash-link">
                      {t("fixBrokenFiles")}
                    </Link>
                  )}
                </>
              }
              tone={toneOf("brokenFiles")}
              toneLabel={toneLabelOf("brokenFiles")}
            />
            <Figure
              name={t("zimaErrors")}
              value={storage.collecting ? "–" : nf.format(storage.zimaErrors)}
              note={storage.collecting ? t("status.collecting") : share(storage.zimaErrors)}
              tone={toneOf("storageErrors")}
              toneLabel={toneLabelOf("storageErrors")}
            />
            <Figure
              name={t("r2Fallbacks")}
              value={storage.collecting ? "–" : nf.format(storage.r2Fallbacks)}
              note={storage.collecting ? t("status.collecting") : share(storage.r2Fallbacks)}
            />
          </div>
          {(storage.collecting || data.ai.total === 0) && (
            <p className="dash-note mt-4">{t("telemetryCollectingNote")}</p>
          )}
          {data.opsEvents.length > 0 && (
            <ul className="dash-list mt-4">
              {data.opsEvents.slice(0, 4).map((event, i) => (
                <li key={i} className="dash-item">
                  <span className="dash-item-main">
                    {event.kind}
                    <span
                      className={`dash-state ms-3 ${
                        event.status === "ok"
                          ? "dash-status--ok"
                          : event.status === "warn"
                            ? "dash-status--warn"
                            : "dash-status--crit"
                      }`}
                    >
                      {event.status}
                    </span>
                  </span>
                  <time dateTime={event.createdAt} className="dash-small">
                    {df.format(new Date(event.createdAt))}
                  </time>
                </li>
              ))}
            </ul>
          )}
        </DashPanel>
      </div>

      <div className="dash-row dash-row--aside dash-row--tint">
        <DashPanel
          id="health"
          title={t("healthTitle")}
          note={pulse ? tHealth(`levelLong.${pulse.level}`) : tHealth("unavailable")}
        >
          <ul className="dash-list">
            {checks.map((check) => {
              const { name, icon: Icon, warnAt, full } = CHECKS[check.key];
              const status = statusOf(check);
              const reported = check.level !== "unknown" && status !== "unknown";
              return (
                <li key={check.key} className={`dash-check-row ${STATUS_CLASS[status]}`}>
                  <Icon aria-hidden="true" />
                  <div>
                    <h3>
                      {t(`health.${name}`)} <span className="dash-state">{t(`status.${status}`)}</span>
                    </h3>
                    <p className="dash-note">
                      {reported
                        ? tHealth(`checkDetail.${check.key}`, { value: check.value ?? 0, sample: check.sample ?? 0 })
                        : tHealth(`checkUnknown.${check.key}`, { sample: check.sample ?? 0 })}{" "}
                      {status === "notConfigured" && t("backupSetupHint")}
                      {check.key === "brokenFiles" && data.brokenFiles > 0 && (
                        <Link href={data.brokenFilesHref} className="dash-link">
                          {t("fixBrokenFiles")}
                        </Link>
                      )}
                    </p>
                  </div>
                  <div>
                    <b>{measured(check, reported)}</b>
                    {full && reported && (
                      <Meter
                        pct={((check.value ?? 0) / full) * 100}
                        warnAt={warnAt && (warnAt / full) * 100}
                        color="var(--dash-status-mark)"
                      />
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </DashPanel>

        <DashPanel
          id="audit"
          title={t("auditTitle")}
          action={
            <Link href="/admin/logs" className="dash-link">
              {t("allLogs")}
            </Link>
          }
        >
          {data.recentAdminActions.length === 0 ? (
            <p className="dash-none">{t("noAudit")}</p>
          ) : (
            <ol className="dash-list">
              {groupConsecutiveActivity(data.recentAdminActions).map((group, i) => {
                const { action, actor, createdAt } = group.head;
                const key = adminActionLabelKey(action);
                const label = key ? t(`activity.${key}`) : fallbackActionLabel(action);
                const times = group.entries.length;
                const body = (
                  <span className="dash-item-main">
                    <span className="dash-item-title">
                      {label}
                      {times > 1 && ` ×${nf.format(times)}`}
                    </span>
                    <span className="dash-small">
                      {[actor, isSensitiveAdminAction(action) && t("sensitiveAction"), relativeFromNow(locale, createdAt, now)]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                );
                // A run of the same action is one row; its times open under it.
                return (
                  <li key={i} title={action}>
                    {times === 1 ? (
                      <div className="dash-item">{body}</div>
                    ) : (
                      <details>
                        <summary className="dash-item">{body}</summary>
                        <ol className="dash-small pb-3">
                          {group.entries.map((entry, j) => (
                            <li key={j}>{df.format(new Date(entry.createdAt))}</li>
                          ))}
                        </ol>
                      </details>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
        </DashPanel>
      </div>

      <DataFreshnessBar generatedAt={data.generatedAt} />
    </div>
  );
}
