import type {
  BilingualEntry, LearningPathDetail, LearningPathStatus, PathDifficulty, PathInput, PathLanguage, PathStepInput,
} from "@/app/actions/learning-paths";
import { toTimeInput } from "@/components/admin/content/dates";

export type EditableStep = PathStepInput & { _key: string; coverUrl?: string | null; resourceUnavailable?: boolean };
export type EditableModule = { _key: string; title: string; title_km: string | null; description: string | null; description_km: string | null; steps: EditableStep[] };

/** Everything the editor can change, as the fields hold it. */
export type PathDraft = {
  title: string;
  titleKm: string;
  description: string;
  descriptionKm: string;
  audience: string;
  subject: string;
  difficulty: PathDifficulty | "";
  language: PathLanguage | "";
  coverUrl: string;
  estimatedMinutes: string;
  outcomes: BilingualEntry[];
  prerequisites: BilingualEntry[];
  tags: string[];
  status: LearningPathStatus;
  scheduledAt: string;
  featured: boolean;
  seoTitle: string;
  seoDescription: string;
  ogImageUrl: string;
  modules: EditableModule[];
};

export type Stage = "details" | "curriculum" | "publish";
export type PathIssue = { stage: Stage; key: string; values?: Record<string, string | number> };

let keySeq = 0;
export const nextKey = () => `k-${Date.now()}-${keySeq++}`;

export const emptyModule = (): EditableModule => ({ _key: nextKey(), title: "", title_km: null, description: null, description_km: null, steps: [] });

export function draftOf(path: LearningPathDetail | null): PathDraft {
  return {
    title: path?.title ?? "",
    titleKm: path?.title_km ?? "",
    description: path?.description ?? "",
    descriptionKm: path?.description_km ?? "",
    audience: path?.audience ?? "",
    subject: path?.subject ?? "",
    difficulty: path?.difficulty ?? "",
    language: path?.language ?? "",
    coverUrl: path?.cover_url ?? "",
    estimatedMinutes: path?.estimated_minutes != null ? String(path.estimated_minutes) : "",
    outcomes: path?.outcomes ?? [],
    prerequisites: path?.prerequisites ?? [],
    tags: path?.tags ?? [],
    status: path?.status ?? "draft",
    scheduledAt: toTimeInput(path?.scheduled_at),
    featured: path?.featured ?? false,
    seoTitle: path?.seo_title ?? "",
    seoDescription: path?.seo_description ?? "",
    ogImageUrl: path?.og_image_url ?? "",
    modules: (path?.modules ?? []).map((m) => ({
      _key: m.id,
      title: m.title,
      title_km: m.title_km,
      description: m.description,
      description_km: m.description_km,
      steps: m.steps.map((s) => ({
        _key: s.id,
        resource_type: s.resource_type,
        resource_id: s.resource_id,
        resource_title: s.resource_title,
        external_url: s.external_url,
        instruction: s.instruction,
        instruction_km: s.instruction_km,
        est_minutes: s.est_minutes,
        is_required: s.is_required,
        coverUrl: s.coverUrl,
        resourceUnavailable: s.missing,
      })),
    })),
  };
}

/** What savePath() takes, without the status: the caller decides that. */
export function inputOf(d: PathDraft): PathInput {
  return {
    title: d.title,
    title_km: d.titleKm || null,
    description: d.description || null,
    description_km: d.descriptionKm || null,
    audience: d.audience || null,
    subject: d.subject || null,
    difficulty: d.difficulty || null,
    language: d.language || null,
    cover_url: d.coverUrl || null,
    estimated_minutes: d.estimatedMinutes.trim() ? Number(d.estimatedMinutes) : null,
    outcomes: d.outcomes,
    prerequisites: d.prerequisites,
    tags: d.tags,
    seo_title: d.seoTitle || null,
    seo_description: d.seoDescription || null,
    og_image_url: d.ogImageUrl || null,
    modules: d.modules.map((m) => ({
      title: m.title,
      title_km: m.title_km,
      description: m.description,
      description_km: m.description_km,
      steps: m.steps.map((s) => ({
        resource_type: s.resource_type,
        resource_id: s.resource_id,
        resource_title: s.resource_title,
        external_url: s.external_url,
        instruction: s.instruction,
        instruction_km: s.instruction_km,
        est_minutes: s.est_minutes,
        is_required: s.is_required,
      })),
    })),
  };
}

/** What stops the path from being saved, and what only looks unfinished. Each
 *  one names the stage that can put it right. */
export function checkPath(d: PathDraft): { errors: PathIssue[]; warnings: PathIssue[] } {
  const errors: PathIssue[] = [];
  const warnings: PathIssue[] = [];
  if (!d.title.trim()) errors.push({ stage: "details", key: "noTitle" });
  const minutes = d.estimatedMinutes.trim();
  if (minutes && !(Number(minutes) >= 0)) errors.push({ stage: "details", key: "badDuration" });
  if (d.modules.length === 0) errors.push({ stage: "curriculum", key: "noModules" });
  d.modules.forEach((m, i) => {
    const title = m.title || `#${i + 1}`;
    if (!m.title.trim()) errors.push({ stage: "curriculum", key: "moduleNoTitle", values: { index: i + 1 } });
    if (m.steps.length === 0) errors.push({ stage: "curriculum", key: "moduleNoSteps", values: { title } });
    for (const s of m.steps) {
      if (s.resource_type === "external" && !s.external_url?.trim()) errors.push({ stage: "curriculum", key: "stepNoUrl", values: { title } });
      if (s.resource_type !== "external" && !s.resource_id) errors.push({ stage: "curriculum", key: "stepNoResource", values: { title } });
      if (s.resourceUnavailable) warnings.push({ stage: "curriculum", key: "stepUnavailable", values: { title: s.resource_title || "–" } });
    }
  });
  if (d.status === "scheduled" && !d.scheduledAt) errors.push({ stage: "publish", key: "noSchedule" });
  if (!d.titleKm.trim()) warnings.push({ stage: "details", key: "noTitleKm" });
  if (!d.description.trim()) warnings.push({ stage: "details", key: "noDescription" });
  if (d.outcomes.length === 0) warnings.push({ stage: "details", key: "noOutcomes" });
  return { errors, warnings };
}

/** The total the public page shows: the typed one, or the steps added up. */
export function minutesOf(d: PathDraft): number | null {
  const typed = Number(d.estimatedMinutes);
  if (d.estimatedMinutes.trim() && typed > 0) return typed;
  return stepMinutes(d.modules.flatMap((m) => m.steps));
}
export const stepMinutes = (steps: EditableStep[]) => steps.reduce((sum, s) => sum + (s.est_minutes ?? 0), 0) || null;
