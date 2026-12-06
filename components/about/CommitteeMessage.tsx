// components/about/CommitteeMessage.tsx
//
// §1 of /about/committee: the eyebrow, the two-tone heading, the committee's
// purpose in one sentence — and, when the library has supplied one, the
// Head's message as a signed letter.
//
// The letter is attributed to a real person, so nothing about it is written
// here. Its paragraphs come from COMMITTEE_HEAD_MESSAGE (lib/about/content.ts)
// and its signature from the signer's published committee seat, resolved by
// resolveHeadMessage(); when either is missing the page shows the intro alone.
//
// A server component; nothing here is interactive.

import Image from "next/image";
import { Landmark } from "lucide-react";

import type { AboutLocale } from "@/lib/about/format";
import { rosterHeadline, rosterName } from "@/lib/about/roster";
import { committeeInitials } from "@/lib/committee/public";
import type { ResolvedHeadMessage } from "@/lib/committee/presentation";

export type CommitteeMessageCopy = {
  eyebrow: string;
  headlineLead: string;
  headlineAccent: string;
  purpose: string;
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
  message: ResolvedHeadMessage | null;
}) {
  return (
    <section id="message" aria-labelledby="message-heading" className="scroll-mt-24">
      <p className="about-eyebrow flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-gold-700 dark:text-gold-300">
        <Landmark className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{copy.eyebrow}</span>
      </p>
      {/* Two tones, one heading: the accent half is a span, so the heading's
          accessible name is the whole phrase. Khmer writes the phrase with no
          space between the two words; English needs one. Gold-700, not the
          lighter gold-600 — on white that is 2.8:1, under even the large-text
          floor; gold-700 is 5.7:1. */}
      <h2
        id="message-heading"
        className="about-display about-wrap mt-3 text-3xl font-semibold tracking-tight text-text-heading sm:text-4xl"
      >
        {copy.headlineLead}
        {locale === "en" ? " " : ""}
        <span className="text-gold-700 dark:text-gold-300">{copy.headlineAccent}</span>
      </h2>
      <p className="about-copy about-measure mt-4 text-[15px] text-text-body">{copy.purpose}</p>

      {message && <HeadLetter locale={locale} copy={copy} message={message} />}
    </section>
  );
}

function HeadLetter({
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
    <div className="committee-letter mt-10 grid gap-8 lg:grid-cols-[minmax(0,1fr)_15rem] lg:gap-12">
      {/* The portrait comes first in the source so it sits above the letter on
          a phone; on a wide screen it moves to the right of the text. */}
      <div className="lg:order-2">
        <div className="committee-letter__portrait">
          {signer.photo_url ? (
            <Image
              src={signer.photo_url}
              alt={signer.photo_alt ?? ""}
              fill
              sizes="(min-width: 1024px) 15rem, 12rem"
              className="object-cover object-top"
            />
          ) : (
            <span aria-hidden="true" className="committee-letter__initials">
              {committeeInitials(signer)}
            </span>
          )}
        </div>
      </div>

      <div className="min-w-0 lg:order-1">
        <h3 className="text-xl font-semibold text-text-heading">{copy.messageHeading}</h3>
        {/* The reader's language where the library supplied it, otherwise the
            other one — tagged with its own lang either way. */}
        <div lang={message.lang} className="about-copy about-measure mt-4 space-y-4 text-[15px] text-text-body">
          {message.paragraphs.map((paragraph, index) => (
            <p key={index}>{paragraph}</p>
          ))}
        </div>

        <div className="mt-6 text-[15px] text-text-body">
          <p>{copy.signoff}</p>
          {name && (
            <p lang={name.primary.lang} className="mt-2 font-semibold text-text-heading">
              {name.primary.text}
            </p>
          )}
          {role && <p lang={role.lang}>{role.text}</p>}
          <p>{copy.department}</p>
          <p>{copy.college}</p>
        </div>
      </div>
    </div>
  );
}
