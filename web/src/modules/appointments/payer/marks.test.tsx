// SPDX-License-Identifier: AGPL-3.0-or-later
// The marks of the payers in the book, and what the panel and Edit Appointment say of them.
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Frame } from "../../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import * as made from "../made-up/day.mjs";
import { Practice, patients, Stream, settle } from "../testing";

giveSizes();

let practice: Practice;
beforeEach(() => {
  practice = new Practice(["AppointmentsModule", "TPModule", "InsuranceVerification"]);
  vi.stubGlobal("fetch", practice.fetch);
  vi.stubGlobal("EventSource", Stream);
});
afterEach(() => {
  cleanup();
  practice.end();
});

const day = "2027-03-02";
type One = { AptNum: number; PatNum: number; AptStatus: string };
/** The first two of the day: one that needs a preauthorization and owes for something, and one that was not read. */
function prepare() {
  const period = made.period({ DateFrom: day, DateTo: day }, patients) as unknown as { Appointments: One[] };
  const [first, second] = period.Appointments.filter((one) => one.AptStatus === "Scheduled") as [One, One];
  practice.instead.set("/capabilities", () => ({
    status: 200,
    body: {
      TimeZone: "America/Los_Angeles",
      Parts: [{ Resources: [{ Path: "/workflow/jobs", Features: ["PayerHistory"] }] }],
    },
  }));
  practice.instead.set("/appointments/Period", ({ query }) => {
    const body = made.period(
      Object.fromEntries(query) as { DateFrom: string; DateTo: string },
      patients,
    ) as unknown as { Appointments: One[] };
    const need = { ProcNum: 77, ProcCode: "EX077", PlanNum: 1, CarrierNum: 1, Ordinal: 1, IsPracticeListOnly: false };
    return {
      status: 200,
      body: {
        ...body,
        Appointments: body.Appointments.map((one) =>
          one.AptNum === first.AptNum ? { ...one, PreAuths: [need] } : one,
        ),
      },
    };
  });
  const check = { PatNum: 1, AptDateTime: `${day}T09:00:00-08:00`, Lines: [] };
  const checks = [
    { ...check, AptNum: first.AptNum, State: "Read", DateTimeRead: "2027-02-20T16:52:00Z", PatientOwes: 86 },
    { ...check, AptNum: second.AptNum, State: "Unread", PatientOwes: 0 },
  ];
  practice.instead.set("/workflow/frequencychecks", ({ query }) => ({
    status: 200,
    body: {
      Items: checks.filter((one) => !query.get("AptNum") || Number(query.get("AptNum")) === one.AptNum),
      Next: null,
    },
  }));
  return { first, second };
}
const decided = (State: string, more: object = {}) =>
  practice.instead.set("/workflow/predeterminations", () => ({
    status: 200,
    body: { Items: [{ ProcNum: 77, State, ...more }] },
  }));
/** The practice's view has the mark in its upper corner. */
const withFlag = () =>
  practice.give(
    "ApptViewItems",
    (made.referenceData(["ApptViewItems"]) as { Rows: object[] }[]).flatMap(({ Rows }) =>
      (Rows as { ApptViewNum: number; OpNum: number }[]).concat(
        [1, 2].map(
          (ApptViewNum) =>
            ({
              ApptViewItemNum: 9000 + ApptViewNum,
              ApptViewNum,
              OpNum: 0,
              ProvNum: 0,
              ElementDesc: "PreAuthFlag",
              ElementOrder: 90,
              ElementColor: -16777216,
              ElementAlignment: "Main",
              IsMobile: false,
            }) as never,
        ),
      ),
    ),
  );
const boxOf = ({ AptNum }: One) => document.querySelector<HTMLElement>(`[data-appointment="${AptNum}"]`) as HTMLElement;
const open = async (address: string) => {
  history.replaceState(null, "", address);
  render(<Frame />);
};

test("the book marks what needs a preauthorization, what the patient owes and what nobody could read", async () => {
  const { first, second } = prepare();
  withFlag();
  decided("Waiting");
  await open(`/appointments/book?date=${day}`);
  await waitFor(() => expect(boxOf(first).getAttribute("aria-label")).toContain("PreAuth on its way"));
  expect(boxOf(first).getAttribute("aria-label")).toContain("Payer history: patient owes $86.00");
  expect(boxOf(second).getAttribute("aria-label")).toContain("Payer history: not read, check the payer's site");
  // Only for who has something to decide, and once.
  expect(practice.asked.filter((one) => one.name === "GET /workflow/predeterminations")).toHaveLength(1);
  await expectNoAxeFaults();
  await settle();
});

test("a view without the mark asks for no decisions, and who may not see the plans sees no history", async () => {
  const { first } = prepare();
  practice.has = ["AppointmentsModule"];
  await open(`/appointments/book?date=${day}`);
  await waitFor(() => expect(boxOf(first)).not.toBeNull());
  await settle();
  expect(boxOf(first).getAttribute("aria-label")).not.toContain("Payer history");
  expect(practice.asked.some((one) => one.name.includes("/workflow/"))).toBe(false);
});

test("Edit Appointment says when it was read, and asks the payer again", async () => {
  const { first } = prepare();
  practice.instead.set("/Read", () => ({ status: 202, body: { AptNum: first.AptNum, State: "Waiting", Lines: [] } }));
  await open(`/appointments/${first.AptNum}`);
  await screen.findByText("Payer history: read 02/20/2027, 8:52 AM; patient owes $86.00");
  const card = screen.getByText("Payer history: patient owes $86.00", { exact: false, selector: "p:has(a)" });
  expect(within(card).getByRole("link", { name: "Treatment Plan" }).getAttribute("href")).toBe(
    `/patients/${first.PatNum}/treatment-plan`,
  );
  fireEvent.click(screen.getByRole("button", { name: "Read Payer History" }));
  await waitFor(() => expect(practice.saves(`/workflow/frequencychecks/${first.AptNum}/Read`)).toHaveLength(1));
  await settle();
});
