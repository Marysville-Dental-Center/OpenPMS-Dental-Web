// SPDX-License-Identifier: AGPL-3.0-or-later
// The panel as an appointment opens it.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { useEffect, useRef } from "react";
import { expect, test, vi } from "vitest";
import { useOpenPanel } from "../../../app/panels";
import { expectNoAxeFaults } from "../../../ui/testing";
import { open } from "../testing";

vi.mock("../../../app/NotBuilt", async (original) => ({
  ...(await original<object>()),
  Where: function Other() {
    const openPanel = useOpenPanel();
    const isOpened = useRef(false);
    useEffect(() => {
      if (!isOpened.current) void openPanel("appointment-requirements", { AptNum: 71, PatNum: 912 });
      isOpened.current = true;
    });
    return <h1>An appointment</h1>;
  },
}));
const title = "Student Requirements for Appointment";
const ready = async () => {
  await screen.findByRole("combobox", { name: /^Student/ });
  return within(screen.getByRole("complementary", { name: title }));
};
const press = (name: string, at: Pick<typeof screen, "getByRole">) => fireEvent.click(at.getByRole("button", { name }));
const pick = (field: RegExp, option: string, at: Pick<typeof screen, "getByRole">) => {
  fireEvent.click(at.getByRole("combobox", { name: field }));
  fireEvent.click(screen.getByRole("option", { name: option }));
};
const attach = (colleague: (name: string, body: object) => unknown) => {
  colleague("PUT /reqstudents/51", { AptNum: 71 });
  colleague("PUT /reqstudents/52", { AptNum: 71 });
};

test("one is added for a student, and only what is new goes", async () => {
  const { of } = open("/where/appointment-requirements");
  const panel = await ready();
  await expectNoAxeFaults();
  pick(/^Student/, "Example, Eli", panel);
  pick(/^Requirements/, "Two crowns", panel);
  fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
  press("Add", panel);
  panel.getByText("Example, Eli: Two crowns");
  pick(/^Instructor/, "Teacher, Tess", panel);
  press("Save", panel);
  await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
  expect(of("POST /reqstudents/SaveForAppointment").map(({ body }) => body)).toEqual([
    { AptNum: 71, Items: [{ ReqNeededNum: 11, ProvNum: 9012, InstructorNum: 9001 }], Removed: [] },
  ]);
});

test("another instructor gets those that aren't completed; one is taken off", async () => {
  const { of, colleague } = open("/where/appointment-requirements");
  attach(colleague);
  const panel = await ready();
  await panel.findByText("Sample, Stu: Two crowns");
  pick(/^Instructor/, "Teacher, Tess", panel);
  press("Remove Five fillings", panel);
  press("Save", panel);
  await waitFor(() => expect(of("POST /reqstudents/SaveForAppointment")).toHaveLength(1));
  expect(of("POST /reqstudents/SaveForAppointment")[0]?.body).toEqual({
    AptNum: 71,
    Items: [{ ReqStudentNum: 51, InstructorNum: 9001 }],
    Removed: [52],
  });
});
