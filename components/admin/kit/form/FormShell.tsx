"use client";

import { useEffect, useRef, useTransition } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowLeft } from "lucide-react";
import PageHeader from "../PageHeader";
import "./styles";
import { useWideContext } from "./use-wide-context";

/**
 * The frame of an admin form: the navy band with the way back and the title,
 * the tabs, then the form with its save bar and, once there is room, a side
 * column.
 *
 * The shell owns the `<form>` element rather than sitting outside it: the
 * action bar's buttons are real `type="submit"` buttons, so they must be inside
 * the form, while the context column must be *outside* it — a button there is
 * not a submit. Only a component that renders both can put each in the right
 * place, and it can only render the context panel once (see `useWideContext`
 * for why once matters).
 *
 * Below 1280px the context panel inlines at the end of the tab panel, where it
 * reads as the last thing in the section rather than a stranded aside.
 */
export default function FormShell({
  backHref,
  backLabel,
  title,
  twoTone = false,
  description,
  headerActions,
  tabs,
  context,
  actions,
  contentKey,
  onSubmit,
  action,
  onFormChange,
  formRef,
  children,
}: {
  backHref: string;
  backLabel: string;
  title: React.ReactNode;
  /** Last word in gold, for a page's own short name ("New Post"), never a record's title. */
  twoTone?: boolean;
  description?: string;
  /** Links and buttons in the band. Outside the form, so never a submit. */
  headerActions?: React.ReactNode;
  /** The tab row (a `FormTabs`), directly under the band. */
  tabs?: React.ReactNode;
  /**
   * Contextual panel for the active tab — SEO preview, validation status, a
   * live card preview. Side column at ≥1280px, inline below the fields otherwise.
   */
  context?: React.ReactNode;
  /** The action bar (a `StickyActionBar`), pinned under the fields. */
  actions?: React.ReactNode;
  /**
   * The active tab's key. Changing it replays the panel's entrance animation.
   *
   * Deliberately NOT used as a React `key` on the panel wrapper, which would be
   * the obvious way to restart a CSS animation: the publication and team forms
   * keep every panel mounted (`hidden` on the inactive ones) so uncontrolled
   * field values survive a tab switch, and remounting the wrapper would wipe
   * every one of them. The animation is retriggered imperatively instead — see
   * the effect below.
   */
  contentKey?: string;
  /**
   * When either `onSubmit` or `action` is given, the column *is* a `<form>`, so
   * submit buttons in `actions` work. `action` is for the server-action forms
   * (the catalog wizards); `onSubmit` for the client-handled ones.
   */
  onSubmit?: (e: React.FormEvent<HTMLFormElement>) => void;
  action?: (formData: FormData) => void | Promise<void>;
  /** Change handler on the form element — the catalog wizards track dirty this way. */
  onFormChange?: React.FormEventHandler<HTMLFormElement>;
  formRef?: React.Ref<HTMLFormElement>;
  children: React.ReactNode;
}) {
  const t = useTranslations("adminForm");
  const wide = useWideContext();
  const panelRef = useRef<HTMLDivElement>(null);
  const [, startTransition] = useTransition();

  /*
    `action` is called from onSubmit, NOT passed as <form action>. React 19
    resets every uncontrolled field once a <form action> function settles —
    success or not — so a save refused by the server (a taken slug, a Koha
    duplicate or conflict) came back as an EMPTY add form, or an edit form
    snapped back to the values it opened with, and "Create anyway" then sent
    nothing. The wizards own their fields; what they typed must survive an
    answer. The FormData is the same, submitter included.
  */
  const submitAction = action
    ? (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        const submitter = (e.nativeEvent as SubmitEvent).submitter;
        const data = new FormData(e.currentTarget, submitter instanceof HTMLElement ? submitter : undefined);
        startTransition(async () => {
          await action(data);
        });
      }
    : undefined;

  /*
    Restart the entrance animation without remounting the children. Removing the
    class, forcing a reflow, then re-adding it is the only way to replay a CSS
    animation on an element that is not being recreated. Under
    prefers-reduced-motion the rule is `animation: none !important`, so this is
    inert rather than needing its own guard.
  */
  useEffect(() => {
    const el = panelRef.current;
    if (!el || contentKey === undefined) return;
    el.classList.remove("tab-panel-in");
    void el.offsetWidth;
    el.classList.add("tab-panel-in");
  }, [contentKey]);

  const isForm = Boolean(onSubmit || action);

  /*
    Two branches rather than a dynamic tag. `<Card onSubmit={…}>` where Card is
    "form" | "div" widens the handler to a div's SubmitEvent and stops type
    checking, and the point of taking `onSubmit` at all is that the submit
    buttons in `actions` are typed against a real form.
  */
  const inner = (
    <>
      <div ref={panelRef} className="af-panel tab-panel-in adm-panel">
        {children}
        {/* Inline context, below the fields it describes. */}
        {context && !wide && <div className="af-inline-aside">{context}</div>}
      </div>

      {actions}
    </>
  );

  return (
    <div className="adm-page af-shell">
      {/* Plain next/link — /admin is outside the locale scheme and
          i18n/navigation would add a /km prefix. */}
      <PageHeader
        breadcrumb={
          <Link href={backHref} className="inline-flex items-center gap-2">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {backLabel}
          </Link>
        }
        title={twoTone ? title : <>{title}</>}
        description={description}
        actions={headerActions}
      />

      {tabs}

      <div className="af-cols" data-aside={context && wide ? "" : undefined}>
        {isForm ? (
          <form
            ref={formRef}
            {...(onSubmit ? { onSubmit } : submitAction ? { onSubmit: submitAction } : {})}
            onChange={onFormChange}
            noValidate
            className="af-main"
          >
            {inner}
          </form>
        ) : (
          <div className="af-main">{inner}</div>
        )}

        {context && wide && (
          <aside className="af-aside" aria-label={t("aside")}>
            <div className="af-stick">{context}</div>
          </aside>
        )}
      </div>
    </div>
  );
}
