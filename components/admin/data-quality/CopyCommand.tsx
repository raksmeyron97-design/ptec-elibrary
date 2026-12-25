"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { useTranslations } from "next-intl";

/** A command for the technical team, with a button that copies it. */
export default function CopyCommand({ command }: { command: string }) {
  const t = useTranslations("adminDataQuality.files");
  const [copied, setCopied] = useState(false);
  return (
    <div className="ains-code">
      <code>{command}</code>
      <button
        type="button"
        className="adm-act"
        aria-label={t("copy")}
        title={t("copy")}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(command);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          } catch {
            // The command is on the page to select by hand.
          }
        }}
      >
        {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
      </button>
      <span role="status" className="sr-only">
        {copied ? t("copied") : ""}
      </span>
    </div>
  );
}
