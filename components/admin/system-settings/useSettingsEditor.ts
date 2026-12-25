"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useToast } from "@/components/admin/kit";
import {
  discardSettingsDraft,
  publishSettingsSection,
  rollbackSettingsSection,
  saveSettingsDraft,
} from "@/app/actions/system-settings";
import { diffPaths, validateSectionDoc } from "@/lib/system-settings/schemas";
import {
  SETTING_SECTIONS,
  type AnySectionDoc,
  type FieldError,
  type SectionDocMap,
  type SettingSection,
  type SettingsWorkspaceData,
} from "@/lib/system-settings/types";
import { sayingKey } from "./texts";

/** Edits never touch the server's props. */
const clone = <D,>(doc: D): D => JSON.parse(JSON.stringify(doc)) as D;

/**
 * The five documents being edited and everything that can happen to them:
 * save as a draft, discard, publish, restore an old version. The actions check
 * the right to do it again on the server.
 */
export function useSettingsEditor(data: SettingsWorkspaceData, onInvalid: () => void) {
  const router = useRouter();
  const toast = useToast();
  const t = useTranslations("adminSystemSettings");
  const [docs, setDocs] = useState<SectionDocMap>(
    () => Object.fromEntries(SETTING_SECTIONS.map((s) => [s, clone(data.sections[s].draft ?? data.sections[s].published)])) as SectionDocMap,
  );
  const [errors, setErrors] = useState<Partial<Record<SettingSection, FieldError[]>>>({});
  const [busy, setBusy] = useState(false);

  /** Compared with what the server keeps: the draft if there is one. */
  const isDirty = useCallback(
    (section: SettingSection) => diffPaths(data.sections[section].draft ?? data.sections[section].published, docs[section]).length > 0,
    [data.sections, docs],
  );
  const anyDirty = SETTING_SECTIONS.some(isDirty);

  // Unsaved edits are not lost to a closed tab.
  useEffect(() => {
    if (!anyDirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [anyDirty]);

  const say = (message: string) => {
    const key = sayingKey(message);
    return key ? t(`errors.${key}` as never) : message;
  };
  const setDoc = (section: SettingSection, doc: AnySectionDoc) => setDocs((prev) => ({ ...prev, [section]: doc }));
  const setFound = (section: SettingSection, found: FieldError[]) => setErrors((prev) => ({ ...prev, [section]: found }));

  async function withBusy(run: () => Promise<void>) {
    setBusy(true);
    try {
      await run();
    } finally {
      setBusy(false);
    }
  }

  function refuse(section: SettingSection, message: string, found?: FieldError[]) {
    if (found) setFound(section, found);
    toast.error(say(message));
    if (found?.length) onInvalid();
  }

  /** Checks here first, then keeps the document as the server tidied it. */
  async function store(section: SettingSection): Promise<boolean> {
    const checked = validateSectionDoc(section, docs[section]);
    if (!checked.ok) {
      refuse(section, "Please fix the highlighted fields.", checked.errors);
      return false;
    }
    const result = await saveSettingsDraft(section, checked.value);
    if (!result.ok) {
      refuse(section, result.error, result.fieldErrors ?? []);
      return false;
    }
    setDoc(section, checked.value);
    setFound(section, []);
    return true;
  }

  /** A version can be live while pages still show the old values: that is not
   *  a clean success, and it is not told as one. */
  function announce(message: string, cacheWarning?: string) {
    if (cacheWarning) toast.warning(`${message} ${say(cacheWarning)}`);
    else toast.success(message);
  }

  return {
    docs,
    setDoc,
    errors,
    busy,
    isDirty,
    save: (section: SettingSection) =>
      withBusy(async () => {
        if (!(await store(section))) return;
        toast.success(t("toasts.saved"));
        router.refresh();
      }),
    discard: (section: SettingSection) =>
      withBusy(async () => {
        const result = await discardSettingsDraft(section);
        if (!result.ok) return refuse(section, result.error);
        setDoc(section, clone(data.sections[section].published));
        setFound(section, []);
        toast.success(t("toasts.discarded"));
        router.refresh();
      }),
    /** Keeps the edits as the draft, then publishes that. */
    publish: (section: SettingSection, comment: string) =>
      withBusy(async () => {
        if (!(await store(section))) return;
        const result = await publishSettingsSection(section, {
          expectedVersion: data.sections[section].publishedVersion,
          comment,
        });
        if (!result.ok) return refuse(section, result.error, result.fieldErrors);
        announce(t("toasts.published", { section: t(`sections.${section}.name`), version: result.publishedVersion ?? "" }), result.cacheWarning);
        router.refresh();
      }),
    restore: (section: SettingSection, version: number) =>
      withBusy(async () => {
        const result = await rollbackSettingsSection(section, version);
        if (!result.ok) return refuse(section, result.error);
        // The form must follow: with the old values still in it, the section
        // would read "not saved" and publishing would undo the restore.
        if (result.restoredDoc) setDoc(section, clone(result.restoredDoc));
        setFound(section, []);
        announce(t("toasts.restored", { version, next: result.publishedVersion ?? "" }), result.cacheWarning);
        router.refresh();
      }),
  };
}
