"use client";

import { useCallback, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import NextLink from "next/link";
import { useTranslations } from "next-intl";
import { uploadToZima } from "@/app/actions/upload";
import MemberCard, { PALETTES } from "@/components/team/MemberCard";
import { ConfirmDialog, useToast } from "@/components/admin/kit";
import {
  ContextPanel,
  FormShell,
  FormTabs,
  useDirtyGuard,
  type FormTab,
  type FormTabState,
} from "@/components/admin/kit/form";
import type { StorageFile } from "@/lib/types/storage";
import { createTeamMember, updateTeamMember } from "../actions";
import type { ProfileOption, TeamMemberRow, TeamSection } from "../actions";
import {
  checkField,
  FIELD_TAB,
  initialState,
  previewOf,
  TABS,
  tabsFilled,
  toPayload,
  validate,
  type FieldErrors,
  type FormState,
  type SetField,
  type TabKey,
} from "./member-form";
import { BioPanel, IdentityPanel, PHOTO_TYPES, ProfilePanel, RolePanel } from "./MemberPanels";
import { AccountPanel, ContactPanel, PublishingPanel } from "./MemberSettings";
import { describeSaveError } from "./save-error";
import StickyFormFooter from "./StickyFormFooter";
import useAutoSave from "./useAutoSave";

const MAX_FILE_SIZE = 5 * 1024 * 1024;

type Phase = "idle" | "uploading" | "saving";

/** Add or edit one team member, with the public card beside the fields. */
export default function TeamForm({
  initial,
  sections,
  profiles,
  pageTitle,
  pageDescription,
}: {
  initial?: TeamMemberRow;
  sections: TeamSection[];
  profiles: ProfileOption[];
  /* The form owns FormShell rather than the page, because the side column shows
     this component's own state: a page could not see it without lifting every
     field into the route. */
  pageTitle: string;
  pageDescription: string;
}) {
  const t = useTranslations("adminTeam.form");
  const tTeam = useTranslations("adminTeam");
  const isEdit = !!initial;
  const router = useRouter();
  const toast = useToast();

  const [activeTab, setActiveTab] = useState<TabKey>("identity");
  const [visitedTabs, setVisitedTabs] = useState<Set<TabKey>>(() => new Set(["identity"]));
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  /* Set with `error` when the failure was the transport rather than the data:
     the message then offers the sign-in link instead of only a sentence. */
  const [sessionExpired, setSessionExpired] = useState(false);
  /* Whether the last SAVE failed. Narrower than `error`, which the photo picker
     also writes to: a rejected image file is not an unsaved record, and the bar
     must not report one as the other. */
  const [saveFailed, setSaveFailed] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [lastSaved, setLastSaved] = useState<Date | null>(null);
  const [cancelConfirm, setCancelConfirm] = useState(false);

  const [form, setForm] = useState<FormState>(() => initialState(initial));
  const [savedSnapshot, setSavedSnapshot] = useState(() => JSON.stringify(initialState(initial)));
  const [photoPreview, setPhotoPreview] = useState<string | null>(initial?.photo_url ?? null);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string>(initial?.photo_url ?? "");

  const busy = phase !== "idle";
  const isDirty = JSON.stringify(form) !== savedSnapshot || photoFile !== null;
  const hasErrors = Object.values(fieldErrors).some(Boolean);

  // Only after a refused save: a field left empty already says so by itself.
  const refused = saveFailed && hasErrors;

  const set: SetField = useCallback((key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setFieldErrors((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev));
  }, []);

  useDirtyGuard(isDirty);

  // Auto-save every 30s while editing (not for a new member: no orphan records).
  const { paused: autoSavePaused } = useAutoSave({
    isDirty,
    isEdit,
    busy,
    saveFn: async () => {
      /* `save` rejects when the save failed, which is what keeps the "saved"
         toast below from firing over a red message. */
      await save(form.is_published);
    },
    onSaved: () => {
      toast.info(t("autoSaved"));
      setLastSaved(new Date());
    },
    onError: (message) => toast.error(t("autoFailed", { message })),
    onPaused: () => toast.error(t("autoStopped")),
  });

  const account = useMemo(() => profiles.find((p) => p.id === form.user_id) ?? null, [profiles, form.user_id]);
  const section = sections.find((s) => s.id === form.section_id) ?? null;
  const preview = previewOf(form, { initial, photo: photoPreview, section, account });

  // ── Tabs ───────────────────────────────────────────────────────────
  const filled = tabsFilled(form);
  const errorsOn = (key: TabKey) =>
    Object.entries(fieldErrors).filter(([field, problem]) => problem && FIELD_TAB[field as keyof FormState] === key).length;

  /* An unvisited tab says nothing: a section is not "incomplete" before it has
     been seen, and marking all seven on arrival read as a list of failures. */
  function tabState(key: TabKey): FormTabState {
    if (errorsOn(key) > 0) return "error";
    if (!visitedTabs.has(key)) return "optional";
    return filled[key] ? "complete" : "todo";
  }

  function tabStateLabel(key: TabKey): string | undefined {
    const state = tabState(key);
    if (state === "error") return t("tabState.error", { count: errorsOn(key) });
    if (state === "complete") return t("tabState.complete");
    if (state === "todo") return t("tabState.todo");
    return undefined;
  }

  function switchTab(key: TabKey) {
    if (key !== activeTab && errorsOn(activeTab) > 0) {
      toast.warning(t("fixTab", { tab: t(`tabs.${activeTab}`) }));
    }
    setActiveTab(key);
    setVisitedTabs((prev) => (prev.has(key) ? prev : new Set(prev).add(key)));
  }

  // ── Photo ──────────────────────────────────────────────────────────
  function pickPhoto(file: File) {
    if (!PHOTO_TYPES.includes(file.type)) return setError(t("photoType"));
    if (file.size > MAX_FILE_SIZE) return setError(t("photoSize", { size: (file.size / 1024 / 1024).toFixed(1) }));
    setError(null);
    setPhotoFile(file);
    setPhotoPreview(URL.createObjectURL(file));
  }

  function removePhoto() {
    setPhotoFile(null);
    setPhotoPreview(null);
    setPhotoUrl("");
  }

  /** A stored file needs no upload at save time, so photoFile stays null and
   *  photoUrl is used as it is. */
  function takeStoredPhoto(file: StorageFile) {
    if (!file.url) return;
    setError(null);
    setPhotoFile(null);
    setPhotoPreview(file.url);
    setPhotoUrl(file.url);
  }

  // ── Validation ─────────────────────────────────────────────────────
  function checkOnLeave(field: keyof FormState, goingTo: Element | null) {
    /* On the way to a button of the bar the save checks everything. A message
       appearing now would push that button away from under the pointer. */
    if (goingTo?.closest(".af-bar")) return;
    const problem = checkField(form, field);
    setFieldErrors((prev) => (prev[field] === problem ? prev : { ...prev, [field]: problem }));
  }

  function focusFirstError(errors: FieldErrors) {
    const first = Object.keys(errors)[0] as keyof FormState | undefined;
    if (!first) return;
    const tab = FIELD_TAB[first];
    if (tab) switchTab(tab);
    // Wait for the tab panel to become visible before focusing.
    setTimeout(() => {
      const el = document.getElementById(`field-${first}`);
      el?.focus({ preventScroll: true });
      el?.scrollIntoView({ block: "center" });
    }, 50);
  }

  // ── Save ───────────────────────────────────────────────────────────
  async function save(publish: boolean) {
    setError(null);
    setSessionExpired(false);
    setSaveFailed(false);
    setSuccess(null);

    const errors = validate(form, publish);
    if (Object.values(errors).some(Boolean)) {
      setFieldErrors(errors);
      setSaveFailed(true);
      focusFirstError(errors);
      /* Rejecting, not returning: a caller that cannot see the form state —
         auto-save — would otherwise read an unsaved record as saved. */
      throw new Error(t("fixFields"));
    }
    setFieldErrors({});

    try {
      let finalPhotoUrl = photoUrl;

      if (photoFile) {
        setPhase("uploading");
        const fd = new FormData();
        fd.append("file", photoFile);
        const res = await uploadToZima(fd, "team");
        if ("error" in res) throw new Error(t("uploadFailed", { message: res.error ?? "" }));
        finalPhotoUrl = res.publicUrl;
      }

      setPhase("saving");
      const payload = toPayload(form, finalPhotoUrl, publish);
      const result = isEdit && initial ? await updateTeamMember(initial.id, payload) : await createTeamMember(payload);
      if ("error" in result) throw new Error(result.error);

      const savedForm = { ...form, is_published: publish };
      setForm(savedForm);
      setSavedSnapshot(JSON.stringify(savedForm));
      setPhotoFile(null);
      setPhotoUrl(finalPhotoUrl);
      setPhase("idle");
      setLastSaved(new Date());

      if (isEdit) setSuccess(publish ? t("savedPublic") : t("savedDraft"));
      else router.push(`/admin/team?created=${encodeURIComponent(form.name_en.trim())}`);
    } catch (err) {
      setPhase("idle");
      const { message, sessionExpired: expired } = describeSaveError(err);
      setError(expired ? t("sessionExpired") : message);
      setSessionExpired(expired);
      setSaveFailed(true);
      /*
        Re-thrown on purpose. `save` used to absorb every failure into `setError`
        and resolve normally, so `useAutoSave` saw a settled promise and said
        "saved" over a red message saying the opposite. The buttons below catch
        this, because the message is already the report.
      */
      throw err;
    }
  }

  /* The buttons: a refused save is already on the page, so the rejection ends
     here instead of in the console as an unhandled one. */
  function submit(publish: boolean) {
    void save(publish).catch(() => {});
  }

  function handleCancel() {
    if (isDirty) setCancelConfirm(true);
    else router.push("/admin/team");
  }

  const index = TABS.indexOf(activeTab);
  const panelProps = { form, set, busy, errors: fieldErrors, onLeave: checkOnLeave };
  const panels: Record<TabKey, React.ReactNode> = {
    identity: (
      <IdentityPanel {...panelProps} photo={photoPreview} onPhotoFile={pickPhoto} onPhotoStored={takeStoredPhoto} onPhotoRemove={removePhoto} />
    ),
    role: <RolePanel {...panelProps} sections={sections} />,
    profile: <ProfilePanel {...panelProps} />,
    bio: <BioPanel {...panelProps} />,
    contact: <ContactPanel {...panelProps} account={account} />,
    account: <AccountPanel {...panelProps} account={account} profiles={profiles} />,
    publishing: <PublishingPanel {...panelProps} initial={initial} />,
  };

  return (
    <FormShell
      backHref="/admin/team"
      backLabel={t("back")}
      title={pageTitle}
      twoTone={!isEdit}
      description={pageDescription}
      contentKey={activeTab}
      onSubmit={(e) => {
        e.preventDefault();
        submit(form.is_published);
      }}
      tabs={
        <FormTabs
          idPrefix="team"
          ariaLabel={t("tabsLabel")}
          active={activeTab}
          onChange={switchTab}
          tabs={TABS.map<FormTab<TabKey>>((key) => ({
            key,
            label: t(`tabs.${key}`),
            state: tabState(key),
            stateLabel: tabStateLabel(key),
          }))}
        />
      }
      actions={
        <StickyFormFooter
          activeTabIndex={index}
          totalTabs={TABS.length}
          onPrev={() => index > 0 && switchTab(TABS[index - 1])}
          onNext={() => index < TABS.length - 1 && switchTab(TABS[index + 1])}
          onSaveDraft={() => submit(false)}
          onSavePublish={() => submit(true)}
          onCancel={handleCancel}
          isDirty={isDirty}
          busy={busy}
          phase={phase}
          isPublished={form.is_published}
          lastSaved={lastSaved}
          // Once the fields are corrected the message is gone, and it is "not saved yet".
          saveFailed={refused || (saveFailed && error !== null)}
          autoSavePaused={autoSavePaused}
        />
      }
      context={
        // On every tab, because this card is what every field changes.
        <ContextPanel title={t("card")} hint={t("cardHint")}>
          <MemberCard member={preview} palette={PALETTES[0]} preview />
          <p className="team-card-state">
            <span className={`adm-word ${form.is_published ? "adm-word--ok" : "adm-word--wait"}`}>
              {form.is_published ? tTeam("public") : tTeam("draft")}
            </span>{" "}
            {form.is_published ? t("publicNow") : t("hiddenNow")}
          </p>
        </ContextPanel>
      }
    >
      {(refused || error) && (
        <div role="alert" className="af-note af-note--bad me-note">
          {refused ? t("fixFields") : error}
          {/* The one failure the author can act on from here. It opens a new
              tab, because leaving this one would lose the edits. */}
          {sessionExpired && !refused && (
            <div>
              {/* No prefetch: the point is a fresh look at the session. */}
              <NextLink href="/admin/login" target="_blank" rel="noopener noreferrer" prefetch={false} className="adm-link">
                {t("signIn")}
              </NextLink>
            </div>
          )}
        </div>
      )}
      {success && <div role="status" className="af-note af-note--ok me-note">{success}</div>}

      {/* Every panel stays mounted, hidden while another tab is open. */}
      {TABS.map((key) => (
        <div key={key} id={`team-panel-${key}`} role="tabpanel" aria-labelledby={`team-tab-${key}`} tabIndex={-1} hidden={activeTab !== key} className="team-panel">
          {panels[key]}
        </div>
      ))}

      <ConfirmDialog
        open={cancelConfirm}
        title={t("discardTitle")}
        description={t("discardBody")}
        confirmLabel={t("discard")}
        onCancel={() => setCancelConfirm(false)}
        onConfirm={() => {
          setCancelConfirm(false);
          router.push("/admin/team");
        }}
      />
    </FormShell>
  );
}
