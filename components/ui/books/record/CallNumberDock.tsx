"use client";
// The catalogue record's phone dock: the call number, its Copy button and the
// assistant, once the borrow card has scrolled away. The assistant's floating
// button steps aside on this page (lib/nav/shell-routes.ts), so the card
// carries the same entry point while it is on screen.

import FloatingDock from "@/components/ui/glass/FloatingDock";
import { AskAboutBookButton } from "@/components/ui/books/MobileReadDock";
import CopyCallNumber from "./CopyCallNumber";

export default function CallNumberDock({
  watchId,
  callNumber,
  status,
  copyLabel,
  copiedLabel,
  askLabel,
}: {
  watchId: string;
  callNumber: string;
  status: string;
  copyLabel: string;
  copiedLabel: string;
  askLabel: string;
}) {
  return (
    <FloatingDock watchId={watchId} revealAfterPassed variant="bar" className="lg:hidden">
      <div className="min-w-0 flex-1">
        <p className="truncate font-record text-[19px] font-bold leading-[1.3] text-brand">{callNumber}</p>
        <p className="truncate text-[13px] leading-[1.5] text-text-muted">{status}</p>
      </div>
      <CopyCallNumber value={callNumber} label={copyLabel} copiedLabel={copiedLabel} />
      <AskAboutBookButton label={askLabel} />
    </FloatingDock>
  );
}
