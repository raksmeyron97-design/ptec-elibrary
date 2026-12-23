"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Loader2 } from "lucide-react";

import DrawnTick from "@/components/ui/core/DrawnTick";
import { PRIMARY } from "./styles";

type Face = { icon?: React.ReactNode; text: string };

/**
 * A button's label that changes while it works. Every face it can show takes
 * the same cell, so the button is as wide as the longest and never jumps. Only
 * the shown one is drawn, read out and, for a spinner, moving.
 */
export function SteadyLabel({ show, faces }: { show: string; faces: Record<string, Face> }) {
  return (
    <span className="grid justify-items-center [&>*]:[grid-area:1/1]">
      {Object.entries(faces).map(([name, face]) => {
        const on = name === show;
        return (
          <span key={name} aria-hidden={!on || undefined} className={`inline-flex items-center gap-2 ${on ? "" : "invisible"}`}>
            {face.icon && <span className="inline-flex h-4 w-4 shrink-0">{on && face.icon}</span>}
            {face.text}
          </span>
        );
      })}
    </span>
  );
}

export const SPINNER = <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />;

/** True for two seconds after `show()`, which is called only once the server has said the work is saved. */
export function useSavedTick(): [boolean, () => void] {
  const [on, setOn] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const show = useCallback(() => {
    clearTimeout(timer.current);
    setOn(true);
    timer.current = setTimeout(() => setOn(false), 2000);
  }, []);
  return [on, show];
}

/** The form's one main button: its verb, then "Saving…", then a tick and "Saved". */
export function SaveButton({
  label,
  phase,
  uploading,
  saved,
  disabled,
}: {
  label: string;
  phase: "idle" | "uploading" | "saving";
  /** What it says while a file goes up first, where the form has one. */
  uploading?: string;
  /** From useSavedTick, and false again as soon as something is unsaved. */
  saved: boolean;
  disabled: boolean;
}) {
  const t = useTranslations("adminJournals");
  const done = saved && phase === "idle";
  return (
    <button type="submit" className={`${PRIMARY} ${done ? "opacity-100!" : ""}`} disabled={disabled || phase !== "idle"}>
      <SteadyLabel
        show={phase !== "idle" ? phase : done ? "saved" : "idle"}
        faces={{
          idle: { text: label },
          ...(uploading ? { uploading: { icon: SPINNER, text: uploading } } : {}),
          saving: { icon: SPINNER, text: t("saving") },
          saved: { icon: <DrawnTick className="adm-tick h-4 w-4" />, text: t("savedShort") },
        }}
      />
    </button>
  );
}

/** True once `name` has changed: the first panel is simply there, a chosen one arrives. */
export function useHasMoved(name: string): boolean {
  const [first] = useState(name);
  const [moved, setMoved] = useState(false);
  if (!moved && name !== first) setMoved(true);
  return moved;
}

export const PANEL_IN = "tab-panel-in adm-panel";

/** The content of a tab that is an address of its own. */
export function TabContent({ name, children }: { name: string; children: React.ReactNode }) {
  const moved = useHasMoved(name);
  return (
    <div key={name} className={moved ? PANEL_IN : undefined}>
      {children}
    </div>
  );
}

/**
 * Lines of a to-do list that stay where they are. Every item that was open
 * since the page was opened is kept, in its place, so one that is dealt with
 * can get its tick instead of vanishing under the reader's eyes.
 */
export function useStayingLines<T>(open: readonly T[], keyOf: (item: T) => string): T[] {
  const [lines, setLines] = useState<readonly T[]>(open);
  const known = new Set(lines.map(keyOf));
  const added = open.filter((item) => !known.has(keyOf(item)));
  if (added.length > 0) setLines([...lines, ...added]);
  // The newest wording of a line that is still open.
  const now = new Map(open.map((item) => [keyOf(item), item]));
  return [...lines, ...added].map((item) => now.get(keyOf(item)) ?? item);
}

/** A line that has been dealt with: the same words, with a tick where the ring was. */
export function DoneLine({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  const t = useTranslations("adminJournals");
  return (
    <p className={`flex items-center gap-2.5 py-1 text-sm text-text-body ${className}`}>
      <DrawnTick className="adm-tick -mx-[3px] h-4 w-4 shrink-0 text-success" />
      <span className="min-w-0">
        {children}
        <span className="sr-only"> ({t("lineDone")})</span>
      </span>
    </p>
  );
}
