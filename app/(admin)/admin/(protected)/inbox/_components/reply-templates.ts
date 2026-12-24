/**
 * Ready-made replies. They are emailed to readers, so the wording is the
 * library's own and stays the same whatever language the admin panel is in;
 * only their names in the menu are translated (adminInbox.template).
 */
export const REPLY_TEMPLATES = [
  {
    key: "general",
    body: "Hello {name},\n\nThank you for contacting PTEC Library. We have reviewed your message and will be happy to help.\n\nBest regards,\nPTEC Library Team",
  },
  {
    key: "book_request",
    body: "Hello {name},\n\nThank you for your book request. We will check the library catalog and let you know about availability or possible alternatives.\n\nBest regards,\nPTEC Library Team",
  },
  {
    key: "thesis_support",
    body: "Hello {name},\n\nThank you for contacting us about thesis or research support. Please share any additional details, such as title, author, program, or year, so we can help locate the material.\n\nBest regards,\nPTEC Library Team",
  },
  {
    key: "account_problem",
    body: "Hello {name},\n\nThank you for reporting this account issue. We are checking your library account and will follow up with the next step shortly.\n\nBest regards,\nPTEC Library Team",
  },
  {
    key: "technical_problem",
    body: "Hello {name},\n\nThank you for reporting the technical problem. Please send any screenshots, device details, or browser information that may help us reproduce the issue.\n\nBest regards,\nPTEC Library Team",
  },
  {
    key: "follow_up",
    body: "Hello {name},\n\nThank you for your message. Could you please send a few more details so we can assist you more accurately?\n\nBest regards,\nPTEC Library Team",
  },
  {
    key: "closing",
    body: "Hello {name},\n\nWe believe this request has been resolved. Thank you for contacting PTEC Library, and please reach out again if you need more help.\n\nBest regards,\nPTEC Library Team",
  },
] as const;

export type ReplyTemplateKey = (typeof REPLY_TEMPLATES)[number]["key"];

/** Adds a template under whatever is already written. */
export function withTemplate(body: string, key: string, name: string): string {
  const template = REPLY_TEMPLATES.find((item) => item.key === key);
  if (!template) return body;
  const text = template.body.replaceAll("{name}", () => name);
  return body.trim() ? `${body.trim()}\n\n${text}` : text;
}
