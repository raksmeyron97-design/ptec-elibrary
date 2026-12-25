"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Field, FormSelect, BTN_PRIMARY, BTN_QUIET } from "@/components/admin/kit/form";
import DialogShell from "@/components/admin/roles/DialogShell";
import { ALL_ROLES, type AppRole } from "@/lib/types/roles";
import { inviteUser, bulkInviteUsers } from "@/app/(admin)/admin/(protected)/users/actions";

/**
 * Add-user / import dialog. "Invite" sends one Supabase invite email; "Import"
 * bulk-invites a pasted list. Both set the chosen role on the new profile.
 */
export default function AddUserDialog({
  mode: initialMode,
  canAssignAdmin,
  onClose,
}: {
  mode: "invite" | "import";
  canAssignAdmin: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const t = useTranslations("adminUsers.addDialog");
  const tRoles = useTranslations("adminUsers.roles");
  const [, startTransition] = useTransition();
  const [mode, setMode] = useState<"invite" | "import">(initialMode);
  const [email, setEmail] = useState("");
  const [bulk, setBulk] = useState("");
  const [role, setRole] = useState<AppRole>("reader");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null); setDone(null);
    try {
      if (mode === "invite") {
        const r = await inviteUser(email, role);
        if (!r.success) { setError(r.error ?? t("inviteFailed")); return; }
        setDone(t("invitationSent", { email }));
        setEmail("");
      } else {
        const emails = bulk.split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean);
        const r = await bulkInviteUsers(emails, role);
        if (!r.success) { setError(r.error ?? t("importFailed")); return; }
        setDone(t("invitedCount", { count: emails.length }) + (r.error ? ` (${r.error})` : ""));
        setBulk("");
      }
      startTransition(() => router.refresh());
    } catch (err) {
      setError(err instanceof Error ? err.message : t("inviteFailed"));
    } finally {
      setBusy(false);
    }
  }

  const roleOptions = ALL_ROLES
    // The server refuses these two for anyone but a super admin.
    .filter((r) => (r !== "admin" && r !== "super_admin") || canAssignAdmin)
    .map((r) => ({ value: r, label: tRoles(r) }));

  const pickMode = (m: "invite" | "import", label: string) => (
    <label className="af-choice">
      <input
        type="radio"
        name="add-mode"
        checked={mode === m}
        onChange={() => { setMode(m); setError(null); setDone(null); }}
      />
      <span>{label}</span>
    </label>
  );

  return (
    <DialogShell
      open
      title={t("title")}
      onClose={onClose}
      closeLabel={t("close")}
      footer={
        <>
          <button type="button" onClick={onClose} className={BTN_QUIET}>{t("close")}</button>
          <button type="submit" form="add-user-form" disabled={busy} className={BTN_PRIMARY}>
            {busy ? t("sending") : mode === "invite" ? t("sendInvite") : t("sendInvites")}
          </button>
        </>
      }
    >
      <form id="add-user-form" onSubmit={submit} className="af-fields">
        <div role="radiogroup" aria-label={t("title")} className="flex flex-wrap gap-x-8">
          {pickMode("invite", t("inviteOne"))}
          {pickMode("import", t("importList"))}
        </div>

        {mode === "invite" ? (
          <Field label={t("emailAddress")} required>
            {(p) => (
              <input
                {...p}
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                placeholder="name@example.com"
              />
            )}
          </Field>
        ) : (
          <Field label={t("emailAddresses")} hint={t("bulkHint")} required>
            {(p) => (
              <textarea
                {...p}
                value={bulk}
                onChange={(e) => setBulk(e.target.value)}
                required
                rows={5}
                placeholder={t("bulkPlaceholder")}
              />
            )}
          </Field>
        )}

        <FormSelect
          name=""
          label={t("assignRole")}
          value={role}
          onChange={(v) => setRole(v as AppRole)}
          options={roleOptions}
          hint={canAssignAdmin ? undefined : t("adminRolesHint")}
        />

        {error && <div role="alert" className="af-note af-note--bad">{error}</div>}
        {done && <div role="status" className="af-note af-note--ok">{done}</div>}
      </form>
    </DialogShell>
  );
}
