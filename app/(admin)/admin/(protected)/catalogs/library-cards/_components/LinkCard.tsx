"use client";
// Link a reader to their library card: find the reader (exact email), find
// the card (exact number — Koha answers), confirm in person, link. The server
// re-verifies everything; this component only collects the two strings.

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Link2, Search } from "lucide-react";
import { useToast } from "@/components/admin/kit";
import { dateTimeFormat, middayOf } from "@/components/admin/dashboard/formatters";
import { findCard, findReader, linkCard, type CardError, type CardPatron, type Reader } from "../actions";

type Found = { patron: CardPatron; linkedTo: string | null };

export default function LinkCard() {
  const t = useTranslations("adminCatalog.cards");
  const locale = useLocale();
  const router = useRouter();
  const toast = useToast();
  const emailRef = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  const [email, setEmail] = useState("");
  // undefined: not looked up yet. null: looked up, and there is none.
  const [reader, setReader] = useState<Reader | null | undefined>(undefined);
  const [card, setCard] = useState("");
  const [found, setFound] = useState<Found | null | undefined>(undefined);
  const [problem, setProblem] = useState<{ at: "reader" | "card" | "link"; code: CardError } | null>(null);

  const ready = !!reader && !reader.linkedCard;
  const blocked = !ready || !found || found.linkedTo !== null;

  function reset() {
    setEmail("");
    setReader(undefined);
    setCard("");
    setFound(undefined);
    setProblem(null);
    emailRef.current?.focus();
  }

  function lookReader(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      setProblem(null);
      setFound(undefined);
      const r = await findReader(email).catch(() => null);
      if (r?.ok) setReader(r.value);
      else setProblem({ at: "reader", code: r?.code ?? "readFailed" });
    });
  }

  function lookCard(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      setProblem(null);
      const r = await findCard(card).catch(() => null);
      if (r?.ok) setFound(r.value);
      else setProblem({ at: "card", code: r?.code ?? "noAnswer" });
    });
  }

  function link() {
    if (!reader) return;
    start(async () => {
      const r = await linkCard(reader.profileId, card).catch(() => null);
      if (r?.ok) {
        toast.success(t("linkedDone", { name: reader.name ?? reader.email }));
        reset();
        router.refresh();
      } else setProblem({ at: "link", code: r?.code ?? "linkFailed" });
    });
  }

  const say = (at: "reader" | "card" | "link") =>
    problem?.at === at && <p role="alert" className="cat-message adm-word adm-word--bad">{t(`error.${problem.code}`)}</p>;

  return (
    <section className="cat-part" aria-labelledby="cards-link-heading">
      <h2 id="cards-link-heading">{t("linkTitle")}</h2>
      <p className="adm-meta">{t("linkNote")}</p>
      <div className="cat-link">
        <div>
          <h3>{t("step.reader")}</h3>
          <form onSubmit={lookReader} className="cat-look">
            <div className="cat-field">
              <label htmlFor="lc-email">{t("email")}</label>
              <input
                ref={emailRef}
                id="lc-email"
                type="email"
                value={email}
                autoComplete="off"
                placeholder="name@example.com"
                onChange={(e) => {
                  setEmail(e.target.value);
                  setReader(undefined);
                  setFound(undefined);
                }}
              />
            </div>
            <button type="submit" className="adm-btn" disabled={pending || !email.trim()}>
              <Search aria-hidden="true" />
              {t("find")}
            </button>
          </form>
          <div aria-live="polite">
            {say("reader")}
            {reader === null && <p className="cat-message adm-word adm-word--wait">{t("noReader")}</p>}
            {reader && (
              <div className="cat-found">
                <b>{reader.name ?? t("noName")}</b>
                <span className="cat-code">{reader.email}</span>
                {reader.linkedCard && <span className="adm-word adm-word--bad">{t("hasCard", { card: reader.linkedCard })}</span>}
              </div>
            )}
          </div>
        </div>

        <div data-waiting={!ready || undefined}>
          <h3>{t("step.card")}</h3>
          <form onSubmit={lookCard} className="cat-look">
            <div className="cat-field">
              <label htmlFor="lc-card">{t("cardNumber")}</label>
              <input
                id="lc-card"
                className="cat-input"
                value={card}
                disabled={!ready}
                autoComplete="off"
                placeholder="PTEC-0000"
                onChange={(e) => {
                  setCard(e.target.value);
                  setFound(undefined);
                }}
              />
            </div>
            <button type="submit" className="adm-btn" disabled={pending || !ready || !card.trim()}>
              <Search aria-hidden="true" />
              {t("find")}
            </button>
          </form>
          <div aria-live="polite">
            {say("card")}
            {found === null && <p className="cat-message adm-word adm-word--wait">{t("error.noCard")}</p>}
            {found && ready && (
              <div className="cat-found">
                <b>{found.patron.name}</b>
                <dl>
                  <div><dt>{t("fact.card")}</dt><dd className="cat-code">{found.patron.cardnumber}</dd></div>
                  {found.patron.categoryId && <div><dt>{t("fact.kind")}</dt><dd>{found.patron.categoryId}</dd></div>}
                  {found.patron.libraryId && <div><dt>{t("fact.library")}</dt><dd>{found.patron.libraryId}</dd></div>}
                  {found.patron.expiryDate && (
                    <div>
                      <dt>{t("fact.until")}</dt>
                      <dd>
                        {dateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" }).format(middayOf(found.patron.expiryDate.slice(0, 10)))}
                      </dd>
                    </div>
                  )}
                </dl>
                {found.patron.expired && <span className="adm-word adm-word--wait">{t("expired")}</span>}
                {found.patron.restricted && <span className="adm-word adm-word--wait">{t("restricted")}</span>}
                {found.linkedTo && <span className="adm-word adm-word--bad">{t("taken", { email: found.linkedTo })}</span>}
              </div>
            )}
          </div>
        </div>
      </div>

      {(reader || found) && (
        <div className="cat-decide">
          <p>{blocked ? t("decideWait") : t("decide")}</p>
          <div>
            <button type="button" className="adm-link" onClick={reset} disabled={pending}>{t("again")}</button>
            <button type="button" className="adm-btn adm-btn--main" onClick={link} disabled={pending || blocked}>
              <Link2 aria-hidden="true" />
              {t("linkIt")}
            </button>
          </div>
        </div>
      )}
      {say("link")}
    </section>
  );
}
