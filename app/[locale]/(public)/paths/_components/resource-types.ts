import type { StepResourceType } from "@/app/actions/learning-paths";

/** `paths` namespace label key for each kind of step resource. */
export const RESOURCE_TYPE_KEY: Record<StepResourceType, string> = {
  book: "typeEbook",
  research: "typeThesis",
  catalog: "typePhysical",
  publication: "typePublication",
  external: "typeLink",
};

/** Display order for a path's "Format" summary — the library's own holdings first. */
export const RESOURCE_TYPE_ORDER: StepResourceType[] = ["book", "research", "publication", "catalog", "external"];
