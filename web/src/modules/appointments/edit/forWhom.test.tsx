// SPDX-License-Identifier: AGPL-3.0-or-later
// A free time in the book takes the patient who was selected last: nobody makes an appointment without having read for whom.
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Frame } from "../../../app/Frame";
import { nameOf } from "../../../app/patient";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { Practice, patients, Stream, settle } from "../testing";
import { bornOf } from "./forWhom";

giveSizes();
let practice: Practice;
beforeEach(() => {
  practice = new Practice([
    ...["AppointmentsModule", "AppointmentCreate", "AppointmentEdit", "AppointmentMove", "FamilyModule"],
  ]);
  vi.stubGlobal("fetch", practice.fetch);
  vi.stubGlobal("EventSource", Stream);
  Element.prototype.scrollIntoView = () => {};
});
afterEach(() => {
  cleanup();
  practice.end();
});

test("the year of birth stands beside the name, or the age where the date may not be seen", () => {
  expect(bornOf({ Birthdate: "1990-05-05", AgeYears: 36 })).toBe("born 1990");
  expect(bornOf({ AgeYears: 36 })).toBe("36 years");
  expect(bornOf({ Birthdate: null, AgeYears: null })).toBe("");
  expect(bornOf({ Birthdate: "0001-01-01", AgeYears: null })).toBe("");
});

const begin = async () => {
  const column = document.querySelector('[data-operatory="5"]') as HTMLElement;
  column.getBoundingClientRect = () => ({ top: 0, height: 1440, left: 0, width: 100 }) as DOMRect;
  fireEvent.contextMenu(column, { clientX: 20, clientY: 18 * 60 + 7 });
  fireEvent.click(await screen.findByRole("menuitem", { name: /^New Appointment/ }));
};
const panelOf = async (name: string) =>
  (
    await screen.findByRole("heading", { name: new RegExp(`^${name.replace(/[.*+?^$()]/g, "\\$&")}`), level: 2 })
  ).closest("[data-panel]") as HTMLElement;

test("the name is the title and stands in the button; another patient is one press away, and nothing typed is lost unasked", async () => {
  history.replaceState(null, "", "/appointments/book?date=2027-07-08");
  render(<Frame />);
  await screen.findByRole("region", { name: /^Appointments on / });
  const visit = document.querySelector("[data-appointment]") as HTMLElement;
  fireEvent.click(visit);
  await screen.findByRole("button", { name: "Open" });
  await begin();
  const save = await screen.findByRole("button", { name: /^Book for / });
  const panel = save.closest("[data-panel]") as HTMLElement;
  const first = patients.find((one) => save.textContent === `Book for ${one.FName} ${one.LName}`);
  expect(first).toBeTruthy();
  expect(await panelOf(nameOf(first as never))).toBe(panel);
  expect(within(panel).queryByRole("button", { name: "Save" })).toBeNull();
  await expectNoAxeFaults();

  // Who changes their mind is back at the same one.
  fireEvent.click(within(panel).getByRole("button", { name: "Another patient" }));
  const asked = await panelOf("Select Patient");
  fireEvent.click(within(asked).getAllByRole("button", { name: "Close" })[0] as HTMLElement);
  await screen.findByRole("button", { name: save.textContent ?? "" });
  expect(practice.saves("/CancelUnsaved")).toHaveLength(0);

  // Something typed is asked about before.
  fireEvent.change(within(panel).getByRole("textbox", { name: "Appointment note" }), { target: { value: "Typed" } });
  fireEvent.click(within(panel).getByRole("button", { name: "Another patient" }));
  const dialog = await screen.findByRole("dialog");
  expect(dialog.textContent).toContain("Leave without saving?");
  fireEvent.click(within(dialog).getByRole("button", { name: "Leave without saving" }));
  await panelOf("Select Patient");
  await waitFor(() => expect(practice.saves("/CancelUnsaved")).toHaveLength(1));
  expect(practice.saves("/SaveEdit")).toHaveLength(0);
  await settle();
});

test("who is chosen instead has the same time, and is the selected one from then on", async () => {
  const other = patients.find((one) => one.PatNum === 912);
  practice.instead.set("/patients/Search", ({ body }) => ({
    status: 200,
    body: {
      Items: body.PatNums ? patients.filter((one) => body.PatNums.includes(one.PatNum)) : [other],
      HasMore: false,
      ServerDateTime: "2027-07-08T09:00:00-07:00",
    },
  }));
  history.replaceState(null, "", "/appointments/book?date=2027-07-08");
  render(<Frame />);
  await screen.findByRole("region", { name: /^Appointments on / });
  fireEvent.click(document.querySelector("[data-appointment]") as HTMLElement);
  await screen.findByRole("button", { name: "Open" });
  await begin();
  fireEvent.click(await screen.findByRole("button", { name: "Another patient" }));
  const asked = await panelOf("Select Patient");
  const field = await waitFor(() => {
    const first = asked.querySelector("input");
    if (!first) throw new Error("The panel isn't here yet");
    return first;
  });
  fireEvent.change(field, { target: { value: "sample" } });
  const list = await within(asked).findByRole("grid");
  const row = await waitFor(() => {
    const found = within(list)
      .getAllByRole("row")
      .find((one) => one.textContent?.includes(other?.LName ?? "nobody"));
    if (!found) throw new Error(`Only ${list.textContent}`);
    return found;
  });
  fireEvent.doubleClick(row);
  const waits = await screen.findByRole("button", { name: "Make a new one" }).catch(() => null);
  if (waits) fireEvent.click(waits);
  const save = await screen.findByRole("button", { name: `Book for ${other?.FName} ${other?.LName}` });
  expect(save.closest("[data-panel]")?.textContent).toContain("07/08/2027 6:00 PM, Hygiene 2");
  expect(practice.saves("/CancelUnsaved")).toHaveLength(1);
  await settle();
});
