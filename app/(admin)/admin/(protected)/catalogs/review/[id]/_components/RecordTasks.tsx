"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { Check, Minus } from "lucide-react";
import type { ReviewTask, ReviewTaskId } from "@/lib/catalogs/review-tasks";

/**
 * What the record needs: "Needs 3 tasks", never a percentage. As last SAVED: a
 * fix typed into the form counts once it is saved. What is left comes first.
 */
export default function RecordTasks({
  tasks,
  duplicates,
  canWaive,
  disabled,
  onWaive,
}: {
  tasks: ReviewTask[];
  duplicates: { id: string; title: string; author: string | null; isbn: string | null }[];
  canWaive: boolean;
  disabled: boolean;
  onWaive: (task: ReviewTaskId, waive: boolean) => void;
}) {
  const t = useTranslations("adminCatalog.review");
  const open = tasks.filter((x) => x.state === "open");
  const order = { open: 0, waived: 1, done: 2 };
  const sorted = [...tasks].sort((a, b) => order[a.state] - order[b.state]);
  return (
    <div className="cat-side-part">
      <h3>{open.length ? t("needsTasks", { count: open.length }) : t("noOpenTasks")}</h3>
      <ul className="cat-side-tasks" aria-label={t("taskList")}>
        {sorted.map((task) => (
          <li key={task.id} data-state={task.state}>
            <i aria-hidden="true">
              {task.state === "done" ? <Check /> : task.state === "waived" ? <Minus /> : null}
            </i>
            <div>
              {t(`task.${task.id}`)}{" "}
              <span className={task.state === "open" && task.tier === "blocking" ? "cat-side-bad" : undefined}>
                {task.state === "done"
                  ? t("taskDone")
                  : task.state === "waived"
                    ? t("taskWaived")
                    : task.tier === "blocking"
                      ? t("taskBlocking")
                      : t("taskOpen")}
              </span>
              {task.id === "duplicate" && task.state !== "done" && duplicates.length > 0 && (
                <ul>
                  {duplicates.map((d) => (
                    <li key={d.id}>
                      <Link href={`/admin/catalogs/review/${d.id}`} className="cat-side-link">{d.title}</Link>
                      <span>{[d.author, d.isbn].filter(Boolean).join(", ")}</span>
                    </li>
                  ))}
                </ul>
              )}
              {task.waivable && task.state !== "done" && canWaive && (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onWaive(task.id, task.state === "open")}
                  className="cat-side-link"
                  aria-label={`${t(`task.${task.id}`)}: ${task.state === "open" ? t(`waive.${task.id}`) : t("undoWaive")}`}
                >
                  {task.state === "open" ? t(`waive.${task.id}`) : t("undoWaive")}
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
