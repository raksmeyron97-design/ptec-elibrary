"use client";

import { useTranslations } from "next-intl";

/** What the server actions and lib/security/blocks.ts answer, word for word,
 *  and the key of the same sentence in `adminSecurity.error`. */
const KNOWN = {
  "Incident not found": "notFound",
  "Block not found": "blockNotFound",
  "Client blocking is turned off (SECURITY_BLOCKING_ENABLED).": "blockingOff",
  "Choose a client and a duration.": "choose",
  "This is the connection you are using now. Blocking it would also block everyone who shares it.": "ownConnection",
  "Verified search crawlers are never blocked.": "crawler",
  "Already blocked.": "already",
  "That client is not part of this incident.": "notPart",
  "That client was last seen before 07:00 today, when client handles change. It can no longer be recognised, so there is nothing to block.": "tooOld",
  "That block has already ended or been removed.": "ended",
} as const;

const BAD_MOVE = /^Cannot move an incident from "(\w+)" to "(\w+)"\.$/;

/** Says a server answer in the reader's language; an unknown one as it came. */
export function useSecurityError(): (message: string) => string {
  const t = useTranslations("adminSecurity");
  const status = (key: string) => (t.has(`status.${key}` as never) ? t(`status.${key}` as never) : key);
  return (message) => {
    if (Object.hasOwn(KNOWN, message)) return t(`error.${KNOWN[message as keyof typeof KNOWN]}`);
    const move = BAD_MOVE.exec(message);
    return move ? t("error.badMove", { from: status(move[1]), to: status(move[2]) }) : message;
  };
}
