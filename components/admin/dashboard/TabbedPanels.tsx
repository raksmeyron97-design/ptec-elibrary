"use client";

import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

/**
 * Lists that share one place on the page, one shown at a time. The panels are
 * rendered on the server and handed in; switching between them asks for
 * nothing. Arrow keys, Home and End move between the tabs.
 */
export default function TabbedPanels({
  label,
  tabs,
}: {
  label: string;
  tabs: { key: string; label: string; panel: ReactNode }[];
}) {
  const id = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(tabs[0]?.key);

  const onKeyDown = (e: KeyboardEvent) => {
    const at = tabs.findIndex((tab) => tab.key === current);
    const next =
      e.key === "ArrowRight"
        ? (at + 1) % tabs.length
        : e.key === "ArrowLeft"
          ? (at - 1 + tabs.length) % tabs.length
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? tabs.length - 1
              : null;
    if (next === null) return;
    e.preventDefault();
    setCurrent(tabs[next].key);
    listRef.current?.querySelectorAll<HTMLButtonElement>("[role=tab]")[next]?.focus();
  };

  return (
    <div className="dash-sec">
      <div ref={listRef} role="tablist" aria-label={label} className="dash-subtabs" onKeyDown={onKeyDown}>
        {tabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            id={`${id}-${tab.key}`}
            aria-controls={`${id}-${tab.key}-panel`}
            aria-selected={tab.key === current}
            tabIndex={tab.key === current ? 0 : -1}
            onClick={() => setCurrent(tab.key)}
            className="dash-navtab"
          >
            {tab.label}
          </button>
        ))}
      </div>
      {tabs.map((tab) => (
        <div
          key={tab.key}
          role="tabpanel"
          id={`${id}-${tab.key}-panel`}
          aria-labelledby={`${id}-${tab.key}`}
          hidden={tab.key !== current}
          className="dash-swap"
        >
          {tab.panel}
        </div>
      ))}
    </div>
  );
}
