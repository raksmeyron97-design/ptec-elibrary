"use client";

// The assistant's button, on every public page, and the panel it opens. The
// panel is a chunk of its own: a reader who never asks never downloads it.

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { ASK_OPEN_EVENT, type AskOpenDetail } from "@/lib/ask/open";
import { resourceContext } from "@/lib/ask/resource-context";
import { setDraft, setOpen, setRecord, useAssistant } from "@/lib/ask/assistant-store";
import { assistantFabHidden, assistantFabHiddenOnPhone, isAssistantRoute } from "@/lib/nav/shell-routes";
import AssistantIcon from "./AssistantIcon";

const AssistantPanel = dynamic(() => import("./AssistantPanel"), { ssr: false });

export default function AssistantLauncher() {
  const t = useTranslations("ask");
  const pathname = usePathname() ?? "";
  const { open } = useAssistant();
  const [used, setUsed] = useState(false);
  const fullPage = isAssistantRoute(pathname);
  const context = resourceContext(pathname);
  const slug = context?.slug;
  const slugType = context?.slugType;

  // The full page chooses its own record, from its address.
  useEffect(() => {
    if (!fullPage) setRecord(slug && slugType ? { slug, slugType } : null);
  }, [fullPage, slug, slugType]);

  // Other surfaces open the assistant through lib/ask/open.ts. A prompt only
  // pre-fills the box: sending spends one of the reader's questions, so that
  // stays the reader's own tap.
  useEffect(() => {
    const onOpen = (event: Event) => {
      const prompt = (event as CustomEvent<AskOpenDetail>).detail?.prompt?.trim();
      if (prompt) setDraft(prompt.slice(0, 500));
      setOpen(true);
    };
    window.addEventListener(ASK_OPEN_EVENT, onOpen);
    return () => window.removeEventListener(ASK_OPEN_EVENT, onOpen);
  }, []);

  // Kept mounted once opened, so closing can animate.
  if (open && !used) setUsed(true);
  if (fullPage) return null;

  return (
    <>
      {used && <AssistantPanel context={context} />}
      {!open && !assistantFabHidden(pathname) && (
        <button
          type="button"
          data-ask-launcher
          onClick={() => setOpen(true)}
          aria-label={t("open")}
          className={`above-tabbar fixed bottom-[calc(var(--ptec-mobile-nav-clearance)+0.75rem)] right-4 z-40 h-13 min-w-13 items-center justify-center gap-2 rounded-full bg-gold-500 text-[15px] font-semibold text-blue-950 shadow-[0_10px_28px_rgba(11,21,48,0.25),0_3px_8px_rgba(11,21,48,0.16)] transition-[background-color,box-shadow] duration-200 hover:bg-gold-400 lg:bottom-5 lg:right-5 lg:h-12 lg:rounded-lg lg:px-5 ${assistantFabHiddenOnPhone(pathname) ? "hidden lg:flex" : "flex"}`}
        >
          <AssistantIcon className="size-6 lg:size-5" />
          <span className="hidden lg:inline">{t("title")}</span>
        </button>
      )}
    </>
  );
}
