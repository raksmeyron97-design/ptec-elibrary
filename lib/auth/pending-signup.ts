"use client";

import { useSyncExternalStore } from "react";

/**
 * Which address is waiting for its code, so a refresh (or the login page) can
 * return to code entry. Per tab, and never the password or the code.
 */
export interface PendingSignup {
  email: string;
  /** When this tab last asked for a code; null when it did not. */
  sentAt: number | null;
}

const KEY = "ptec.signup.pending";
const listeners = new Set<() => void>();
// Used when the browser refuses storage: the screen still works until a refresh.
let memory: string | null = null;

function readRaw(): string | null {
  try {
    return sessionStorage.getItem(KEY) ?? memory;
  } catch {
    return memory;
  }
}

function parse(raw: string | null): PendingSignup | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<PendingSignup> | null;
    if (typeof value?.email !== "string" || !value.email) return null;
    return { email: value.email, sentAt: typeof value.sentAt === "number" ? value.sentAt : null };
  } catch {
    return null;
  }
}

export function setPendingSignup(pending: PendingSignup | null): void {
  memory = pending ? JSON.stringify(pending) : null;
  try {
    if (memory) sessionStorage.setItem(KEY, memory);
    else sessionStorage.removeItem(KEY);
  } catch {
    /* memory holds it */
  }
  listeners.forEach((notify) => notify());
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
}

export function usePendingSignup(): PendingSignup | null {
  return parse(useSyncExternalStore(subscribe, readRaw, () => null));
}
