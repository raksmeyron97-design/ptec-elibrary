"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowLeft, ExternalLink, Merge, Pencil, Plus, Trash2, UserRound } from "lucide-react";

import { deletePublicationAuthor } from "@/app/actions/publications";
import ActionMenu from "@/components/admin/content/ActionMenu";
import Pick from "@/components/admin/content/Pick";
import { ConfirmDialog, EmptyState, PageHeader, SearchField, useToast } from "@/components/admin/kit";
import type { AdminAuthorRow } from "@/lib/authors/admin";
import AuthorForm from "./AuthorForm";
import MergeAuthorsDialog from "./MergeAuthorsDialog";

const FILTERS = ["all", "incomplete", "duplicates", "hidden"] as const;
type Filter = (typeof FILTERS)[number];

/** Below this, a profile is bare enough to be worth flagging. */
const INCOMPLETE_BELOW = 50;

const inFilter: Record<Filter, (author: AdminAuthorRow) => boolean> = {
  all: () => true,
  incomplete: (author) => author.completeness < INCOMPLETE_BELOW,
  duplicates: (author) => author.duplicateOf.length > 0,
  hidden: (author) => !author.is_published,
};

/**
 * The authors: is this person already here, and whose profile is still empty.
 * Merging is the safe way to remove a duplicate; the server refuses a delete
 * that would take a name off an article. The list is filtered in the browser,
 * because all of it arrives with the page.
 */
