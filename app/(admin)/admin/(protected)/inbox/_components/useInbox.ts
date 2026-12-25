"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import {
  adminAddContactNote,
  adminDeleteContactMessage,
  adminGetContactMessage,
  adminListContactMessages,
  adminReplyToContactMessage,
  adminRetryContactEmail,
  adminSaveContactReplyDraft,
  adminUpdateContactMessagePriority,
  adminUpdateContactMessageStatus,
  type ContactDetail,
  type ContactMessage,
  type ContactPriority,
  type ContactStatus,
  type ContactStatusFilter,
  type ListContactMessagesResult,
  type RetryEmailKind,
} from "@/app/actions/contact-messages";
import type { ContactCategory } from "@/lib/contact/validate";
import { useToast } from "@/components/admin/kit";
import { FIRST_VIEW, PAGE_SIZE, replyFormOf, serverErrorKey, type ReplyForm } from "./inbox-data";

export type InboxQuery = { status: ContactStatusFilter; category: ContactCategory | "all"; search: string };
export type InboxBusy = "send" | "sendClose" | "draft" | "note" | RetryEmailKind | null;
export type Inbox = ReturnType<typeof useInbox>;

/** The list, the open message and everything that can be done to it. */
export function useInbox(initial: ListContactMessagesResult, openedAt: string) {
  const t = useTranslations("adminInbox");
  const toast = useToast();

  const [list, setList] = useState(initial);
  const [now, setNow] = useState(() => new Date(openedAt).getTime());
  const [loadingList, setLoadingList] = useState(false);
  const [query, setQuery] = useState<InboxQuery>({ status: FIRST_VIEW, category: "all", search: "" });

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ContactDetail | null>(null);
  /** Where the open message was, for when it leaves the list it was opened from. */
  const [lastIndex, setLastIndex] = useState(0);

  // Unsent text is kept for each message, so looking at another one or
  // mistyping a filter does not throw a reply away.
  const [forms, setForms] = useState<Record<string, ReplyForm>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<InboxBusy>(null);

  // The latest values, for work that finishes after a render or a timer.
  const latestQuery = useRef(query);
  const latestId = useRef<string | null>(null);
  const listRun = useRef(0);
  const searchTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(searchTimer.current), []);

  const pages = Math.max(1, Math.ceil(list.total / PAGE_SIZE));
  const index = list.messages.findIndex((message) => message.id === selectedId);

  function close() {
    latestId.current = null;
    setSelectedId(null);
    setDetail(null);
  }

  async function load(page: number) {
    const run = ++listRun.current;
    setLoadingList(true);
    try {
      const { status, category, search } = latestQuery.current;
      const params = { status, category, search: search || undefined, pageSize: PAGE_SIZE };
      let res = await adminListContactMessages({ ...params, page });
      // The last message of the last page was just dealt with.
      if (res.messages.length === 0 && page > 1) res = await adminListContactMessages({ ...params, page: page - 1 });
      if (run !== listRun.current) return null;
      setList(res);
      setNow(Date.now());
      return res;
    } catch {
      if (run === listRun.current) toast.error(t("error.loadList"));
      return null;
    } finally {
      if (run === listRun.current) setLoadingList(false);
    }
  }

  /** A new view of the list. The open message closes if it is not part of it. */
  async function filter(patch: Partial<InboxQuery>) {
    latestQuery.current = { ...latestQuery.current, ...patch };
    setQuery(latestQuery.current);
    const res = await load(1);
    if (res && !res.messages.some((message) => message.id === latestId.current)) close();
  }

  function search(value: string) {
    window.clearTimeout(searchTimer.current);
    searchTimer.current = window.setTimeout(() => void filter({ search: value.trim() }), 300);
  }

  function patchMessage(message: Partial<ContactMessage> & { id: string }) {
    setList((prev) => ({
      ...prev,
      messages: prev.messages.map((row) => (row.id === message.id ? { ...row, ...message } : row)),
    }));
    setDetail((prev) =>
      prev?.message.id === message.id ? { ...prev, message: { ...prev.message, ...message } } : prev,
    );
  }

  /** A fresh copy from the server, unless another message was opened meanwhile. */
  function applyDetail(next: ContactDetail | null | undefined) {
    if (!next) return;
    setDetail((prev) => (prev?.message.id === next.message.id ? next : prev));
    patchMessage(next.message);
  }

  async function open(message: ContactMessage, at: number) {
    latestId.current = message.id;
    setSelectedId(message.id);
    setLastIndex(at);
    setDetail(null);
    try {
      const res = await adminGetContactMessage(message.id);
      if (latestId.current !== message.id) return;
      if (!res) {
        toast.error(t("error.notFound"));
        close();
        return;
      }
      setDetail(res);
      patchMessage(res.message);
      // Opening a new message marks it read, which changes the counts.
      if (res.message.status !== message.status) await load(list.page);
    } catch {
      if (latestId.current !== message.id) return;
      toast.error(t("error.loadMessage"));
      close();
    }
  }

  // A message that was answered leaves "Needs attention" but stays open; the
  // one after it has then moved up into its place.
  const nextIndex = index >= 0 ? index + 1 : lastIndex;
  const prevIndex = (index >= 0 ? index : lastIndex) - 1;
  const hasNext = nextIndex < list.messages.length || list.page < pages;
  const hasPrev = prevIndex >= 0 || list.page > 1;

  async function step(direction: 1 | -1) {
    const at = direction === 1 ? nextIndex : prevIndex;
    const here = list.messages[at];
    if (here) return open(here, at);
    if (direction === 1 ? !hasNext : !hasPrev) return;
    const res = await load(list.page + direction);
    if (!res || res.messages.length === 0) return;
    const edge = direction === 1 ? 0 : res.messages.length - 1;
    await open(res.messages[edge], edge);
  }

  /** Runs one change at a time and turns a thrown error into a message. */
  async function run(kind: InboxBusy, failure: "send" | "draft" | "note" | "retry", work: () => Promise<boolean>) {
    setBusy(kind);
    try {
      return await work();
    } catch {
      toast.error(t(`error.${failure}`));
      return false;
    } finally {
      setBusy(null);
    }
  }

  const form = detail ? (forms[detail.message.id] ?? replyFormOf(detail)) : null;
  const note = detail ? (notes[detail.message.id] ?? "") : "";

  function editForm(patch: Partial<ReplyForm>) {
    if (!detail || !form) return;
    setForms((prev) => ({ ...prev, [detail.message.id]: { ...form, ...patch } }));
  }
  function editNote(value: string) {
    if (detail) setNotes((prev) => ({ ...prev, [detail.message.id]: value }));
  }
  function forgetForm(id: string) {
    setForms((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }
  const payload = (values: ReplyForm) => ({
    subject: values.subject,
    replyBody: values.body,
    cc: values.cc.trim() || undefined,
    bcc: values.bcc.trim() || undefined,
  });

  async function sendReply(sendAndClose: boolean) {
    if (!detail || !form) return false;
    const { id } = detail.message;
    return run(sendAndClose ? "sendClose" : "send", "send", async () => {
      const res = await adminReplyToContactMessage(id, { ...payload(form), sendAndClose });
      if (!res.success) {
        toast.error(t(`error.${serverErrorKey(res.error, "send")}`));
        return false;
      }
      // Sent or not, the reply is now part of the conversation, where a failed
      // one can be tried again.
      forgetForm(id);
      applyDetail(res.detail);
      if (res.warning) toast.warning(t("toast.replyNotDelivered"));
      else toast.success(t(sendAndClose ? "toast.sentAndClosed" : "toast.sent"));
      await load(list.page);
      return true;
    });
  }

  async function saveDraft() {
    if (!detail || !form) return false;
    const { id } = detail.message;
    return run("draft", "draft", async () => {
      const res = await adminSaveContactReplyDraft(id, payload(form));
      if (!res.success) {
        toast.error(t("error.draft"));
        return false;
      }
      setDetail((prev) => (prev?.message.id === id ? { ...prev, draft: res.draft ?? null } : prev));
      forgetForm(id);
      toast.success(t(res.draft ? "toast.draft" : "toast.draftCleared"));
      return true;
    });
  }

  async function addNote() {
    if (!detail || !note.trim()) return false;
    const { id } = detail.message;
    return run("note", "note", async () => {
      const res = await adminAddContactNote(id, note);
      if (!res.success || !res.note) {
        toast.error(t(`error.${serverErrorKey(res.error, "note")}`));
        return false;
      }
      const added = res.note;
      setDetail((prev) => (prev?.message.id === id ? { ...prev, notes: [...prev.notes, added] } : prev));
      setNotes((prev) => ({ ...prev, [id]: "" }));
      toast.success(t("toast.note"));
      return true;
    });
  }

  async function retry(kind: RetryEmailKind) {
    if (!detail) return;
    const { id } = detail.message;
    await run(kind, "retry", async () => {
      const res = await adminRetryContactEmail(id, kind);
      applyDetail(res.detail);
      if (res.success) toast.success(t("toast.retried"));
      else toast.error(t(`error.${serverErrorKey(res.error, "retry")}`));
      await load(list.page);
      return res.success;
    });
  }

  async function setStatus(id: string, status: ContactStatus) {
    try {
      const res = await adminUpdateContactMessageStatus(id, status);
      if ("error" in res) {
        toast.error(t(`error.${serverErrorKey(res.error, "status")}`));
        return;
      }
      patchMessage({ id, status });
      toast.success(t(status === "spam" ? "toast.spam" : "toast.status"));
      await load(list.page);
    } catch {
      toast.error(t("error.status"));
    }
  }

  async function setPriority(id: string, priority: ContactPriority) {
    try {
      const res = await adminUpdateContactMessagePriority(id, priority);
      if ("error" in res) {
        toast.error(t("error.priority"));
        return;
      }
      patchMessage({ id, priority });
      toast.success(t("toast.priority"));
    } catch {
      toast.error(t("error.priority"));
    }
  }

  async function remove(id: string) {
    try {
      const res = await adminDeleteContactMessage(id);
      if ("error" in res) {
        toast.error(t("error.delete"));
        return;
      }
      if (latestId.current === id) close();
      forgetForm(id);
      toast.success(t("toast.deleted"));
      await load(list.page);
    } catch {
      toast.error(t("error.delete"));
    }
  }

  async function copyEmail(email: string) {
    try {
      await navigator.clipboard.writeText(email);
      toast.success(t("toast.copied"));
    } catch {
      toast.error(t("error.copy"));
    }
  }

  return {
    list, now, pages, query, loadingList, filter, search, goToPage: load,
    selectedId, detail, open, close, step, hasNext, hasPrev,
    position: index >= 0 ? (list.page - 1) * PAGE_SIZE + index + 1 : null,
    form, editForm, note, editNote, busy,
    sendReply, saveDraft, addNote, retry, setStatus, setPriority, remove, copyEmail,
  };
}
