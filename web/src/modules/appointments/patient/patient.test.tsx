// SPDX-License-Identifier: AGPL-3.0-or-later
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Frame } from "../../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { Practice, Stream, settle } from "../testing";

giveSizes();

let practice: Practice;
const all = ["AppointmentsModule", "AppointmentCreate", "AppointmentEdit", "AppointmentMove", "FamilyModule"];
/** What the server says otherwise than the made-up practice. */
let own: { hasNoRecall?: boolean; patient?: object; Undated?: object[]; Items?: object[] } = {};
const waiting = {
  AptNum: 7001,
  ETag: '"1"',
  AptStatus: "UnschedList",
  UnschedStatus: null,
  AptDateTime: "2026-12-03T09:00:00",
  Pattern: "//XX//",
  ProvNum: 1,
  ProvHyg: null,
  IsHygiene: false,
  ClinicNum: null,
  Op: null,
  NextAptNum: null,
  ItemOrderPlanned: 0,
  ProcDescript: "Night guard",
  Note: "Mornings only\nLives far away",
  Procedures: [],
};
beforeEach(() => {
  own = {};
  practice = new Practice(all);
  practice.instead.set("/AppointmentsShown", ({ name }) => {
    const PatNum = Number(name.split("/")[2]);
    const names = { LName: "Demo", FName: "Ines", MiddleI: "", Preferred: "" };
    const recall = own.hasNoRecall
      ? null
      : { RecallNum: 1, DateDue: "2026-12-01", DateScheduled: null, IsDisabled: false };
    return {
      status: 200,
      body: {
        Items: own.Items ?? [],
        Undated: own.Undated ?? [],
        Patient: {
          PatNum,
          ...names,
          PatStatus: "Patient",
          ApptModNote: "Mornings",
          IsScheduleRestricted: false,
          MergedInto: [],
          HasCompletedProcedures: true,
          ...own.patient,
        },
        Family: [
          { PatNum, ...names, AgeYears: 47, Gender: "Female", Recall: recall },
          { PatNum: 913, ...names, FName: "Leo", AgeYears: 12, Gender: "Unknown", Recall: recall },
        ],
        FamFinUrgNote: "",
        Covers: { PatNums: [PatNum, 913] },
      },
    };
  });
  vi.stubGlobal("fetch", practice.fetch);
  vi.stubGlobal("EventSource", Stream);
  Element.prototype.scrollIntoView = () => {};
});
afterEach(() => {
  cleanup();
  practice.end();
});
const open = async () => {
  history.replaceState(null, "", "/patients/912/appointments");
  render(<Frame />);
  await screen.findByRole("heading", { name: /^Appointments of/ });
  await settle();
};
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

test("one that waits is offered before another is made", async () => {
  own.Items = [waiting];
  await open();
  expect(screen.getByText("Waiting for a time · 1")).toBeTruthy();
  await expectNoAxeFaults();
  press("Make Appt");
  const asks = await screen.findByRole("dialog");
  expect(asks.textContent).toContain("This patient has an unscheduled appointment");
  fireEvent.click(
    within(asks).getByRole("button", { name: "Use: Night guard, was on 12/03/2026, Dr. Example, Mornings only" }),
  );
  await waitFor(() => expect(location.pathname).toBe("/appointments/book"));
});

