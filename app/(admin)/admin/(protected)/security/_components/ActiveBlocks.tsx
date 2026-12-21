"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import ConfirmDialog from "@/components/admin/kit/ConfirmDialog";
import { unblockClient } from "../actions";

export interface ActiveBlockRow {
  id: string;
  handle: string;
  reason: string;
  incidentReference: string | null;
  /** Formatted on the server, in Phnom Penh time. */
  placed: string;
  until: string;
}

/** The blocks in force, each removable. Removing one is confirmed and audited. */
export default function ActiveBlocks({ blocks }: { blocks: ActiveBlockRow[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [target, setTarget] = useState<ActiveBlockRow | null>(null);
  const [error, setError] = useState<string | null>(null);

  function remove(block: ActiveBlockRow) {
    setError(null);
    startTransition(async () => {
      const result = await unblockClient(block.id);
      setTarget(null);
      if (!result.success) setError(result.error ?? "The block was not removed");
      router.refresh();
    });
  }

  return (
    <>
      <ConfirmDialog
        open={target !== null}
        tone="brand"
        title={`Remove the block on ${target?.handle ?? ""}?`}
        description="Its next request is answered normally. Rate limits still apply."
        confirmLabel="Remove block"
        busy={pending}
        onCancel={() => setTarget(null)}
        onConfirm={() => target && remove(target)}
      />
      {error && (
        <p role="alert" className="mb-3 rounded-lg bg-danger/10 px-3 py-2 text-xs text-danger">
          {error}
        </p>
      )}
      <ul className="divide-y divide-divider">
        {blocks.map((b) => (
          <li key={b.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
            <div className="text-sm">
              <p className="text-text-heading">
                <span className="font-mono">{b.handle}</span> until {b.until}
              </p>
              <p className="text-xs text-text-muted">
                {b.incidentReference ? (
                  <>
                    From{" "}
                    <Link
                      href={`/admin/security/incidents/${b.incidentReference}`}
                      className="focus-field font-mono text-brand hover:underline"
                    >
                      {b.incidentReference}
                    </Link>
                  </>
                ) : (
                  b.reason
                )}{" "}
                · placed {b.placed}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setTarget(b)}
              disabled={pending}
              aria-label={`Remove the block on ${b.handle}`}
              className="focus-field rounded-lg border border-divider px-3 py-1.5 text-xs font-medium text-text-body hover:border-brand/40 disabled:opacity-50"
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
