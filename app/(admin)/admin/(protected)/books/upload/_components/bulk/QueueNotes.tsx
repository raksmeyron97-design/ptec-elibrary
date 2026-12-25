export type QueueNote = {
  tone: "bad" | "wait" | "plain";
  /** Rows it is about. Zero leaves the note out. */
  count: number;
  text: string;
  action?: { label: string; run: () => void };
};

/** What the operator should know about the queue before it starts, one block
 *  for each degree of urgency. */
export default function QueueNotes({ notes }: { notes: QueueNote[] }) {
  return (["bad", "wait", "plain"] as const).map((tone) => {
    const shown = notes.filter((note) => note.tone === tone && note.count > 0);
    if (shown.length === 0) return null;
    return (
      <ul
        key={tone}
        role={tone === "bad" ? "alert" : undefined}
        className={`af-note mb-4 ${tone === "plain" ? "" : `af-note--${tone}`}`}
      >
        {shown.map((note) => (
          <li key={note.text}>
            {note.text}{" "}
            {note.action && (
              <button type="button" onClick={note.action.run} className="adm-link">
                {note.action.label}
              </button>
            )}
          </li>
        ))}
      </ul>
    );
  });
}
