"use client";

import { useEffect, useId, useLayoutEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import { BookPlus, Check, Trash2, X } from "lucide-react";
import type { BookRequest, BookRequestStatus } from "@/app/actions/book-requests";
import { usePresence } from "@/components/admin/shell/usePresence";
import { KindWord, RequestDate, SourceLink, StatusWord } from "./RequestList";

/** Every status a request can be moved to; the one it has is left out. */
const STEPS: { status: BookRequestStatus; icon: React.ElementType; label: string }[] = [
  { status: "rejected", icon: X, label: "reject" },
  { status: "added", icon: BookPlus, label: "markAdded" },
  { status: "approved", icon: Check, label: "approve" },
];

/** The usual next step: it comes last and is the filled button. */
const NEXT: Partial<Record<BookRequestStatus, BookRequestStatus>> = {
  pending: "approved",
  approved: "added",
};

const GAP = 8;
const TOPBAR = 60;
const isPhone = () => window.matchMedia?.("(max-width: 767px)").matches ?? false;

/** Under the button that opened it, or above it, or as near as the window
 *  allows. On a phone the css makes it a sheet and these numbers are unused. */
function place(box: HTMLElement, opener: HTMLElement) {
  const at = opener.getBoundingClientRect();
  const { offsetWidth: w, offsetHeight: h } = box;
  const below = at.bottom + GAP;
  const above = at.top - GAP - h;
  const lowest = window.innerHeight - h - GAP;
  const top = below <= lowest ? below : above >= TOPBAR ? above : lowest;
  // The title is at the start of its row, the icons are at the end.
  const start = at.left < window.innerWidth / 2;
  const left = start ? at.left : at.right - w;
  box.style.setProperty("--req-top", `${Math.max(TOPBAR + GAP, Math.min(top, lowest))}px`);
  box.style.setProperty("--req-left", `${Math.max(GAP, Math.min(left, document.documentElement.clientWidth - w - GAP))}px`);
}

export default function RequestPanel({
  req,
  open,
  opener,
  note,
  onNoteChange,
  busy,
  canUpdate,
  canDelete,
  onClose,
  onSave,
  onDelete,
}: {
  req: BookRequest;
  open: boolean;
  opener: HTMLElement | null;
  note: string;
  onNoteChange: (value: string) => void;
  busy: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  onClose: () => void;
  /** Saves the note, with a new status or with the one the request has. */
  onSave: (status: BookRequestStatus) => void;
  onDelete: () => void;
}) {
  const t = useTranslations("adminBookRequests");
  const id = useId();
  const boxRef = useRef<HTMLDivElement>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const { mounted, state } = usePresence(open);

  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!open || !box || !opener) return;
    const follow = () => place(box, opener);
    follow();
    window.addEventListener("resize", follow);
    window.addEventListener("scroll", follow, true);
    return () => {
      window.removeEventListener("resize", follow);
      window.removeEventListener("scroll", follow, true);
    };
  }, [open, opener]);

  useEffect(() => {
    if (!open) return;
    // On a phone, focusing the field would raise the keyboard over the sheet.
    (isPhone() || !noteRef.current ? boxRef.current : noteRef.current)?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
      if (e.key !== "Tab" || !boxRef.current) return;
      const stops = [...boxRef.current.querySelectorAll<HTMLElement>("a[href], button:not([disabled]), textarea")];
      const at = stops.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey ? at <= 0 : at === stops.length - 1) {
        e.preventDefault();
        stops[e.shiftKey ? stops.length - 1 : 0]?.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!mounted) return null;

  const next = NEXT[req.status];
  const steps = STEPS.filter((s) => s.status !== req.status).sort(
    (a, b) => Number(a.status === next) - Number(b.status === next),
  );
  const changed = note.trim() !== (req.admin_note ?? "");

  return (
    <div className="req-layer" data-state={state} inert={!open}>
      <div className="req-dim" onClick={onClose} />
      <div
        ref={boxRef}
        className="req-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        tabIndex={-1}
      >
        <div className="req-panel-head">
          <div>
            <h2 id={`${id}-title`}>{req.title}</h2>
            <div className="adm-meta">
              <KindWord kind={req.kind} />
            </div>
          </div>
          <button type="button" className="adm-act" aria-label={t("actions.close")} onClick={onClose}>
            <X aria-hidden="true" />
          </button>
        </div>

        <div className="req-panel-body">
          <dl className="req-detail">
            <Fact label={t("table.status")}>
              <StatusWord status={req.status} />
            </Fact>
            {req.author && <Fact label={t("table.author")}>{req.author}</Fact>}
            {req.isbn && <Fact label="ISBN">{req.isbn}</Fact>}
            <Fact label={t("table.requested")}>
              <RequestDate iso={req.created_at} />
            </Fact>
            {req.source_url && (
              <Fact label={t("table.file")}>
                <SourceLink href={req.source_url} />
              </Fact>
            )}
            <Fact label={t("table.reason")}>
              {req.reason ? <span className="req-full">{req.reason}</span> : t("noReason")}
            </Fact>
            {!canUpdate && req.admin_note && (
              <Fact label={t("note.label")}>
                <span className="req-full">{req.admin_note}</span>
              </Fact>
            )}
          </dl>

          {canUpdate && (
            <div className="req-note">
              <label htmlFor={`${id}-note`}>{t("note.label")}</label>
              <textarea
                ref={noteRef}
                id={`${id}-note`}
                rows={2}
                value={note}
                onChange={(e) => onNoteChange(e.target.value)}
                placeholder={t("note.placeholder")}
              />
              <button
                type="button"
                className="adm-link"
                disabled={busy || !changed}
                onClick={() => onSave(req.status)}
              >
                {busy ? t("note.saving") : t("note.save")}
              </button>
            </div>
          )}
        </div>

        {(canUpdate || canDelete) && (
          <div className="req-panel-foot">
            {canDelete && (
              <button type="button" className="adm-link req-delete" disabled={busy} onClick={onDelete}>
                <Trash2 aria-hidden="true" />
                {t("actions.delete")}
              </button>
            )}
            {canUpdate && (
              <div className="req-steps">
                {steps.map(({ status, icon: Icon, label }) => (
                  <button
                    key={status}
                    type="button"
                    className={status === next ? "adm-btn adm-btn--main" : "adm-btn"}
                    disabled={busy}
                    onClick={() => onSave(status)}
                  >
                    <Icon aria-hidden="true" />
                    {t(`actions.${label}`)}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
