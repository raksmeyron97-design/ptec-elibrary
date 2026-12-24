"use client";

import { useRef, useState, type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Download, Loader2, Lock, Mail, Quote, UserRoundPen } from "lucide-react";
import BookmarkButton from "@/components/ui/detail/BookmarkButton";
import ShareButton from "@/components/ui/books/ShareButton";
import { downloadProfileSettingsPath } from "@/lib/security/return-to";
import { downloadThesisPdf } from "@/lib/theses/download-client";
import { TOP_N_PROTECTED, type ThesisAccess } from "@/lib/theses/access";
import ReadOnlineButton from "./ReadOnlineButton";
import { useThesisAccess } from "./useThesisAccess";
import { BUTTON_PRIMARY, BUTTON_QUIET, BUTTON_SECONDARY } from "@/components/ui/record/styles";
import { localizeDigits } from "./display";
import { ACCESS_PANEL_ID } from "./styles";

/**
 * What THIS reader can do with the full text: one button (or two) and one
 * muted sentence under it. No heading, no tinted status box — the verb and the
 * sentence carry the state.
 *
 * Every state comes from lib/theses/access.ts — the projection the file and
 * download routes refuse by — so the panel never draws an action the server
 * will answer with 401 or 403. The page's HTML carries the anonymous reader's
 * state; a signed-in reader's arrives from the private status route
 * (useThesisAccess), and while it is on its way the button row is a
 * placeholder, never a "Sign in" shown to someone who is signed in.
 *
 *   open                Read online · Download PDF
 *   profile_incomplete  Read online · Complete profile
 *   sign_in             Sign in to read
 *   protected           Contact the library (outlined) — and why
 *   no_file             Request a copy (outlined)
 *
 * The sentence is a live region, so a reader who signs in and comes back
 * hears the new state. Mounted once — on the desktop rail and at the top of
 * the phone page alike — because the phone dock watches its id.
 */
export default function AccessPanel({
  id,
  title,
  recordAccess,
  path,
  permalink,
  signInHref,
  contactHref,
}: {
  id: string;
  title: string;
  /** The anonymous reader's state, rendered into the cached HTML. */
  recordAccess: ThesisAccess;
  /** This record's locale path — where profile completion returns to. */
  path: string;
  permalink: string;
  signInHref: string;
  contactHref: string;
}) {
  const t = useTranslations("thesisDetail");
  const tDownload = useTranslations("thesisDownload");
  const tReader = useTranslations("reader");
  const locale = useLocale();
  const { access, pending } = useThesisAccess(id, recordAccess);

  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const inFlight = useRef(false);

  const download = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setDownloading(true);
    setDownloadError(null);
    try {
      const result = await downloadThesisPdf(id);
      if (!result.ok) {
        setDownloadError(
          result.reason === "NETWORK" ? tDownload("error.generic") : tDownload(`error.${result.reason}`),
        );
      }
    } finally {
      setDownloading(false);
      inFlight.current = false;
    }
  };

  let body: string;
  let actions: ReactNode;

  if (pending) {
    body = t("accessCheckingBody");
    actions = <span aria-hidden="true" className="skeleton block h-12 w-full rounded-lg lg:h-11" />;
  } else if (access.state === "protected") {
    body =
      access.blockedBy === "top_ten" && access.rank != null
        ? t("accessProtectedTopTen", {
            count: localizeDigits(String(TOP_N_PROTECTED), locale),
            rank: localizeDigits(String(access.rank), locale),
          })
        : t("accessProtectedAdmin");
    actions = (
      <a href={contactHref} className={BUTTON_SECONDARY}>
        <Mail aria-hidden="true" />
        {t("accessContact")}
      </a>
    );
  } else if (access.state === "no_file" || access.state === "unavailable") {
    body = t("noPdfPanelBody");
    actions = (
      <a href={contactHref} className={BUTTON_SECONDARY}>
        <Mail aria-hidden="true" />
        {t("requestCopy")}
      </a>
    );
  } else if (access.state === "sign_in") {
    body = t("accessSignInHint");
    actions = (
      <a href={signInHref} className={BUTTON_PRIMARY}>
        <Lock aria-hidden="true" />
        {tReader("signInToRead")}
      </a>
    );
  } else if (access.state === "profile_incomplete") {
    body = t("accessProfileBody");
    actions = (
      <>
        {access.canRead && <ReadOnlineButton className={BUTTON_PRIMARY} />}
        <a href={downloadProfileSettingsPath(path, locale)} className={`${BUTTON_SECONDARY} px-2!`}>
          <UserRoundPen aria-hidden="true" />
          {tDownload("state.completeProfile")}
        </a>
      </>
    );
  } else {
    body = t("accessOpenBody");
    actions = (
      <>
        {access.canRead && <ReadOnlineButton className={BUTTON_PRIMARY} />}
        {access.canDownload && (
          <button type="button" onClick={download} disabled={downloading} className={BUTTON_SECONDARY}>
            {downloading ? (
              <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
            ) : (
              <Download aria-hidden="true" />
            )}
            {downloading ? tDownload("state.preparing") : tDownload("state.download")}
          </button>
        )}
      </>
    );
  }

  return (
    // Named for assistive technology; nothing on screen needs a heading here,
    // the button says what it does.
    <section id={ACCESS_PANEL_ID} aria-labelledby="thesis-access-heading" className="scroll-mt-[calc(var(--ptec-sticky-top)+1rem)]">
      <h2 id="thesis-access-heading" className="sr-only">
        {t("accessHeading")}
      </h2>

      <div className="grid gap-2.5">{actions}</div>
      {downloadError && (
        <p role="alert" className="mt-2 text-[13.5px] leading-[1.55] text-danger-text [&:lang(km)]:leading-[1.75]">
          {downloadError}
        </p>
      )}
      <p role="status" className="mt-2.5 text-[13.5px] leading-[1.55] text-text-muted max-lg:text-center [&:lang(km)]:leading-[1.75]">
        {body}
      </p>

      <div className="mt-2 grid grid-cols-3 lg:mt-3 lg:flex lg:justify-between">
        <BookmarkButton
          id={id}
          contentType="thesis"
          plain
          label={{ saved: t("saved"), unsaved: t("bookmark") }}
          className={BUTTON_QUIET}
        />
        <ShareButton url={permalink} title={title} label={t("share")} className={BUTTON_QUIET} />
        <a href="#cite" className={BUTTON_QUIET}>
          <Quote aria-hidden="true" />
          {t("cite")}
        </a>
      </div>
    </section>
  );
}
