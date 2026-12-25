import {
  validateAudienceStep,
  validateChannelsStep,
  validateContentStep,
  validateScheduleStep,
  type AnnouncementInput,
  type FieldErrors,
} from "@/lib/admin/announcements/validation";

export type Stage = "message" | "readers" | "send";
export const STAGES: Stage[] = ["message", "readers", "send"];

export const EMPTY_INPUT: AnnouncementInput = {
  internalName: "",
  type: "general",
  priority: "normal",
  imageUrl: null,
  content: {
    en: { title: "", summary: "", body: "", ctaLabel: "" },
    km: { title: "", summary: "", body: "", ctaLabel: "" },
  },
  ctaUrl: null,
  channels: { inApp: true, banner: false, push: false },
  push: { title: "", body: "", url: "", ttlSeconds: null },
  audience: { type: "all_active", roles: [], userIds: [] },
  pinned: false,
  dismissible: true,
  schedule: { mode: "now", scheduledAt: null, expiresAt: null },
};

/** `?step=` in an address, the names of the former five steps included. */
export function stageOf(step: string | undefined): Stage {
  if (step === "channels" || step === "audience" || step === "readers") return "readers";
  if (step === "schedule" || step === "review" || step === "send") return "send";
  return "message";
}

/** The problems of each stage, from the same checks the server makes. */
export function problemsOf(value: AnnouncementInput): Record<Stage, FieldErrors> {
  return {
    message: validateContentStep(value),
    readers: { ...validateChannelsStep(value), ...validateAudienceStep(value) },
    send: validateScheduleStep(value),
  };
}

/** A field's message key: "content.en.title" is written as content_en_title. */
export const errorKey = (field: string) => field.replaceAll(".", "_");
