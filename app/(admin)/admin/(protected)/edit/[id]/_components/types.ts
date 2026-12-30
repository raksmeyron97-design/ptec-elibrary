import type { BookFileAccess } from "@/lib/books/access";
import type { AudienceReading } from "@/lib/books/audience";

/** The record as the page loaded it. */
export type Initial = {
  id: string;
  slug: string;
  title: string;
  author: string;
  category: string;
  department: string;
  language: string;
  isbn: string;
  publisher: string;
  /** Null when no year is stored. Never the current year: saving would store it. */
  year: number | null;
  /** The year is what an import wrote for a blank one, unless confirmed (0196). */
  yearConfirmed: boolean;
  /** The year the record was created, the only one that needs confirming. */
  createdYear: number | null;
  pages: number;
  summary: string;
  coverUrl: string | null;
  storageFolder: string | null;
  tags: string[];
  license?: string;
  seoTitle: string;
  seoDescription: string;
  ogImage: string;
  /**
   * Whether a PDF is attached — NOT its URL.
   *
   * This form is a client component, so every field here is serialised into
   * the page. `book_files.file_url` is a credential-free, permanent,
   * unlogged link to the PDF (lib/books/storage-url-exposure.test.ts), and
   * all three uses below only ever asked whether a file exists.
   */
  hasFile: boolean;
  fileSizeKb: number | null;
  fileFormat: string | null;
  /* Library policy (migration 0131). */
  fileAccess: BookFileAccess;
  downloadDisabledReason: string;
  /* Who the file is for (migration 0187). */
  audienceScope: AudienceReading;
  /* Editorial state, for the Review & Verify tab. */
  status: string;
  verifiedAt: string | null;
  verifierName: string | null;
  sourceAttribution: string;
};

/** The fields this form refuses to save without — the same set `updateBook` requires. */
export type RequiredField = "title" | "author" | "language" | "category" | "department";
export type FieldErrors = Partial<Record<RequiredField, string>>;

/** The dropdowns whose picks the form follows. */
export type SelectField = "category" | "department" | "language" | "license";
