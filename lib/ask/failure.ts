// lib/ask/failure.ts — what the assistant widget tells a reader when a request
// fails, and which turns it sends back as history. Pure, so both are tested
// offline (lib/ask/failure.test.ts).
//
// The widget used to answer every failure with one sentence, "Sorry, something
// went wrong", which covered a database outage, a Cloudflare 502, a rejected
// message and a lost connection alike. Neither the reader nor whoever they
// reported it to could tell those apart. Each failure now has its own
// sentence, plus a short reference (`503 unavailable`) that can be read back.

/** Translation keys in the `ask` namespace. */
export type AskFailureMessage =
  | "loginRequired"
  | "quotaReached"
  | "slowDown"
  | "busy"
  | "errorDuplicate"
  | "errorBadRequest"
  | "errorUnavailable"
  | "errorServer"
  | "errorNetwork";

export type AskFailureKind =
  | "auth"
  | "quota"
  | "cooldown"
  | "global_limit"
  | "duplicate"
  | "bad_request"
  | "unavailable"
  | "server"
  | "network";

export interface AskFailure {
  kind: AskFailureKind;
  message: AskFailureMessage;
  /**
   * Shown under the message so a reader can quote it. Null where the message
   * already says everything (sign in, quota, slow down, busy).
   */
  ref: string | null;
}

export type AskFailureInput =
  /** The server answered with a non-2xx status. `body` is its parsed JSON, or null when it was not JSON. */
  | { status: number; body: unknown }
  /** fetch() itself threw: offline, DNS, connection reset. */
  | { network: true }
  /** A 2xx whose body could not be read as an answer. */
  | { malformed: true; status: number };

function errorCode(body: unknown): string | null {
  if (typeof body !== "object" || body === null) return null;
  const code = (body as { error?: unknown }).error;
  return typeof code === "string" ? code : null;
}

export function classifyAskFailure(input: AskFailureInput): AskFailure {
  if ("network" in input) return { kind: "network", message: "errorNetwork", ref: "network" };
  if ("malformed" in input) {
    return { kind: "server", message: "errorServer", ref: `${input.status} bad response` };
  }

  const { status } = input;
  const code = errorCode(input.body);

  if (status === 401 || code === "auth") return { kind: "auth", message: "loginRequired", ref: null };
  if (code === "quota") return { kind: "quota", message: "quotaReached", ref: null };
  if (code === "cooldown") return { kind: "cooldown", message: "slowDown", ref: null };
  if (code === "global_limit") return { kind: "global_limit", message: "busy", ref: null };
  if (code === "duplicate") return { kind: "duplicate", message: "errorDuplicate", ref: `${status} duplicate` };
  if (code === "bad_request") return { kind: "bad_request", message: "errorBadRequest", ref: `${status} bad_request` };
  // The route's own refusal: it answered, in JSON, that it could not serve
  // this one (database or provider trouble). Temporary by construction.
  if (code === "unavailable" || code === "db_error") {
    return { kind: "unavailable", message: "errorUnavailable", ref: `${status} ${code}` };
  }
  // Anything else never reached the route's own error handling: a proxy page
  // (Cloudflare 502/524 is HTML, not JSON), a crash, or a timeout.
  return { kind: "server", message: "errorServer", ref: code ? `${status} ${code}` : String(status) };
}

export interface HistoryTurn {
  role: "user" | "assistant";
  text: string;
  isError?: boolean;
}

/** Same cap the route enforces on a conversation (6 turns). */
export const HISTORY_TURNS = 6;

/**
 * The turns sent with a new question, in the API's role vocabulary.
 *
 * A failed exchange is dropped as a PAIR: the error bubble is the widget
 * talking, not the model, and leaving the question that produced it in place
 * made every retry fail. The server refuses a user turn that repeats the one
 * before it verbatim (`isDuplicateTurn`, a double-submit guard), so retyping
 * a question after an error was answered with another error, every time.
 */
export function historyForRequest(
  messages: readonly HistoryTurn[],
  next: string,
): { role: "user" | "model"; text: string }[] {
  const kept: HistoryTurn[] = [];
  for (const m of messages) {
    if (m.role === "assistant" && m.isError) {
      if (kept.length && kept[kept.length - 1].role === "user") kept.pop();
      continue;
    }
    kept.push(m);
  }
  kept.push({ role: "user", text: next });
  return kept
    .slice(-HISTORY_TURNS)
    .map((m) => ({ role: m.role === "assistant" ? "model" : "user", text: m.text }));
}
