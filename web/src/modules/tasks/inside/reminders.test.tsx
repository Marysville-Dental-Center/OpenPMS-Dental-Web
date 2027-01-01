// SPDX-License-Identifier: AGPL-3.0-or-later
// One's reminders beside the appointment book.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { Inside } from "../../../app/Inside";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { openAt } from "../testing";

giveSizes();

// What stands over every page stands for the page of another module, which has the part within it.
vi.mock("../over/task-popups", () => ({
  default: () => (
    <section aria-label="Beside the book">
      <Inside id="reminders" />
    </section>
  ),
}));

const part = async () => within(await screen.findByRole("region", { name: "Beside the book" }));
/** One's own task, as a reminder that was due long ago. */
const withReminder = () => {
  const made = openAt("/tasks");
  made.routes["POST /api/v1/tasks"]?.(1, {
    Descript: "Ask whether the crown is there",
    TaskListNum: 101,
    ObjectType: "Patient",
    KeyNum: 912,
    DateTimeEntry: "2020-01-02T08:00:00-08:00",
    ReminderType: ["Once"],
    ReminderFrequency: 1,
  });
  return made;
};

test("what is due stands there, is done for all, and then it is gone", async () => {
  const { last } = withReminder();
  const here = await part();
  const row = await here.findByRole("button", { name: /^(New)?Ask whether the crown is there/ });
  expect(row.textContent).toContain("Demo, Ines");
  await expectNoAxeFaults();
  fireEvent.click(here.getByRole("button", { name: /^More for the reminder Ask whether/ }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Done (affects all users)" }));
  await waitFor(() => expect(last("PUT /api/v1/tasks/{}")?.body).toEqual({ TaskStatus: "Done" }));
  await here.findByText("None up to today.");
});

test("a click opens it, and Go To leads to the patient", async () => {
  withReminder();
  const here = await part();
  fireEvent.click(await here.findByRole("button", { name: /^(New)?Ask whether the crown is there/ }));
  expect(await screen.findByRole("complementary")).toBeTruthy();
  fireEvent.click(here.getByRole("button", { name: /^More for the reminder Ask whether/ }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Go To" }));
  await waitFor(() => expect(location.pathname).toMatch(/^\/patients\/912/));
});
