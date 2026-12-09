// components/about/CommitteeMessage.tsx
//
// The Head's message on /about/committee, inside "About the committee".
//
// It renders only when resolveHeadMessage() (lib/committee/presentation.ts)
// says so: text the library supplied AND a signer who resolves to a published
// seat. The signer's name, role and portrait are read from that seat — never
// typed into the page — so a signer who leaves the committee takes the
// signature with them.

import Image from "next/image";

import type { AboutLocale } from "@/lib/about/format";
import { rosterHeadline, rosterName } from "@/lib/about/roster";
import { committeeInitials } from "@/lib/committee/public";
import type { ResolvedHeadMessage } from "@/lib/committee/presentation";
import { SubHeading } from "./primitives";

export type CommitteeMessageCopy = {
  messageHeading: string;
  signoff: string;
  department: string;
  college: string;
};

export default function CommitteeMessage({
  locale,
  copy,
  message,
}: {
  locale: AboutLocale;
  copy: CommitteeMessageCopy;
  message: ResolvedHeadMessage;
}) {
  const { signer } = message;
  const name = rosterName(signer, locale);
  const role = rosterHeadline(signer, locale);

  return (
    <div className="mt-10 grid gap-6 border-t border-divider pt-8 sm:grid-cols-[minmax(0,1fr)_9rem] sm:gap-10">
      {/* Source order puts the portrait first, so it sits above the letter on
          a phone; on a wider screen it moves to the right of the text. */}
      <div className="sm:order-2">
        <div className="relative aspect-[4/5] w-28 overflow-hidden rounded-[10px] bg-surface-brand-soft sm:w-36">
          {signer.photo_url ? (
            <Image
              src={signer.photo_url}
              alt={signer.photo_alt ?? ""}
              fill
              sizes="144px"
              className="object-cover object-top"
            />
          ) : (
            <span aria-hidden="true" className="flex size-full items-center justify-center font-record text-[32px] font-semibold text-brand">
              {committeeInitials(signer)}
            </span>
          )}
        </div>
      </div>

      <div className="min-w-0 sm:order-1">
        <SubHeading>{copy.messageHeading}</SubHeading>
        {/* The reader's language where the library supplied it, otherwise the
            other one — tagged with its own lang either way. */}
        <div lang={message.lang} className="about-copy about-measure mt-3 space-y-4 text-[16px] text-text-body">
          {message.paragraphs.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </div>

        <div className="mt-6 text-[15px] leading-[1.7] text-text-body">
          <p>{copy.signoff}</p>
          {name && (
            <p lang={name.primary.lang} className="mt-2 font-record text-[18px] font-semibold text-brand">
              {name.primary.text}
            </p>
          )}
          {role && <p lang={role.lang}>{role.text}</p>}
          <p className="text-text-muted">{copy.department}</p>
          <p className="text-text-muted">{copy.college}</p>
        </div>
      </div>
    </div>
  );
}