export default function AuthorsClient({ authors, tabs }: { authors: AdminAuthorRow[]; tabs: React.ReactNode }) {
  const t = useTranslations("adminArticles");
  const ta = useTranslations("adminArticles.authors");
  const router = useRouter();
  const toast = useToast();

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [editing, setEditing] = useState<AdminAuthorRow | null | undefined>(undefined);
  // Each dialog keeps its author while it closes.
  const [merging, setMerging] = useState<AdminAuthorRow | null>(null);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [deleting, setDeleting] = useState<AdminAuthorRow | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const editorRef = useRef<HTMLDivElement>(null);

  // Send focus to the editor when it opens, so a keyboard user is not left at
  // the list with the form somewhere below them.
  useEffect(() => {
    if (editing !== undefined) editorRef.current?.focus();
  }, [editing]);

  const shown = useMemo(() => {
    const term = query.trim().toLowerCase();
    return authors.filter(
      (author) =>
        inFilter[filter](author) &&
        (!term ||
          [author.full_name, author.full_name_km, author.affiliation_name, author.position_title, author.orcid, author.slug]
            .filter(Boolean)
            .join(" ")
            .toLowerCase()
            .includes(term)),
    );
  }, [authors, query, filter]);

  async function confirmDelete() {
    if (!deleting || busy) return;
    setBusy(true);
    const result = await deletePublicationAuthor(deleting.id);
    setBusy(false);
    setDeleteOpen(false);
    if (!result.success) {
      // The server refuses a delete that would strip bylines and names the safe
      // way instead, so its words are shown as they are.
      setError(result.error ?? ta("deleteFailed"));
      return;
    }
    setError("");
    toast.success(ta("deleted", { name: deleting.full_name }));
    router.refresh();
  }

  const askMerge = (author: AdminAuthorRow) => {
    setMerging(author);
    setMergeOpen(true);
  };
  const askDelete = (author: AdminAuthorRow) => {
    setDeleting(author);
    setDeleteOpen(true);
  };

  // The editor takes over the page while it is open.
  if (editing !== undefined) {
    return (
      <div ref={editorRef} tabIndex={-1} className="outline-none">
        <PageHeader
          breadcrumb={
            <button type="button" className="ct-back" onClick={() => setEditing(undefined)}>
              <ArrowLeft aria-hidden="true" /> {ta("back")}
            </button>
          }
          title={editing ? ta("editTitle") : ta("new")}
          description={editing ? ta("creditedOn", { name: editing.full_name, count: editing.publicationCount }) : ta("newHint")}
          actions={
            editing?.slug ? (
              <a href={`/authors/${editing.slug}`} target="_blank" rel="noopener noreferrer" className="ct-band-link">
                <ExternalLink aria-hidden="true" /> {ta("viewProfile")}
              </a>
            ) : null
          }
        />
        <div className="ct-page max-w-3xl">
          <AuthorForm
            author={editing}
            onSaved={() => {
              toast.success(editing ? ta("updated") : ta("created"));
              setEditing(undefined);
              router.refresh();
            }}
            onCancel={() => setEditing(undefined)}
          />
        </div>
      </div>
    );
  }

  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("authorsSubtitle")}
        actions={
          <button type="button" className="ct-add" onClick={() => setEditing(null)}>
            <Plus aria-hidden="true" /> {ta("new")}
          </button>
        }
      />
      {tabs}

      <div className="adm-tools ct-tools">
        <SearchField value={query} onChange={setQuery} placeholder={ta("search")} />
        <Pick
          name="author-filter"
          label={ta("show")}
          value={filter}
          onChange={(v) => setFilter(v as Filter)}
          options={FILTERS.map((f) => ({ value: f, label: ta(`filter.${f}`, { count: authors.filter(inFilter[f]).length }) }))}
        />
      </div>

      {error && (
        <div role="alert" className="ct-blocked">
          <p>{error}</p>
          <button type="button" className="adm-link" onClick={() => setError("")}>
            {ta("dismiss")}
          </button>
        </div>
      )}

      <div className="ct-count">
        <span role="status">{ta("found", { count: shown.length })}</span>
      </div>

      {shown.length === 0 ? (
        <EmptyState title={authors.length === 0 ? ta("empty") : ta("noMatches")} description={authors.length === 0 ? ta("newHint") : ta("noMatchesHint")} />
      ) : (
        <div className="ct-list">
          <table className="adm-table ct-table">
            <caption className="sr-only">{t("tabAuthors")}</caption>
            <thead>
              <tr>
                <th scope="col">{ta("colAuthor")}</th>
                <th scope="col" style={{ width: 300 }}>{ta("colInstitution")}</th>
                <th scope="col" style={{ width: 120 }}>{t("tabArticles")}</th>
                <th scope="col" style={{ width: 170 }}>{ta("colProfile")}</th>
                <th scope="col" style={{ width: 96 }}>
                  <span className="sr-only">{ta("colActions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((author) => {
                const about = [author.full_name_km, author.position_title].filter(Boolean).join(" · ");
                return (
                  <tr key={author.id}>
                    <td className="ct-c-main">
                      <div className="ct-item">
                        {author.photo_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={author.photo_url} alt="" className="ct-face" />
                        ) : (
                          <span className="ct-face" aria-hidden="true">
                            <UserRound />
                          </span>
                        )}
                        <div>
                          <button type="button" className="adm-title" dir="auto" onClick={() => setEditing(author)}>
                            {author.full_name}
                          </button>
                          {about && <div className="ct-soft">{about}</div>}
                          {author.duplicateOf.length > 0 && (
                            <button type="button" className="ct-warn ct-warn-link" onClick={() => askMerge(author)}>
                              {ta("duplicates", { count: author.duplicateOf.length })}
                            </button>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="ct-c-line ct-soft">{author.affiliation_name || <span className="adm-meta">{ta("noInstitution")}</span>}</td>
                    <td className="ct-c-line ct-soft ct-num">
                      {author.publicationCount}
                      <span className="ct-label"> {ta("articlesWord", { count: author.publicationCount })}</span>
                    </td>
                    <td className="ct-c-line">
                      <span className={`ct-stack ${author.completeness < INCOMPLETE_BELOW ? "ct-warn" : "ct-soft"}`}>{ta("filledIn", { value: author.completeness })}</span>
                      {!author.is_published && <span className="ct-stack adm-meta">{ta("hidden")}</span>}
                    </td>
                    <td className="ct-c-acts">
                      <div className="ct-acts">
                        <button
                          type="button"
                          className="adm-act ct-wide"
                          aria-label={ta("editNamed", { name: author.full_name })}
                          title={ta("edit")}
                          onClick={() => setEditing(author)}
                        >
                          <Pencil aria-hidden="true" />
                        </button>
                        <ActionMenu
                          label={t("menuFor", { title: author.full_name })}
                          groups={[
                            [
                              { key: "edit", label: ta("edit"), icon: Pencil, run: () => setEditing(author) },
                              Boolean(author.slug) && { key: "view", label: ta("viewProfile"), icon: ExternalLink, href: `/authors/${author.slug}`, newTab: true },
                              authors.length > 1 && { key: "merge", label: ta("merge"), icon: Merge, run: () => askMerge(author) },
                            ],
                            [{ key: "delete", label: t("delete"), icon: Trash2, danger: true, run: () => askDelete(author) }],
                          ]}
                        />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {merging && (
        <MergeAuthorsDialog
          key={merging.id}
          open={mergeOpen}
          source={merging}
          candidates={authors}
          onCancel={() => setMergeOpen(false)}
          onDone={(message) => {
            setMergeOpen(false);
            toast.success(message);
            router.refresh();
          }}
        />
      )}

      <ConfirmDialog
        open={deleteOpen}
        tone="danger"
        title={ta("deleteTitle", { name: deleting?.full_name ?? "" })}
        description={deleting?.publicationCount ? ta("deleteCredited", { count: deleting.publicationCount }) : ta("deleteBody")}
        hint={deleting?.publicationCount ? ta("deleteHint") : undefined}
        confirmLabel={t("delete")}
        busyLabel={t("deleting")}
        cancelLabel={ta("cancel")}
        busy={busy}
        onCancel={() => setDeleteOpen(false)}
        onConfirm={confirmDelete}
      />
    </>
  );
}
