"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowRight, Ban, Check, EyeOff } from "lucide-react";
import { ConfirmDialog, useToast } from "@/components/admin/kit";
import { useCan } from "@/components/admin/access/AdminCapabilities";
import { ignoreRetiredUrl, markRetiredUrlGone, redirectRetiredUrl, type RetiredUrlResult } from "@/app/actions/retired-urls";
import { GONE_REASONS, type GoneReason, type Suggestion } from "@/lib/url-redirects/queue";
import Successor from "./Successor";
import SuccessorSearch from "./SuccessorSearch";

export type UIPendingRow = {
  path: string;
  recordType: "book" | "thesis" | "subject";
  title: string | null;
  cause: "deleted" | "unpublished" | "seeded";
  note: string | null;
  /** `title: null` when the suggested record is not live now. */
  suggested: { path: string; title: string | null; coverUrl: string | null } | null;
  retiredLabel: string | null;
  resolvedElsewhere: boolean;
  suggestions: (Suggestion & { coverUrl: string | null })[];
};

/** One address that stopped working on the left, what to do with it on the right. */
export default function PendingRow({ row, canResolve }: { row: UIPendingRow; canResolve: boolean }) {
  const t = useTranslations("adminRetiredUrls");
  const toast = useToast();
  const router = useRouter();
  const allowed = useCan("books.retiredUrls.resolve") && canResolve;
  const [pending, startTransition] = useTransition();
  const [goneOpen, setGoneOpen] = useState(false);
  const [goneReason, setGoneReason] = useState<GoneReason>("withdrawn");
  const [searchOpen, setSearchOpen] = useState(false);
  const id = useId();

  function settle(result: RetiredUrlResult, success: string) {
    if (result.success) {
      toast.success(success);
      router.refresh();
    } else {
      toast.error(t(`errors.${result.code}`));
    }
  }

  function redirectTo(target: string) {
    startTransition(async () => {
      settle(await redirectRetiredUrl({ path: row.path, target }), t("toast.redirected", { target }));
    });
  }

  function confirmGone() {
    startTransition(async () => {
      const result = await markRetiredUrlGone({ path: row.path, reason: goneReason });
      setGoneOpen(false);
      settle(result, t("toast.gone"));
    });
  }

  function ignore() {
    startTransition(async () => {
      settle(await ignoreRetiredUrl({ path: row.path }), t("toast.ignored"));
    });
  }

  const basisOf = (s: Suggestion) => t(`basis.${s.basis}`, { score: Math.round(s.score) });
  const { suggested } = row;
  // The suggested record is usually among the similar ones too: it is shown
  // once, with the reason it matched.
  const suggestedMatch = row.suggestions.find((s) => s.path === suggested?.path);
  const similar = row.suggestions.filter((s) => s !== suggestedMatch);

  return (
    <li aria-busy={pending || undefined}>
      <div className="ebk-retired-what">
        <h2 className="adm-title" dir="auto">
          {row.path}
        </h2>
        {row.title && (
          <div className="ebk-soft" dir="auto">
            {row.title}
          </div>
        )}
        <div className="adm-meta">
          {[t(`recordType.${row.recordType}`), t(`cause.${row.cause}`), row.retiredLabel && t("retiredOn", { date: row.retiredLabel })]
            .filter(Boolean)
            .join(" · ")}
        </div>
        {row.resolvedElsewhere && <div className="adm-word adm-word--ok">{t("resolvedElsewhere")}</div>}
        {row.note && (
          <div className="adm-meta" dir="auto">
            {row.note}
          </div>
        )}
      </div>

      <div className="ebk-retired-next">
        {suggested && (
          <>
            <div className="adm-meta">{t("suggestedLabel")}</div>
            <Successor
              path={suggested.path}
              title={suggested.title}
              coverUrl={suggested.coverUrl}
              note={suggestedMatch && basisOf(suggestedMatch)}
            >
              {allowed && (
                <button type="button" className="adm-btn adm-btn--main" disabled={pending} onClick={() => redirectTo(suggested.path)}>
                  <Check aria-hidden="true" />
                  {t("actions.confirmSuggested")}
                </button>
              )}
            </Successor>
          </>
        )}

        {similar.length > 0 && (
          <>
            <div className="adm-meta">{t("similarLabel")}</div>
            <ul>
              {similar.map((s) => (
                <li key={s.path}>
                  <Successor path={s.path} title={s.title} coverUrl={s.coverUrl} note={basisOf(s)}>
                    {allowed && (
                      <button type="button" className="adm-link" disabled={pending} onClick={() => redirectTo(s.path)}>
                        <ArrowRight aria-hidden="true" />
                        {t("actions.redirectHere")}
                      </button>
                    )}
                  </Successor>
                </li>
              ))}
            </ul>
          </>
        )}

        {allowed && (
          <>
            <div className="ebk-retired-actions">
              <button
                type="button"
                className="adm-link"
                aria-expanded={searchOpen}
                aria-controls={searchOpen ? `${id}-search` : undefined}
                onClick={() => setSearchOpen((v) => !v)}
              >
                <ArrowRight aria-hidden="true" />
                {t("actions.redirectTo")}
              </button>
              <button type="button" className="adm-link ebk-quiet" disabled={pending} onClick={ignore}>
                <EyeOff aria-hidden="true" />
                {t("actions.ignore")}
              </button>
              <button type="button" className="adm-link ebk-red" disabled={pending} onClick={() => setGoneOpen(true)}>
                <Ban aria-hidden="true" />
                {t("actions.gone")}
              </button>
            </div>
            {searchOpen && <SuccessorSearch id={`${id}-search`} path={row.path} busy={pending} onChoose={redirectTo} />}
          </>
        )}
      </div>

      <ConfirmDialog
        open={goneOpen}
        title={t("goneDialog.title")}
        tone="danger"
        confirmLabel={t("goneDialog.confirm")}
        busyLabel={t("goneDialog.busy")}
        busy={pending}
        onCancel={() => setGoneOpen(false)}
        onConfirm={confirmGone}
        description={
          <div className="ebk-explain">
            <p>{t("goneDialog.body", { path: row.path })}</p>
            <fieldset>
              <legend>{t("goneDialog.reasonLegend")}</legend>
              {GONE_REASONS.map((reason) => (
                <label key={reason} className="ebk-radio">
                  <input
                    type="radio"
                    name={`${id}-reason`}
                    value={reason}
                    checked={goneReason === reason}
                    onChange={() => setGoneReason(reason)}
                  />
                  {t(`goneReason.${reason}`)}
                </label>
              ))}
            </fieldset>
            <p className="adm-meta">{t("goneDialog.private")}</p>
          </div>
        }
      />
    </li>
  );
}
