"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useCallback } from "react";
import { createPortal } from "react-dom";
import { Bold, Code, Heading1, Heading2, Heading3, ImagePlus, Italic, Link2, List, ListOrdered, Maximize2, Minimize2, Minus, SquareCode, Table, TextQuote, type LucideIcon } from "lucide-react";
import Segments from "@/components/admin/content/Segments";
import { usePresence } from "@/components/admin/shell/usePresence";
import Markdown from "@/app/[locale]/(public)/posts/[slug]/Markdown";

interface Props {
  name?: string;
  value: string;
  onChange: (val: string) => void;
  disabled?: boolean;
  required?: boolean;
  minRows?: number;
  invalid?: boolean;
  /** Optional controlled tab (e.g. a sticky "Preview" button elsewhere on the page). Falls back to internal state when omitted. */
  tab?: Tab;
  onTabChange?: (tab: Tab) => void;
  /** Already-uploaded cover images, offered by the "Insert image" tool. */
  images?: { url: string; alt?: string }[];
}

type Tab = "write" | "preview";

interface Tool {
  id: string;
  icon: LucideIcon;
  action: "wrap" | "line" | "insert";
  prefix: string;
  suffix?: string;
}

const TABLE_TEMPLATE =
  "\n\n| Column 1 | Column 2 |\n| --- | --- |\n| Row 1 | Row 1 |\n| Row 2 | Row 2 |\n\n";

const TOOLS: (Tool | "divider")[] = [
  { id: "h1", icon: Heading1, action: "line", prefix: "#" },
  { id: "h2", icon: Heading2, action: "line", prefix: "##" },
  { id: "h3", icon: Heading3, action: "line", prefix: "###" },
  "divider",
  { id: "bold", icon: Bold, action: "wrap", prefix: "**", suffix: "**" },
  { id: "italic", icon: Italic, action: "wrap", prefix: "*", suffix: "*" },
  { id: "link", icon: Link2, action: "wrap", prefix: "[", suffix: "](url)" },
  "divider",
  { id: "ul", icon: List, action: "line", prefix: "-" },
  { id: "ol", icon: ListOrdered, action: "line", prefix: "1." },
  { id: "quote", icon: TextQuote, action: "line", prefix: ">" },
  "divider",
  { id: "table", icon: Table, action: "insert", prefix: TABLE_TEMPLATE },
  { id: "hr", icon: Minus, action: "insert", prefix: "\n\n---\n\n" },
  { id: "code", icon: Code, action: "wrap", prefix: "`", suffix: "`" },
  { id: "codeblock", icon: SquareCode, action: "wrap", prefix: "```\n", suffix: "\n```" },
];

// Map id → tool for keyboard shortcut lookup
const TOOL_MAP = Object.fromEntries(
  TOOLS.filter((t): t is Tool => t !== "divider").map((t) => [t.id, t])
);

