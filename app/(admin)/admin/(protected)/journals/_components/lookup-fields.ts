import type { JournalSuggestion } from "@/lib/journals/lookup";

/** The form's own label for each value a registry can suggest. */
export const LOOKUP_FIELD_LABEL = {
  title: "fieldTitle",
  publisher_name: "fieldPublisher",
  print_issn: "fieldPrintIssn",
  e_issn: "fieldEIssn",
  issn_l: "fieldIssnL",
  country: "fieldCountry",
  subjects: "fieldSubjects",
} as const satisfies Record<keyof JournalSuggestion, string>;
