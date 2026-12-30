"use client";

import { useTranslations } from "next-intl";
import { Lock, Quote } from "lucide-react";
import FloatingDock from "@/components/ui/glass/FloatingDock";
import BookmarkButton from "@/components/ui/detail/BookmarkButton";
import AssistantIcon from "@/components/ui/assistant/AssistantIcon";
import { openLibraryAssistant } from "@/lib/ask/open";
import type { ThesisAccess } from "@/lib/theses/access";
import ReadOnlineButton from "./ReadOnlineButton";
import { useThesisAccess } from "./useThesisAccess";
import { BUTTON_PRIMARY, BUTTON_SECONDARY } from "@/components/ui/record/styles";
import { ACCESS_PANEL_ID } from "./styles";

const VERB = `${BUTTON_PRIMARY} min-w-0 flex-1`;
const FALLBACK = `${BUTTON_SECONDARY} min-w-0 flex-1`;
const ICON =
  "focus-field flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-border-strong bg-bg-surface text-text-heading transition-colors hover:border-brand hover:text-brand [&_svg]:size-5";

/**
 * Phones only: the reading action's verb, kept within reach once the action
 * has scrolled away (FloatingDock watches it, and steps aside at the footer).
 * It repeats the action's answer from the same hook, so it can no more offer a
 * refused PDF than the action can.
 *
 * A plain bar: the primary button, Save, and the assistant's entry point — on
 * a thesis page the floating assistant button steps aside on phones (lib/nav/
 * shell-routes.ts), as it does on book and article pages, so there is one
 * floating control per corner. The assistant scopes itself to this thesis
 * from the URL.
 */
export default function ActionDock({
  id,
  recordAccess,
  signInHref,
}: {
  id: string;
  recordAccess: ThesisAccess;
  signInHref: string;
}) {
  const t = useTranslations("thesisDetail");
  const tReader = useTranslations("reader");
  const { access, pending } = useThesisAccess(id, recordAccess);
  const verb = !pending && (access.canRead || access.state === "sign_in");

  return (
    <FloatingDock watchId={ACCESS_PANEL_ID} variant="bar" className="lg:hidden">
      {verb && access.canRead && <ReadOnlineButton className={VERB} />}
      {verb && !access.canRead && (
        <a href={signInHref} className={VERB}>
          <Lock aria-hidden="true" />
          <span className="truncate">{tReader("signInToRead")}</span>
        </a>
      )}
      {!verb && (
        // No full text to offer this reader: citing is the next useful thing.
        <a href="#cite" className={FALLBACK}>
          <Quote aria-hidden="true" />
          <span className="truncate">{t("cite")}</span>
        </a>
      )}
      <BookmarkButton
        id={id}
        contentType="thesis"
        plain
        iconLabel={{ save: t("bookmark"), remove: t("saved") }}
        className={ICON}
      />
      <button
        type="button"
        onClick={() => openLibraryAssistant()}
        aria-label={t("askAboutThesis")}
        title={t("askAboutThesis")}
        className={ICON}
      >
        <AssistantIcon />
      </button>
    </FloatingDock>
  );
}
