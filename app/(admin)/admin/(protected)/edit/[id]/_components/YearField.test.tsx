import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "@/messages/en.json";
import YearField from "./YearField";

const words = messages.adminEbooks.edit.details;

function show(initial: { year: number | null; yearConfirmed: boolean; createdYear: number | null }) {
  const { container } = render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <form>
        <YearField initial={initial} disabled={false} />
      </form>
    </NextIntlClientProvider>,
  );
  const posted = () => {
    const fd = new FormData(container.querySelector("form")!);
    return [fd.get("year"), fd.get("yearConfirmed")];
  };
  return { posted, year: screen.getByLabelText(words.year) };
}

describe("<YearField>", () => {
  it("warns about an unconfirmed creation-year date, and posts the tick", () => {
    const { posted } = show({ year: 2026, yearConfirmed: false, createdYear: 2026 });
    expect(screen.getByText(words.yearUnconfirmed)).toBeInTheDocument();
    expect(posted()).toEqual(["2026", null]);
    fireEvent.click(screen.getByRole("checkbox"));
    expect(posted()).toEqual(["2026", "1"]);
    expect(screen.queryByText(words.yearUnconfirmed)).toBeNull();
  });

  it("shows a missing year as blank, never as the current year", () => {
    const { posted } = show({ year: null, yearConfirmed: false, createdYear: 2026 });
    expect(posted()).toEqual(["", null]);
    expect(screen.getByText(words.yearBlankHint)).toBeInTheDocument();
  });

  it("takes a typed year as confirmed", () => {
    const { posted, year } = show({ year: null, yearConfirmed: false, createdYear: 2026 });
    fireEvent.change(year, { target: { value: "2026" } });
    expect(posted()).toEqual(["2026", "1"]);
  });

  it("asks nothing about any other year", () => {
    show({ year: 2019, yearConfirmed: false, createdYear: 2026 });
    expect(screen.queryByRole("checkbox")).toBeNull();
  });
});
