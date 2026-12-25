"use client";

import { useEffect, useState } from "react";

/** A section counts as the one being read once its top is this near the window's. */
const NEAR = 140;

/** "On this page", beside the figures from `lg` up. */
export default function MetricsNav({ label, sections }: { label: string; sections: { id: string; label: string }[] }) {
  const [active, setActive] = useState(sections[0].id);
  const ids = sections.map((s) => s.id).join(",");

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const all = ids.split(",");
      const atEnd = window.scrollY > 0 && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      const passed = all.filter((id) => (document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) <= NEAR);
      setActive(atEnd ? all[all.length - 1] : (passed.at(-1) ?? all[0]));
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [ids]);

  return (
    <nav className="bkm-nav" aria-label={label}>
      <p>{label}</p>
      <ul>
        {sections.map((s) => (
          <li key={s.id}>
            <a href={`#${s.id}`} aria-current={s.id === active ? "location" : undefined}>{s.label}</a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
