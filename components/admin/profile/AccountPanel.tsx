"use client";

import { useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { updateProfile } from "@/app/actions/profile";
import { isSafeImageSrc } from "@/lib/safe-image-src";
import { useToast } from "@/components/admin/kit";
import {
  BTN_PRIMARY,
  BTN_QUIET,
  BTN_SECONDARY,
  ButtonBusy,
  StickyActionBar,
  UnsavedPill,
  useDirtyGuard,
} from "@/components/admin/kit/form";
import Row from "./Row";
import { MAX_PICTURE, type PanelProps } from "./types";

type User = { email: string; full_name: string | null; avatar_url: string | null };

/** The picture, or the first letter of the name when there is none. */
export function Face({ src, name }: { src: string | null; name: string }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (src && isSafeImageSrc(src) && failedSrc !== src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={src} alt="" referrerPolicy="no-referrer" className="me-face" onError={() => setFailedSrc(src)} />
    );
  }
  return (
    <span className="me-face" aria-hidden="true">
      {(name || "?").trim().charAt(0).toUpperCase()}
    </span>
  );
}

export default function AccountPanel({ user, onError }: PanelProps & { user: User }) {
  const t = useTranslations("adminProfile");
  const toast = useToast();
  const [pending, start] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(user.full_name ?? "");
  const [savedName, setSavedName] = useState(user.full_name ?? "");
  const [preview, setPreview] = useState(user.avatar_url);
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string>();
  const [error, setError] = useState<string | null>(null);

  const dirty = name !== savedName || file !== null;
  useDirtyGuard(dirty);

  function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const next = e.target.files?.[0];
    if (!next) return;
    if (next.size > MAX_PICTURE) {
      setFileError(t("picture.tooBig"));
      // The field must not go on holding a file the page has refused.
      reset();
      return;
    }
    setFileError(undefined);
    setFile(next);
    setPreview(URL.createObjectURL(next));
  }

  function reset() {
    setFile(null);
    setPreview(user.avatar_url);
    if (fileRef.current) fileRef.current.value = "";
  }

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setError(null);
    onError(false);
    start(async () => {
      const res = await updateProfile(data);
      if (res?.error) {
        setError(res.error);
        onError(true);
        return;
      }
      setSavedName(name);
      setFile(null);
      if (fileRef.current) fileRef.current.value = "";
      toast.success(t("account.saved"));
    });
  }

  return (
    <form onSubmit={submit} className="af-main">
      <div className="af-panel adm-panel">
        {error && <div role="alert" className="af-note af-note--bad me-note">{error}</div>}
        <div className="me-intro">
          <h2>{t("account.title")}</h2>
          <p>{t("account.hint")}</p>
        </div>

        <Row label={t("picture.label")} hint={t("picture.hint")} error={fileError}>
          {(control) => (
            <div className="me-picture">
              <Face src={preview} name={name || user.email} />
              <div>
                <input
                  {...control}
                  ref={fileRef}
                  type="file"
                  name="avatar"
                  accept="image/*"
                  className="af-file sr-only"
                  tabIndex={-1}
                  onChange={pick}
                />
                <button type="button" className={BTN_SECONDARY} onClick={() => fileRef.current?.click()}>
                  {t("picture.change")}
                </button>
                {file && (
                  <button type="button" className={BTN_QUIET} onClick={reset}>
                    {t("picture.undo")}
                  </button>
                )}
                {file && <p className="ppl-mail">{file.name}</p>}
              </div>
            </div>
          )}
        </Row>

        <Row label={t("account.name")} hint={t("account.nameHint")}>
          {(control) => (
            <input {...control} type="text" name="full_name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
          )}
        </Row>

        <Row label={t("account.email")} hint={t("account.emailHint")}>
          {(control) => <input {...control} type="email" value={user.email} disabled />}
        </Row>
      </div>

      <StickyActionBar status={dirty ? <UnsavedPill label={t("unsaved")} /> : <span>{t("nothingToSave")}</span>}>
        <button type="submit" disabled={pending || !dirty} className={BTN_PRIMARY}>
          {pending ? <ButtonBusy label={t("saving")} /> : t("account.save")}
        </button>
      </StickyActionBar>
    </form>
  );
}
