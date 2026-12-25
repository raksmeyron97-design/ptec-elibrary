"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import ConfirmDialog from "@/components/admin/kit/ConfirmDialog";
import { unblockClient } from "../actions";
import { useSecurityError } from "./useSecurityError";

export interface ActiveBlockRow {
  id: string;
  handle: string;
  reason: string;
  incidentReference: string | null;
  /** Written on the server, in Phnom Penh time and the reader's language. */
  placed: string;
  until: string;
}

/** The blocks in force, each removable. Removing one is confirmed and audited. */
export default function ActiveBlocks({ blocks }: { blocks: ActiveBlockRow[] }) {
  const t = useTranslations("adminSecurity.blocks");
  const say = useSecurityError();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [target, setTarget] = useState<ActiveBlockRow | null>(null);
  const [error, setError] = useState<string | null>(null);

  function remove(block: ActiveBlockRow) {
    setError(null);
    startTransition(async () => {
      const result = await unblockClient(block.id);
      setTarget(null);
      if (!result.success) setError(result.error ? say(result.error) : t("failed"));
      router.refresh();
    });
  }

  return (
    <>
      <ConfirmDialog
        open={target !== null}
        tone="brand"
        title={t("ask", { handle: target?.handle ?? "" })}
        description={t("askBody")}
        confirmLabel={t("confirm")}
        busy={pending}
        onCancel={() => setTarget(null)}
        onConfirm={() => target && remove(target)}
      />
      {error && (
        <p role="alert" className="ains-note ains-note--bad">
          {error}
        </p>
      )}
      <ul className="ains-list">
        {blocks.map((block) => (
          <li key={block.id}>
            <div className="min-w-0">
              <p className="adm-title">{t("list", { handle: block.handle, until: block.until })}</p>
              <p className="adm-meta">
                {block.incidentReference
                  ? t.rich("from", {
                      reference: block.incidentReference,
                      a: (words) => (
                        <Link href={`/admin/security/incidents/${block.incidentReference}`} className="sec-ref">
                          {words}
                        </Link>
                      ),
                    })
                  : block.reason}
                {" · "}
                {block.placed}
              </p>
            </div>
            <button
              type="button"
              className="adm-link"
              onClick={() => setTarget(block)}
              disabled={pending}
              aria-label={t("remove", { handle: block.handle })}
            >
              {t("confirm")}
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
