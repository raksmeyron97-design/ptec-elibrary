"use client";

import { useId, useRef, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ChevronDown } from "lucide-react";
import { CountDot, CountPill, groupBadgeOf } from "./NavBadge";
import { usePresence } from "./usePresence";
import type { NavChild, NavNode } from "./types";

type Common = {
  /** Folded to icons only (desktop). Names move into a tip or a side menu. */
  rail: boolean;
  isActive: (href: string) => boolean;
  onNavigate?: () => void;
};

/** The sidebar's list, shared by the desktop sidebar and the phone drawer. */
export default function SidebarNav({
  tree,
  openGroups,
  onToggleGroup,
  ...common
}: Common & {
  tree: NavNode[];
  openGroups: Record<string, boolean>;
  onToggleGroup: (key: string) => void;
}) {
  const t = useTranslations("adminShell.nav");

  return (
    <nav aria-label={t("ariaSections")} className="adm-nav" data-rail={common.rail || undefined}>
      {([undefined, "library", "system"] as const).map((section) => {
        const nodes = tree.filter((node) => node.section === section);
        if (nodes.length === 0) return null;
        return (
          <div key={section ?? "top"}>
            {section &&
              (common.rail ? (
                <hr className="adm-nav-rule" />
              ) : (
                <div className="adm-nav-caption">
                  {t(section === "library" ? "sectionLibrary" : "sectionSystem")}
                </div>
              ))}
            <ul>
              {nodes.map((node) =>
                node.type === "link" ? (
                  <TopLink key={node.href} node={node} {...common} />
                ) : common.rail ? (
                  <RailGroup key={node.key} group={node} {...common} />
                ) : (
                  <Group
                    key={node.key}
                    group={node}
                    open={!!openGroups[node.key]}
                    onToggle={() => onToggleGroup(node.key)}
                    {...common}
                  />
                ),
              )}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}

/**
 * The list scrolls, and a scrolling box clips whatever sticks out of its side.
 * A tip or side menu therefore uses `position: fixed` with a measured top.
 */
function useFlyout(estimatedHeight: number) {
  const ref = useRef<HTMLLIElement>(null);
  const [open, setOpen] = useState(false);
  const [top, setTop] = useState(0);
  const presence = usePresence(open, 140);

  const show = () => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    setTop(Math.max(8, Math.min(rect.top, window.innerHeight - estimatedHeight - 8)));
    setOpen(true);
  };

  return { ref, open, top, presence, show, hide: () => setOpen(false) };
}

function TopLink({
  node,
  rail,
  isActive,
  onNavigate,
}: Common & { node: Extract<NavNode, { type: "link" }> }) {
  const Icon = node.icon;
  const fly = useFlyout(40);

  return (
    <li
      ref={fly.ref}
      onMouseEnter={rail ? fly.show : undefined}
      onMouseLeave={rail ? fly.hide : undefined}
      onFocus={rail ? fly.show : undefined}
      onBlur={rail ? fly.hide : undefined}
    >
      <Link
        href={node.href}
        onClick={onNavigate}
        aria-current={isActive(node.href) ? "page" : undefined}
        aria-label={rail ? node.name : undefined}
        className="adm-row focus-field"
      >
        <Icon className="adm-row-ico" />
        {!rail && <span className="adm-row-name">{node.name}</span>}
        {node.badge && (rail ? <CountDot badge={node.badge} /> : <CountPill badge={node.badge} />)}
      </Link>
      {rail && fly.presence.mounted && (
        <div className="adm-tip" data-state={fly.presence.state} style={{ top: fly.top + 5 }} aria-hidden="true">
          {node.name}
        </div>
      )}
    </li>
  );
}

function Group({
  group,
  open,
  onToggle,
  isActive,
  onNavigate,
}: Common & {
  group: Extract<NavNode, { type: "group" }>;
  open: boolean;
  onToggle: () => void;
}) {
  const Icon = group.icon;
  const panelId = useId();
  const badge = groupBadgeOf(group.children);
  const holdsCurrent = group.children.some((c) => isActive(c.href));

  return (
    <li>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={panelId}
        className="adm-row focus-field"
        data-on={holdsCurrent || undefined}
      >
        <Icon className="adm-row-ico" />
        <span className="adm-row-name">{group.name}</span>
        {!open && badge && <CountDot badge={badge} />}
        <ChevronDown className="adm-row-chev" aria-hidden="true" />
      </button>
      {/* `inert` while closed: the rows stay mounted so the height can animate,
          and must not be reachable with Tab until they are visible. */}
      <div id={panelId} className="adm-fold" data-open={open || undefined} inert={!open}>
        <div>
          <ChildList items={group.children} isActive={isActive} onNavigate={onNavigate} />
        </div>
      </div>
    </li>
  );
}

/** A group in the folded sidebar: hover, focus or press opens a side menu. */
function RailGroup({ group, isActive, onNavigate }: Common & { group: Extract<NavNode, { type: "group" }> }) {
  const Icon = group.icon;
  const badge = groupBadgeOf(group.children);
  const holdsCurrent = group.children.some((c) => isActive(c.href));
  // heading (44px) + rows (36px each) + padding
  const fly = useFlyout(60 + group.children.length * 36);

  return (
    <li
      ref={fly.ref}
      onMouseEnter={fly.show}
      onMouseLeave={fly.hide}
      onFocus={fly.show}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) fly.hide();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") fly.hide();
      }}
    >
      <button
        type="button"
        aria-label={group.name}
        aria-expanded={fly.open}
        onClick={fly.show}
        className="adm-row focus-field"
        data-on={holdsCurrent || undefined}
      >
        <Icon className="adm-row-ico" />
        {badge && <CountDot badge={badge} />}
      </button>
      {fly.presence.mounted && (
        <div className="adm-fly" data-state={fly.presence.state} style={{ top: fly.top }}>
          <div className="adm-fly-box">
            <div className="adm-fly-title">{group.name}</div>
            <ChildList
              items={group.children}
              isActive={isActive}
              onNavigate={() => {
                fly.hide();
                onNavigate?.();
              }}
            />
          </div>
        </div>
      )}
    </li>
  );
}

function ChildList({
  items,
  isActive,
  onNavigate,
}: {
  items: NavChild[];
  isActive: (href: string) => boolean;
  onNavigate?: () => void;
}) {
  return (
    <ul className="adm-sub">
      {items.map((item) => (
        <li key={item.href}>
          <Link
            href={item.href}
            onClick={onNavigate}
            aria-current={isActive(item.href) ? "page" : undefined}
            className="adm-subrow focus-field"
          >
            <span className="adm-row-name">{item.name}</span>
            {item.badge && <CountPill badge={item.badge} />}
          </Link>
        </li>
      ))}
    </ul>
  );
}