export default function MarkdownEditor({
  name,
  value,
  onChange,
  disabled = false,
  required = false,
  minRows = 14,
  invalid = false,
  tab: controlledTab,
  onTabChange,
  images = [],
}: Props) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [internalTab, setInternalTab] = useState<Tab>("write");
  const tab = controlledTab ?? internalTab;
  const setTab = onTabChange ?? setInternalTab;
  const [imagePickerOpen, setImagePickerOpen] = useState(false);
  const tr = useTranslations("adminPostForm.editor");
  const [isFullscreen, setIsFullscreen] = useState(false);
  const picker = usePresence(imagePickerOpen);
  const pickerRef = useRef<HTMLDivElement>(null);

  const wordCount = value.trim() ? value.trim().split(/\s+/).filter(Boolean).length : 0;
  const charCount = value.length;

  const insertAtCursor = useCallback((text: string) => {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const newValue = value.slice(0, start) + text + value.slice(end);
    onChange(newValue);
    const nextPos = start + text.length;
    setTimeout(() => { el.focus(); el.setSelectionRange(nextPos, nextPos); }, 0);
  }, [value, onChange]);

  const applyTool = useCallback((tool: Tool) => {
    const el = textareaRef.current;
    if (!el) return;

    const start = el.selectionStart;
    const end   = el.selectionEnd;
    const selected = value.slice(start, end);

    let newValue: string;
    let nextStart: number;
    let nextEnd: number;

    if (tool.action === "insert") {
      newValue   = value.slice(0, start) + tool.prefix + value.slice(end);
      nextStart  = start + tool.prefix.length;
      nextEnd    = nextStart;

    } else if (tool.action === "line") {
      const lineStart = value.lastIndexOf("\n", start - 1) + 1;
      const marker    = tool.prefix + " ";
      const rest      = value.slice(lineStart);

      if (rest.startsWith(marker)) {
        // Toggle off — strip the prefix
        newValue  = value.slice(0, lineStart) + rest.slice(marker.length);
        nextStart = Math.max(lineStart, start - marker.length);
        nextEnd   = nextStart;
      } else {
        // Toggle on — prepend prefix
        newValue  = value.slice(0, lineStart) + marker + rest;
        nextStart = start + marker.length;
        nextEnd   = nextStart;
      }

    } else {
      // wrap
      const suffix = tool.suffix ?? tool.prefix;
      newValue  = value.slice(0, start) + tool.prefix + selected + suffix + value.slice(end);
      nextStart = start + tool.prefix.length;
      nextEnd   = nextStart + selected.length;
    }

    onChange(newValue);
    // Restore cursor after React re-render
    setTimeout(() => {
      el.focus();
      el.setSelectionRange(nextStart, nextEnd);
    }, 0);
  }, [value, onChange]);

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    const ctrl = e.ctrlKey || e.metaKey;

    if (ctrl && e.key === "b") { e.preventDefault(); applyTool(TOOL_MAP.bold); }
    if (ctrl && e.key === "i") { e.preventDefault(); applyTool(TOOL_MAP.italic); }
    if (ctrl && e.key === "k") { e.preventDefault(); applyTool(TOOL_MAP.link); }

    // Tab → insert 2 spaces (keeps keyboard nav inside editor)
    if (e.key === "Tab") {
      e.preventDefault();
      const el = e.currentTarget;
      const s  = el.selectionStart;
      onChange(value.slice(0, s) + "  " + value.slice(el.selectionEnd));
      setTimeout(() => { el.focus(); el.setSelectionRange(s + 2, s + 2); }, 0);
    }
  }

  // The list of photos closes on Escape or a click beside it.
  useEffect(() => {
    if (!imagePickerOpen) return;
    function onPointerDown(e: PointerEvent) {
      if (!pickerRef.current?.contains(e.target as Node)) setImagePickerOpen(false);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      e.preventDefault();
      setImagePickerOpen(false);
      pickerRef.current?.querySelector("button")?.focus();
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [imagePickerOpen]);

  // Fullscreen: Escape to exit + a simple focus trap, mirroring the same
  // state-driven overlay pattern used in components/ui/reader/PDFViewer.tsx.
  useEffect(() => {
    if (!isFullscreen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") { if (!e.defaultPrevented) setIsFullscreen(false); return; }
      if (e.key !== "Tab") return;
      const focusables = wrapperRef.current?.querySelectorAll<HTMLElement>(
        "button:not([disabled]), textarea",
      );
      if (!focusables || focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
    document.addEventListener("keydown", onKeyDown);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = "";
    };
  }, [isFullscreen]);

  const editorNode = (
    <div
      ref={wrapperRef}
      role={isFullscreen ? "dialog" : undefined}
      aria-modal={isFullscreen || undefined}
      aria-label={isFullscreen ? tr("fullscreenLabel") : undefined}
      data-full={isFullscreen || undefined}
      data-invalid={invalid || undefined}
      aria-disabled={disabled || undefined}
      className="ct-editor"
    >
      <div className="ct-editor-head">
        <span className="ct-editor-name">
          {tr("content")}
          {required && <span className="af-req" aria-hidden="true">*</span>}
        </span>
        <Segments
          label={tr("content")}
          value={tab}
          onChange={setTab}
          options={[
            { value: "write", label: tr("tab.write") },
            { value: "preview", label: tr("tab.preview") },
          ]}
        />
        <button
          type="button"
          className="adm-act"
          onClick={() => setIsFullscreen((v) => !v)}
          title={isFullscreen ? tr("exitFullscreen") : tr("fullscreen")}
          aria-label={isFullscreen ? tr("exitFullscreen") : tr("fullscreen")}
        >
          {isFullscreen ? <Minimize2 aria-hidden="true" /> : <Maximize2 aria-hidden="true" />}
        </button>
      </div>

      {tab === "write" ? (
        <>
          <div className="ct-editor-tools" role="toolbar" aria-label={tr("toolbar")}>
            {TOOLS.map((item, i) =>
              item === "divider" ? (
                <span key={`sep-${i}`} className="ct-editor-gap" aria-hidden="true" />
              ) : (
                <button key={item.id} type="button" className="adm-act" title={tr(`tools.${item.id}`)} aria-label={tr(`tools.${item.id}`)} onClick={() => applyTool(item)}>
                  <item.icon aria-hidden="true" />
                </button>
              ),
            )}
            <div ref={pickerRef} className="relative">
              <button
                type="button"
                className="adm-act"
                title={tr("insertImage")}
                aria-label={tr("insertImage")}
                aria-haspopup="menu"
                aria-expanded={imagePickerOpen}
                onClick={() => setImagePickerOpen((v) => !v)}
              >
                <ImagePlus aria-hidden="true" />
              </button>
              {picker.mounted && (
                <div role="menu" aria-label={tr("insertImage")} className="adm-pop ct-editor-photos" data-state={picker.state} inert={!imagePickerOpen}>
                  {images.length === 0 ? (
                    <p className="adm-meta">{tr("uploadFirst")}</p>
                  ) : (
                    images.map((img, idx) => (
                      <button
                        key={img.url}
                        type="button"
                        role="menuitem"
                        title={img.alt || tr("imageN", { n: idx + 1 })}
                        aria-label={tr("insertN", { name: img.alt || tr("imageN", { n: idx + 1 }) })}
                        onClick={() => {
                          insertAtCursor(`![${img.alt ?? ""}](${img.url})`);
                          setImagePickerOpen(false);
                        }}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={img.url} alt="" />
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
          <textarea
            ref={textareaRef}
            name={name}
            required={required}
            rows={minRows}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={disabled}
            aria-label={tr("content")}
            aria-invalid={invalid || undefined}
            placeholder={tr("placeholder")}
          />
        </>
      ) : (
        <div className="ct-editor-preview prose-content">
          {value.trim() ? (
            <Markdown content={value} />
          ) : (
            <p className="adm-meta">
              {tr("nothingToPreview")} {tr("switchToWrite")}
            </p>
          )}
        </div>
      )}

      <div className="ct-editor-foot">
        <span>
          {tr("words", { count: wordCount })} · {tr("chars", { count: charCount })}
        </span>
        <span>
          {tr("markdown")}
          {isFullscreen ? tr("escHint") : ""}
        </span>
      </div>
    </div>
  );

  return isFullscreen ? createPortal(editorNode, document.body) : editorNode;
}
