"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useTranslations } from "next-intl";
import {
  Archive,
  ArchiveRestore,
  ChartLine,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Eye,
  ImageUp,
  Link2,
  MoreVertical,
  Pencil,
  ShieldCheck,
  ShieldOff,
  Star,
  StarOff,
  Trash2,
  UploadCloud,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import type { EbookRowActions } from "@/components/admin/ebooks/EbookRowParts";
import { useToast } from "@/components/admin/kit";
import { usePresence } from "@/components/admin/shell/usePresence";
import type { EbookListClientRow } from "@/lib/admin/ebooks-shared";
import { assessFeatureEligibility } from "@/lib/books/featured";

type Item = {
  key: string;
  label: string;
  icon: LucideIcon;
  href?: string;
  newTab?: boolean;
  download?: boolean;
  run?: () => void;
  /** Shown but not usable; the label says why. */
  off?: boolean;
  danger?: boolean;
};

const WIDTH = 272;
const EDGE = 8;

/**
 * Everything that can be done with one book. In a portal and `fixed`, so the
 * table never cuts it off; it follows its button while the page scrolls.
 */
export default function EbookActionsMenu({ book, busy, actions }: { book: EbookListClientRow; busy: boolean; actions: EbookRowActions }) {
  const t = useTranslations("adminEbooks.actions");
  const toast = useToast();
  const id = useId();
  const [open, setOpen] = useState(false);
  const { mounted, state } = usePresence(open);
  const [place, setPlace] = useState<React.CSSProperties>({});
  const menuRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const measure = () => {
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    const below = window.innerHeight - rect.bottom - EDGE;
    const above = rect.top - EDGE;
    const up = below < 420 && above > below;
    setPlace({
      left: Math.max(EDGE, Math.min(document.documentElement.clientWidth - WIDTH - EDGE, rect.right - WIDTH)),
      ...(up ? { bottom: window.innerHeight - rect.top + 4 } : { top: rect.bottom + 4 }),
      maxHeight: (up ? above : below) - 4,
      transformOrigin: up ? "100% 100%" : "100% 0",
    });
  };

  useEffect(() => {
    if (!open) return;
    const items = () => [...(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const timer = window.setTimeout(() => items()[0]?.focus({ preventScroll: true }), 0);

    function onPointerDown(e: PointerEvent) {
      const target = e.target as Node;
      if (!menuRef.current?.contains(target) && !buttonRef.current?.contains(target)) setOpen(false);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" || e.key === "Tab") {
        if (e.key === "Escape") e.preventDefault();
        setOpen(false);
        buttonRef.current?.focus();
        return;
      }
      const list = items();
      const at = list.indexOf(document.activeElement as HTMLElement);
      const to = { ArrowDown: at + 1, ArrowUp: at < 0 ? -1 : at - 1, Home: 0, End: -1 }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      list.at(to % list.length)?.focus();
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", measure, true);
    window.addEventListener("resize", measure);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", measure, true);
      window.removeEventListener("resize", measure);
    };
  }, [open]);

  // Focus goes back to the button first, so a dialog the action opens returns
  // it there when it closes.
  function choose(run?: () => void) {
    setOpen(false);
    buttonRef.current?.focus();
    run?.();
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/books/${book.slug}`);
      toast.success(t("linkCopied"));
    } catch {
      toast.error(t("linkCopyFailed"));
    }
  }

  const editPath = `/admin/edit/${book.id}`;
  const published = book.status === "published";
  const verified = Boolean(book.verifiedAt);
  // The rule the server applies again to the live row, so the menu never
  // offers what the server would refuse.
  const canFeature = assessFeatureEligibility({ status: book.status, verifiedAt: book.verifiedAt }).eligible;

  const groups: Item[][] = [
    [
      published
        ? { key: "view", label: t("viewPublic"), icon: Eye, href: `/books/${book.slug}`, newTab: true }
        : { key: "view", label: t("notPublished"), icon: Eye, off: true },
      { key: "analytics", label: t("viewAnalytics"), icon: ChartLine, href: `/admin/books/${book.id}/analytics` },
      { key: "edit", label: t("editMetadata"), icon: Pencil, href: editPath },
      { key: "pdf", label: t("replacePdf"), icon: UploadCloud, href: `${editPath}#replace-pdf` },
      { key: "cover", label: book.coverUrl ? t("replaceCover") : t("uploadCover"), icon: ImageUp, href: `${editPath}#cover` },
      { key: "copy", label: t("copyLink"), icon: Link2, run: copyLink },
      ...(book.hasFile
        ? [{ key: "download", label: t("downloadPdf"), icon: Download, href: `/api/books/${book.slug}/download`, download: true }]
        : []),
    ],
    [
      book.featuredAt
        ? { key: "feature", label: t("unfeatureBook"), icon: StarOff, run: () => actions.onUnfeature(book.id) }
        : canFeature
          ? { key: "feature", label: t("featureBook"), icon: Star, run: () => actions.onFeature(book.id) }
          : { key: "feature", label: t("featureNeedsVerified"), icon: Star, off: true },
      // Checked and published are separate: a book can be live and unchecked,
      // or checked and still a draft.
      verified
        ? { key: "verify", label: t("unverifyMetadata"), icon: ShieldOff, run: () => actions.onUnverify(book.id) }
        : { key: "verify", label: t("verifyMetadata"), icon: ShieldCheck, run: () => actions.onVerify(book.id) },
      ...(!verified && book.status !== "pending_review"
        ? [{ key: "review", label: t("submitForReview"), icon: ClipboardCheck, run: () => actions.onSubmitForReview(book.id) }]
        : []),
    ],
    [
      published
        ? { key: "publish", label: t("unpublish"), icon: XCircle, run: () => actions.onUnpublish(book.id) }
        : { key: "publish", label: t("publish"), icon: CheckCircle2, run: () => actions.onPublish(book.id) },
      book.status === "archived"
        ? { key: "archive", label: t("restore"), icon: ArchiveRestore, run: () => actions.onRestore(book.id) }
        : { key: "archive", label: t("archive"), icon: Archive, run: () => actions.onArchive(book.id) },
    ],
    [{ key: "delete", label: t("delete"), icon: Trash2, danger: true, run: () => actions.onDeleteRequest(book.id, book.title) }],
  ];

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="adm-act"
        disabled={busy}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={t("menuFor", { title: book.title })}
        title={t("more")}
        onClick={() => {
          measure();
          setOpen((v) => !v);
        }}
      >
        <MoreVertical aria-hidden="true" />
      </button>
      {mounted &&
        createPortal(
          <div
            ref={menuRef}
            id={id}
            role="menu"
            aria-label={t("menuFor", { title: book.title })}
            className="ebk-menu"
            data-state={state}
            inert={!open}
            style={{ width: WIDTH, ...place }}
          >
            {groups.map((group, i) => (
              <div key={i} role="group">
                {group.map((item) => (
                  <MenuItem key={item.key} item={item} onChoose={choose} />
                ))}
              </div>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}

function MenuItem({ item, onChoose }: { item: Item; onChoose: (run?: () => void) => void }) {
  const Icon = item.icon;
  const props = {
    role: "menuitem",
    tabIndex: -1,
    className: `ebk-menu-row${item.danger ? " ebk-menu-row--danger" : ""}`,
  };
  const body = (
    <>
      <Icon aria-hidden="true" />
      {item.label}
    </>
  );
  if (item.download) {
    return (
      <a {...props} href={item.href} onClick={() => onChoose()}>
        {body}
      </a>
    );
  }
  if (item.href) {
    return (
      <Link {...props} href={item.href} target={item.newTab ? "_blank" : undefined} onClick={() => onChoose()}>
        {body}
      </Link>
    );
  }
  return (
    <button {...props} type="button" aria-disabled={item.off || undefined} onClick={() => !item.off && onChoose(item.run)}>
      {body}
    </button>
  );
}
