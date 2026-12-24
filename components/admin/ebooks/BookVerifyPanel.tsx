"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { ShieldCheck, ShieldOff } from "lucide-react";
import { useToast } from "@/components/admin/kit";
import {
  ReviewDashboard,
  ButtonBusy,
  BTN_PRIMARY,
  BTN_SECONDARY,
  BTN_DANGER,
  type ReviewFinding,
  type ReviewTone,
} from "@/components/admin/kit/form";
import { dateTimeFormat } from "@/components/admin/dashboard/formatters";
import { evaluateQuality, type ChecklistItem } from "@/lib/metadata-quality";
import { verifyEbook, unverifyEbook, submitEbookForReview } from "@/app/actions/ebooks";

/**
 * Verification & quality panel for the e-book editor.
 *
 * Why this exists as its own tab rather than a line in the SEO panel: the
 * verified stamp is the only editorial signal on this form with *public*
 * consequences — it drives the "Verified by librarian" badge, removes the
 * "not yet verified" warning from the citation box, and admits the record to
 * the OAI-PMH feed. It deserves the same shape every other content type in
 * this panel gives publishing (ReviewDashboard + an action row), not a
 * checkbox.
 *
 * The findings are evaluated from the *live* form values so the librarian can
 * see a gap close as they fix it; the action itself always runs against the
 * saved row, which is why an unsaved form blocks the button rather than
 * silently verifying yesterday's metadata.
 */

/** The tab that resolves a checklist item. Everything but the cover is a field
 *  of the book. */
const tabOf = (key: string): "files" | "details" => (key === "cover" ? "files" : "details");

function toneOf(item: ChecklistItem): ReviewTone {
  if (item.required && item.status === "missing") return "blocking";
  if (item.status === "weak") return "warning";
  return "recommendation";
}

export type VerifyRow = Record<string, unknown>;

export default function BookVerifyPanel({
  bookId,
  row,
  status,
  verifiedAt,
  verifierName,
  dirty,
  onNavigate,
}: {
  bookId: string;
  /** Live form values shaped like a books row, for evaluateQuality(). */
  row: VerifyRow;
  status: string;
  verifiedAt: string | null;
  verifierName: string | null;
  /** True while the form holds unsaved edits or a queued upload. */
  dirty: boolean;
  onNavigate: (tab: "files" | "details" | "seo") => void;
}) {
  const t = useTranslations("adminEbooks.verify");
  const locale = useLocale();
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState<null | "verify" | "unverify" | "submit">(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const quality = evaluateQuality("book", row);

  const findings: Record<ReviewTone, ReviewFinding[]> = {
    blocking: [],
    warning: [],
    recommendation: [],
  };
  for (const item of quality.items) {
    if (item.status === "ok") continue;
    /* The citation line only repeats a missing title, author or year, and the
       source has no field on this form. */
    const tab = item.key === "citation" || item.key === "source" ? null : tabOf(item.key);
    const label = t(`item.${item.key}` as "item.title");
    findings[toneOf(item)].push({
      id: item.key,
      message:
        item.status === "missing"
          ? t("missing", { item: label })
          : `${label} — ${t(`weak.${item.key}` as "weak.year")}`,
      onNavigate: tab ? () => onNavigate(tab) : undefined,
      navigateLabel: tab ? t(`tab.${tab}`) : undefined,
    });
  }

  const blocked = findings.blocking.length > 0;
  const isVerified = Boolean(verifiedAt);

  async function run(kind: "verify" | "unverify" | "submit") {
    setBusy(kind);
    setActionError(null);
    try {
      const result =
        kind === "verify"
          ? await verifyEbook(bookId)
          : kind === "unverify"
            ? await unverifyEbook(bookId)
            : await submitEbookForReview(bookId);
      if (!result.success) {
        setActionError(result.error ?? t("failed"));
        return;
      }
      toast.success(t(`done.${kind}`));
      startTransition(() => router.refresh());
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t("failed"));
    } finally {
      setBusy(null);
    }
  }

  /* Chrome has no Khmer date data, so the date is worded by the admin's own
     formatter, the same on the server and in the browser. */
  const day = verifiedAt ? dateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric" }).format(new Date(verifiedAt)) : "";
  const verifiedLine = verifierName
    ? t("verifiedBy", { date: day, name: verifierName })
    : t("verifiedOn", { date: day });

  // Reasons the verify button cannot fire, most important first. The server
  // re-checks all of them; this is only so the librarian is told which one.
  const verifyBlockedReason = blocked
    ? t("needFields")
    : dirty
      ? t("needSave")
      : null;

  return (
    <ReviewDashboard
      findings={findings}
      verdictReady={!blocked}
      readyTitle={isVerified ? t("verified") : t("ready")}
      readyBody={isVerified ? `${verifiedLine} ${t("verifiedBody")}` : t("readyBody")}
      blockedTitle={t("notReady")}
    >
      {/* What the stamp actually does, stated once. A librarian pressing this
          is making a public claim and should know its blast radius. */}
      <section className="border-t border-divider pt-5">
        <h3 className="af-h">{t("effect.title")}</h3>
        <ul className="mt-2 list-disc ps-5 text-[16px] leading-relaxed">
          <li>{t("effect.badge")}</li>
          <li>{t("effect.citation")}</li>
          <li>{t("effect.feed")}</li>
        </ul>
        <p className="adm-meta mt-2">{t("effect.separate")}</p>
      </section>

      {actionError && <p role="alert" className="af-note af-note--bad">{actionError}</p>}

      <div className="flex flex-wrap items-center gap-3">
        {isVerified ? (
          <button type="button" disabled={busy !== null} onClick={() => run("unverify")} className={BTN_DANGER}>
            {busy === "unverify" ? (
              <ButtonBusy label={t("removing")} />
            ) : (
              <>
                <ShieldOff className="h-4 w-4" aria-hidden="true" />
                {t("remove")}
              </>
            )}
          </button>
        ) : (
          <>
            <button
              type="button"
              disabled={busy !== null || blocked || dirty}
              onClick={() => run("verify")}
              aria-describedby={verifyBlockedReason ? "verify-blocked-reason" : undefined}
              className={BTN_PRIMARY}
            >
              {busy === "verify" ? (
                <ButtonBusy label={t("verifying")} />
              ) : (
                <>
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  {t("verify")}
                </>
              )}
            </button>
            <button
              type="button"
              disabled={busy !== null || status === "pending_review"}
              onClick={() => run("submit")}
              className={BTN_SECONDARY}
            >
              {busy === "submit" ? (
                <ButtonBusy label={t("submitting")} />
              ) : status === "pending_review" ? (
                t("inQueue")
              ) : (
                t("submit")
              )}
            </button>
            {verifyBlockedReason && (
              <p id="verify-blocked-reason" className="adm-meta">{verifyBlockedReason}</p>
            )}
          </>
        )}
      </div>
    </ReviewDashboard>
  );
}
