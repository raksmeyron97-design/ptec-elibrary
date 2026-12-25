// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, expect, it, vi } from "vitest";
import messages from "@/messages/en.json";
import type { TeamSection } from "../../actions";
import DeleteSectionDialog from "./DeleteSectionDialog";

const section = (id: string, name_en: string) => ({ id, name_en, name_km: "ផ្នែក" }) as TeamSection;

function show(members: number) {
  const onDelete = vi.fn();
  render(
    <NextIntlClientProvider locale="en" messages={{ adminTeam: messages.adminTeam, adminForm: messages.adminForm }}>
      <DeleteSectionDialog section={section("a", "Reader Services")} members={members} others={[section("b", "Cataloguing")]} busy={false} onClose={() => {}} onDelete={onDelete} />
    </NextIntlClientProvider>,
  );
  return { onDelete, button: screen.getByRole("button", { name: "Delete section" }) as HTMLButtonElement };
}

afterEach(cleanup);

it("asks what happens to the people before it can be confirmed", () => {
  const { onDelete, button } = show(3);
  expect(button.disabled).toBe(true);
  fireEvent.click(screen.getByLabelText(/Move them to another section/));
  expect(button.disabled).toBe(true);
  fireEvent.click(screen.getByLabelText(/Leave them without a section/));
  fireEvent.click(button);
  expect(onDelete).toHaveBeenCalledWith({ moveMembersTo: null, confirmUnlink: true });
});

it("deletes an empty section without options", () => {
  const { onDelete, button } = show(0);
  fireEvent.click(button);
  expect(onDelete).toHaveBeenCalledWith();
});