test("a restricted patient gets none, and the button says why", async () => {
  own.patient = { IsScheduleRestricted: true };
  await open();
  const make = screen.getByRole("button", { name: "Make Appt" });
  expect(make.getAttribute("aria-disabled")).toBe("true");
  fireEvent.click(make);
  await settle();
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("Make Recall goes to the book with the appointment on the pinboard", async () => {
  await open();
  press("Make Recall");
  fireEvent.click(await screen.findByRole("menuitem", { name: /^Make Recall/ }));
  await waitFor(() => expect(practice.saves("/appointments/Recall")).toHaveLength(1));
  expect(practice.saves("/appointments/Recall")[0]?.body).toEqual({ PatNum: 912 });
  await waitFor(() => expect(location.pathname).toBe("/appointments/book"));
});

test("without a recall the menu says so, and nothing is sent", async () => {
  own.hasNoRecall = true;
  await open();
  press("Make Recall");
  const entry = await screen.findByRole("menuitem", { name: /^Make Recall/ });
  expect(entry.textContent).toContain("There is no Prophy or Perio recall.");
  fireEvent.click(entry);
  expect(practice.saves("/appointments/Recall")).toHaveLength(0);
});

test("the note isn't written over what a colleague wrote meanwhile", async () => {
  let note = "Mornings";
  practice.instead.set("/patients/912", ({ name }) =>
    name.startsWith("GET") ? { status: 200, body: { PatNum: 912, ApptModNote: note } } : { status: 200, body: {} },
  );
  await open();
  const box = screen.getByRole("textbox", { name: "Appointment note" });
  fireEvent.change(box, { target: { value: "Afternoons" } });
  note = "Needs a ride home";
  press("Save");
  expect(await screen.findByText(/Somebody has changed this note meanwhile: "Needs a ride home"/)).toBeTruthy();
  expect(practice.asked.some(({ name }) => name === "PUT /patients/912")).toBe(false);
  note = "Mornings";
  press("Save");
  await waitFor(() =>
    expect(practice.asked.find(({ name }) => name === "PUT /patients/912")?.body).toEqual({
      ApptModNote: "Afternoons",
    }),
  );
});

test("at a free time of the book the one that waits is placed there", async () => {
  // The made-up patient's own, with one that waits.
  practice.instead.delete("/AppointmentsShown");
  await open();
  history.pushState(null, "", "/appointments/book?date=2027-07-08");
  await act(async () => void window.dispatchEvent(new PopStateEvent("popstate")));
  await screen.findByRole("region", { name: /^Appointments on / });
  await waitFor(() => expect(document.querySelector('[data-operatory="5"]')).toBeTruthy());
  const column = document.querySelector('[data-operatory="5"]') as HTMLElement;
  column.getBoundingClientRect = () => ({ top: 0, height: 1440, left: 0, width: 100 }) as DOMRect;
  fireEvent.contextMenu(column, { clientX: 20, clientY: 18 * 60 + 7 });
  fireEvent.click(await screen.findByRole("menuitem", { name: /^New Appointment/ }));
  const asks = await screen.findByRole("dialog");
  fireEvent.click(within(asks).getByRole("button", { name: /^Use: / }));
  // As with each one that is dropped there.
  fireEvent.click(await screen.findByRole("button", { name: "Put it there" }));
  await waitFor(() => expect(practice.saves("/Move")).toHaveLength(1));
  expect(practice.saves("/Move")[0]?.body).toMatchObject({ Op: 5, AptDateTime: "2027-07-08T18:00:00-07:00" });
  expect(practice.saves("/SaveEdit")).toHaveLength(0);
});

test("Make Recall in the book is for the selected patient, and for nobody without one", async () => {
  const menu = async () => {
    await screen.findByRole("region", { name: /^Appointments on / });
    fireEvent.click(screen.getByRole("button", { name: "More for the appointment book" }));
    return screen.findByRole("menuitem", { name: /^Make Recall/ });
  };
  await open();
  history.pushState(null, "", "/appointments/book?date=2027-07-08");
  await act(async () => void window.dispatchEvent(new PopStateEvent("popstate")));
  fireEvent.click(await menu());
  await waitFor(() => expect(practice.saves("/appointments/Recall")).toHaveLength(1));
  expect(practice.saves("/appointments/Recall")[0]?.body).toEqual({ PatNum: 912 });
  cleanup();

  history.replaceState(null, "", "/appointments/book?date=2027-07-08");
  render(<Frame />);
  expect((await menu()).textContent).toContain("Please select a patient first.");
});

test("Make Recall for a patient who was merged into another one offers the other one", async () => {
  const other = { PatNum: 914, LName: "Demo", FName: "Inez", MiddleI: "", Preferred: "", PatStatus: "Patient" };
  practice.instead.set("/appointments/Recall", ({ body }) =>
    body.PatNum === 912
      ? {
          status: 409,
          body: { type: "about:blank", title: "No", status: 409, code: "patient_status", detail: "Archived." },
        }
      : {
          status: 409,
          body: { type: "about:blank", title: "No", status: 409, code: "recall_scheduled", detail: "Has a date." },
        },
  );
  own.patient = { MergedInto: [other] };
  await open();
  fireEvent.click(screen.getByRole("button", { name: "Make Recall" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: /^Make Recall/ }));
  const question = await screen.findByRole("dialog", { name: "Switch to the other patient?" });
  expect(question.textContent).toContain("Demo, Inez #914");
  own.patient = {};
  fireEvent.click(within(question).getByRole("button", { name: "Switch" }));
  await screen.findByText(/Has a date\./);
  expect(practice.saves("/appointments/Recall").map(({ body }) => body.PatNum)).toEqual([912, 914]);
  await settle();
});

test("the family with age and gender, the recalls of this patient, and that somebody isn't a patient yet", async () => {
  own.patient = { PatStatus: "Prospective" };
  await open();
  await screen.findByText("The status of this patient is Prospective.");
  const family = within(screen.getByRole("region", { name: "Family recall" }));
  family.getByRole("button", { name: "Demo, Ines, 47, Female" });
  family.getByRole("button", { name: "Demo, Leo, 12" });
  await expectNoAxeFaults();
  fireEvent.click(family.getByRole("button", { name: "Recalls of this patient" }));
  await screen.findByRole("complementary", { name: "Recall" });
  await settle();
});
