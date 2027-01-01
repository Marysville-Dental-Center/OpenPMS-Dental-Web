// SPDX-License-Identifier: AGPL-3.0-or-later
// CareCredit in the menu of an appointment: what the patient's field says decides what is offered.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Frame } from "../../../app/Frame";
import { giveSizes } from "../../../ui/testing";
import type { Appointment } from "../book/answers";
import * as made from "../made-up/day.mjs";
import { Practice, patients, Stream, settle } from "../testing";

giveSizes();

const day = "2027-03-03";
let practice: Practice;
beforeEach(() => {
  practice = new Practice(["AppointmentsModule"]);
  vi.stubGlobal("fetch", practice.fetch);
  vi.stubGlobal("EventSource", Stream);
});
afterEach(() => {
  cleanup();
  practice.end();
});

/** The book of a day, all of whose patients have this in the field; the menu of its first real appointment is open. */
async function openMenu(FieldValue: string, { Enabled = true, PracticeST = "OR" } = {}) {
  practice.set({ PracticeST });
  practice.give("ProgramProperties", [{ ProgramNum: 1, PropertyDesc: "CareCreditPatField", PropertyValue: "5" }]);
  practice.give("Programs", [{ ProgramNum: 1, ProgName: "CareCredit", ProgDesc: "CareCredit", Enabled }]);
  practice.give("PatFieldDefs", [{ PatFieldDefNum: 5, FieldName: "Financing", FieldType: "CareCreditStatus" }]);
  const period = made.period({ DateFrom: day, DateTo: day }, patients) as unknown as {
    Appointments: Appointment[];
    Patients: object[];
  };
  const Patients = period.Patients.map((one) => ({
    ...one,
    PatFields: [{ FieldName: "Financing", FieldValue }],
  }));
  practice.instead.set("/appointments/Period", () => ({ status: 200, body: { ...period, Patients } }));
  const one = period.Appointments.find((each) => each.AptStatus === "Scheduled") as Appointment;
  history.replaceState(null, "", `/appointments/book?date=${day}`);
  render(<Frame />);
  await screen.findByRole("region", { name: /^Appointments on / });
  const box = await waitFor(() => {
    const found = document.querySelector<HTMLElement>(`[data-appointment="${one.AptNum}"]`);
    if (!found) throw new Error("It isn't drawn yet.");
    return found;
  });
  fireEvent.contextMenu(box);
  await screen.findByRole("menuitem", { name: /^Send Text/ });
  return one;
}

test("who is pre-approved gets the offer, with what the appointment costs them, in a tab of its own", async () => {
  practice.instead.set("/carecredit/pages", () => ({
    status: 200,
    body: { CareCreditWebResponseNum: 4, PageUrl: "https://carecredit.example.com/one" },
  }));
  const replace = vi.fn();
  const open = vi.spyOn(window, "open").mockReturnValue({ location: { replace }, close: () => {} } as never);
  const one = await openMenu("Pre-Approved");
  expect(screen.queryByRole("menuitem", { name: "CareCredit Application Needed" })).toBeNull();
  fireEvent.click(screen.getByRole("menuitem", { name: "CareCredit Accept/Decline Offer" }));
  await waitFor(() => expect(replace).toHaveBeenCalledWith("https://carecredit.example.com/one"));
  expect(practice.saves("/carecredit/pages")[0]?.body).toEqual({
    LandingPage: "QS",
    EstimatedFeeAmount: one.PatientPortion,
    PatNum: one.PatNum,
    ClinicNum: one.ClinicNum ?? 0,
    ProvNum: one.ProvNum,
  });
  open.mockRestore();
  await settle();
});

test("who wasn't approved gets the application; anybody else, and without the program link, nothing", async () => {
  await openMenu("Unable to pre-approve - refer patient to credit application");
  expect(screen.getByRole("menuitem", { name: "CareCredit Application Needed" })).toBeTruthy();
  cleanup();
  await openMenu("");
  expect(screen.queryByRole("menuitem", { name: /CareCredit/ })).toBeNull();
  cleanup();
  await openMenu("Pre-Approved", { Enabled: false });
  expect(screen.queryByRole("menuitem", { name: /CareCredit/ })).toBeNull();
  cleanup();
  // Where staff may not apply for a patient.
  await openMenu("Pre-Approved", { PracticeST: "CA" });
  expect(screen.queryByRole("menuitem", { name: /CareCredit/ })).toBeNull();
  await settle();
});
