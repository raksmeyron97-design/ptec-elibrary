"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2, ChevronDown, Reply, Save, Send, StickyNote, X } from "lucide-react";
import type { ContactMessage } from "@/app/actions/contact-messages";
import { addressFault, replyFault, type ReplyFault } from "./inbox-data";
import { REPLY_TEMPLATES, withTemplate } from "./reply-templates";
import InboxSelect from "./InboxSelect";
import type { InboxCan } from "./InboxClient";
import type { Inbox } from "./useInbox";

type Mode = "reply" | "note";

/** One field until it is needed; then the whole reply or note form, in place. */
export default function Composer({ message, inbox, can }: { message: ContactMessage; inbox: Inbox; can: InboxCan }) {
  const t = useTranslations("adminInbox.composer");
  const [mode, setMode] = useState<Mode | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const cameFrom = useRef<Mode | null>(null);

  // Opening goes to the text; closing goes back to what opened it.
  useEffect(() => {
    if (mode) {
      const field = root.current?.querySelector("textarea");
      field?.focus({ preventScroll: true });
      root.current?.scrollIntoView?.({ block: "nearest" });
    } else if (cameFrom.current) {
      root.current?.querySelector<HTMLButtonElement>(`[data-opens="${cameFrom.current}"]`)?.focus();
    }
    cameFrom.current = mode;
  }, [mode]);

  if (!can.reply && !can.update) return null;
  const close = () => setMode(null);

  return (
    <div
      ref={root}
      className="inbox-dock"
      data-open={mode ? true : undefined}
      onKeyDown={(e) => {
        // The text is kept, so Escape only folds the form away.
        if (e.key === "Escape" && !e.defaultPrevented && mode) close();
      }}
    >
      {mode === "reply" ? (
        <ReplyBox message={message} inbox={inbox} onClose={close} />
      ) : mode === "note" ? (
        <NoteBox inbox={inbox} onClose={close} />
      ) : (
        <div className="inbox-start">
          {can.reply && (
            <button type="button" className="inbox-write" data-opens="reply" onClick={() => setMode("reply")}>
              <Reply aria-hidden="true" />
              <span>{inbox.form?.body.trim() ? t("continueDraft") : t("writeTo", { name: message.name })}</span>
            </button>
          )}
          {can.update && (
            <button
              type="button"
              className="adm-btn inbox-add-note"
              data-opens="note"
              aria-label={t("addNote")}
              onClick={() => setMode("note")}
            >
              <StickyNote aria-hidden="true" />
              <span>{t("addNote")}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function ReplyBox({ message, inbox, onClose }: { message: ContactMessage; inbox: Inbox; onClose: () => void }) {
  const t = useTranslations("adminInbox");
  const id = useId();
  const { form, editForm, busy } = inbox;
  const [template, setTemplate] = useState("");
  const [fault, setFault] = useState<ReplyFault | null>(null);
  const [details, setDetails] = useState(Boolean(form?.cc || form?.bcc));
  if (!form) return null;

  const empty = !form.body.trim();

  /** False when something needs fixing, with the field that needs it in view. */
  function passes(found: ReplyFault | null) {
    setFault(found);
    if (found === "noSubject" || found === "badCc" || found === "badBcc") setDetails(true);
    return !found;
  }
  async function send(andClose: boolean) {
    if (!form || !passes(replyFault(form, message.email))) return;
    if (await inbox.sendReply(andClose)) onClose();
  }
  async function saveDraft() {
    if (!form || !passes(addressFault(form))) return;
    if (await inbox.saveDraft()) onClose();
  }
  const describe = (...faults: ReplyFault[]) =>
    fault && faults.includes(fault)
      ? { "aria-invalid": true, "aria-describedby": `${id}-fault` }
      : {};

  return (
    <section className="inbox-box adm-swap" aria-label={t("composer.replyTo", { name: message.name })}>
      <div className="inbox-box-head">
        <p>{t.rich("composer.replyToRich", { name: message.name, b: (chunks) => <b>{chunks}</b> })}</p>
        <div className="inbox-template">
          <InboxSelect
            name="reply-template"
            appearance="field"
            label={t("field.template")}
            placeholder={t("composer.chooseTemplate")}
            value={template}
            options={REPLY_TEMPLATES.map(({ key }) => ({ value: key, label: t(`template.${key}`) }))}
            onChange={(key) => {
              setTemplate(key);
              editForm({ body: withTemplate(form.body, key, message.name) });
            }}
          />
        </div>
        <button type="button" className="adm-act" aria-label={t("action.close")} onClick={onClose}>
          <X aria-hidden="true" />
        </button>
      </div>

      <textarea
        rows={7}
        aria-label={t("field.reply")}
        placeholder={t("composer.placeholder")}
        value={form.body}
        onChange={(e) => editForm({ body: e.target.value })}
        {...describe("noBody")}
      />

      <button
        type="button"
        className="adm-textbtn inbox-details"
        aria-expanded={details}
        onClick={() => setDetails((value) => !value)}
      >
        <ChevronDown aria-hidden="true" />
        {t("composer.details")}
      </button>
      {details && (
        <div className="inbox-fields">
          <label>
            <span>{t("field.subject")}</span>
            <input
              value={form.subject}
              onChange={(e) => editForm({ subject: e.target.value })}
              {...describe("noSubject")}
            />
          </label>
          {/* Address fields are plain text: each holds a list. */}
          <label>
            <span>{t("field.cc")}</span>
            <input
              inputMode="email"
              autoComplete="off"
              placeholder="name@example.com"
              value={form.cc}
              onChange={(e) => editForm({ cc: e.target.value })}
              {...describe("badCc")}
            />
          </label>
          <label>
            <span>{t("field.bcc")}</span>
            <input
              inputMode="email"
              autoComplete="off"
              placeholder="name@example.com"
              value={form.bcc}
              onChange={(e) => editForm({ bcc: e.target.value })}
              {...describe("badBcc")}
            />
          </label>
        </div>
      )}

      {fault && (
        <p id={`${id}-fault`} role="alert" className="inbox-fault">
          {t(`error.${fault}`)}
        </p>
      )}

      <div className="inbox-box-foot">
        <button type="button" className="adm-btn adm-btn--main" disabled={empty || busy !== null} onClick={() => send(false)}>
          <Send aria-hidden="true" />
          {t(busy === "send" ? "composer.sending" : "composer.send")}
        </button>
        <button type="button" className="adm-btn" disabled={empty || busy !== null} onClick={() => send(true)}>
          <CheckCircle2 aria-hidden="true" />
          {t(busy === "sendClose" ? "composer.sending" : "composer.sendAndClose")}
        </button>
        <button type="button" className="adm-link" disabled={busy !== null} onClick={saveDraft}>
          <Save aria-hidden="true" />
          {t(busy === "draft" ? "composer.saving" : "composer.saveDraft")}
        </button>
      </div>
    </section>
  );
}

function NoteBox({ inbox, onClose }: { inbox: Inbox; onClose: () => void }) {
  const t = useTranslations("adminInbox");
  return (
    <section className="inbox-box inbox-box--note adm-swap" aria-label={t("field.note")}>
      <div className="inbox-box-head">
        <p>{t.rich("composer.noteHint", { b: (chunks) => <b>{chunks}</b> })}</p>
        <button type="button" className="adm-act" aria-label={t("action.close")} onClick={onClose}>
          <X aria-hidden="true" />
        </button>
      </div>
      <textarea
        rows={4}
        aria-label={t("field.note")}
        placeholder={t("composer.notePlaceholder")}
        value={inbox.note}
        onChange={(e) => inbox.editNote(e.target.value)}
      />
      <div className="inbox-box-foot">
        <button
          type="button"
          className="adm-btn adm-btn--main"
          disabled={!inbox.note.trim() || inbox.busy !== null}
          onClick={async () => {
            if (await inbox.addNote()) onClose();
          }}
        >
          <StickyNote aria-hidden="true" />
          {t(inbox.busy === "note" ? "composer.saving" : "composer.addNote")}
        </button>
      </div>
    </section>
  );
}
