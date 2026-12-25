"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { autosavePostDraft, discardPostDraft, getPostDraft, type PostDraftKey, type PostDraftPayload } from "@/app/actions/post-drafts";

export type AutosaveStatus = "idle" | "unsaved" | "saving" | "saved" | "error";

const NEW_POST_DRAFT_KEY_STORAGE = "post-draft-key:new";

/**
 * Keeps what is typed as a draft of its own (migration 0074). It never touches
 * the live post: an unfinished edit must not reach a published page.
 */
export function usePostAutosave(postId: string | undefined, payload: PostDraftPayload) {
  const [draftKey, setDraftKey] = useState("");
  const [status, setStatus] = useState<AutosaveStatus>("idle");
  const [found, setFound] = useState<{ payload: PostDraftPayload; updatedAt: string } | null>(null);
  const didMount = useRef(false);
  const dirty = useRef(false);
  const latest = useRef(payload);
  const words = JSON.stringify(payload);

  useEffect(() => {
    latest.current = payload;
  });

  // A new post has no id yet, so this tab makes a key for its draft.
  useEffect(() => {
    if (postId) return;
    const key = sessionStorage.getItem(NEW_POST_DRAFT_KEY_STORAGE) ?? crypto.randomUUID();
    sessionStorage.setItem(NEW_POST_DRAFT_KEY_STORAGE, key);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sessionStorage exists only in the browser
    setDraftKey(key);
  }, [postId]);

  const targetId = postId ? `post:${postId}` : draftKey ? `key:${draftKey}` : null;
  const target = useCallback((): PostDraftKey | null => (postId ? { postId } : draftKey ? { draftKey } : null), [postId, draftKey]);

  useEffect(() => {
    const key = target();
    if (!key) return;
    getPostDraft(key).then((draft) => { if (draft) setFound(draft); }).catch(() => {});
  }, [target]);

  const save = useCallback(async () => {
    const key = target();
    if (!key) return;
    setStatus("saving");
    const res = await autosavePostDraft(key, latest.current);
    dirty.current = false;
    setStatus(res.success ? "saved" : "error");
  }, [target]);

  // Two seconds after the last change.
  useEffect(() => {
    if (!targetId) return;
    if (!didMount.current) { didMount.current = true; return; }
    dirty.current = true;
    setStatus("unsaved");
    const timer = setTimeout(save, 2000);
    return () => clearTimeout(timer);
  }, [words, targetId, save]);

  // Someone who never stops typing for two seconds is saved every 25.
  useEffect(() => {
    const interval = setInterval(() => { if (dirty.current) save(); }, 25_000);
    return () => clearInterval(interval);
  }, [save]);

  useEffect(() => {
    function onLeave(e: BeforeUnloadEvent) {
      if (status === "unsaved" || status === "saving") {
        e.preventDefault();
        e.returnValue = "";
      }
    }
    window.addEventListener("beforeunload", onLeave);
    return () => window.removeEventListener("beforeunload", onLeave);
  }, [status]);

  return {
    status,
    found,
    forget: () => setFound(null),
    /** Deletes the stored draft; a failure is not worth stopping for. */
    discard: () => {
      const key = target();
      if (key) discardPostDraft(key).catch(() => {});
    },
    markSaved: () => {
      dirty.current = false;
      setStatus("idle");
    },
  };
}
