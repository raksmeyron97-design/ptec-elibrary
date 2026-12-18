import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";

import enMessages from "@/messages/en.json";
import { resolveLibraryStatus } from "@/lib/about/status";
import VisitStatus from "./VisitStatus";

// Ported from the old LibraryNow.test.tsx (audit 2026-07-26, issue #7). The
// band's weekly hours are pinned by lib/home/visit.test.ts; what stays here
// is the half that concerns the live line: it must not claim open or closed
// in HTML that may have been cached, and it must say something once the
// browser has taken over.

// PTEC spec used across lib/library-hours.test.ts: weekdays 7–17, Sat 8–16.
const SPEC = ["Mo-Fr 07:00-17:00", "Sa 08:00-16:00"];
const STATUS_WORDS = /open|closed|opens|closes/i;

function band() {
  return (
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <VisitStatus
        initialStatus={resolveLibraryStatus(new Date(), SPEC, [])}
        spec={SPEC}
        closures={[]}
        locale="en"
      />
    </NextIntlClientProvider>
  );
}

describe("VisitStatus — the Library now band's live line", () => {
  it("claims nothing in the server-rendered (cacheable) HTML", () => {
    const html = renderToString(band());
    expect(html.replace(/<[^>]+>/g, "")).not.toMatch(STATUS_WORDS);
  });

  it("states the live status once it renders in the browser", () => {
    render(band());
    expect(screen.getByText(STATUS_WORDS)).toBeInTheDocument();
  });
});
