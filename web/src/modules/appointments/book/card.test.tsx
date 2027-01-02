// SPDX-License-Identifier: AGPL-3.0-or-later
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Frame } from "../../../app/Frame";
import { giveSizes } from "../../../ui/testing";
import * as made from "../made-up/day.mjs";
import { Practice, patients, Stream } from "../testing";
import type { Appointment, BookLists, Patient } from "./answers";
import { type CardAbout, cardFields, cardOf, hasCards, lengthText } from "./card";
import { alertOf } from "./facts";

giveSizes();

const day = "2027-03-01";
const period = made.period({ DateFrom: day, DateTo: day }, patients) as unknown as {
  Appointments: Appointment[];
  Patients: Patient[];
};
const [appointment] = period.Appointments;
const patient = period.Patients.find((one) => one.PatNum === appointment?.PatNum);
if (!appointment || !patient) throw new Error("nobody comes");
const Defs = [
  { DefNum: 1, ItemName: "Unconfirmed" },
  { DefNum: 2, ItemName: "Standard" },
];
const lists = {
  Defs,
  Prefs: [{ PrefName: "AppointmentBubblesNoteLength", ValueString: "8" }],
  Providers: [{ ProvNum: 1, Abbr: "Dr. Example" }],
  Carriers: [{ CarrierNum: 3, CarrierName: "Example Dental", ApptTextBackColor: -256 }],
  ApptViews: [{ ApptViewNum: 1, IsApptBubblesDisabled: true }],
} as unknown as BookLists;
const about = (own: Partial<Appointment> = {}, their: Partial<Patient> = {}): CardAbout => ({
  appointment: {
    ...appointment,
    AptDateTime: `${day}T09:00:00-08:00`,
    Pattern: "X".repeat(16),
    IsHygiene: false,
    ProvNum: 1,
    ProvHyg: null,
    Confirmed: 1,
    Note: "Mornings are best",
    CarrierNum1: 3,
    CarrierNum2: null,
    ...own,
  },
  patient: { ...patient, BillingType: 2, ...their },
  lists,
  isLate: false,
  maySeeAlerts: true,
  referrals: [{ ReferralNum: 5, LName: "Muster", FName: "Kim", Telephone: "" }] as unknown as CardAbout["referrals"],
});
const texts = (fields: readonly string[], ...rest: Parameters<typeof about>) =>
  cardOf(fields, about(...rest)).lines.map((line) => (line.kind === "line" ? "----" : line.text));

test("alerts stand first whatever the practice has chosen, by name only for who may see them", () => {
  const their = { Premed: true, MedUrgNote: "Made-up note", HasMedicalAlert: true };
  expect(texts(["Note"], {}, their).slice(0, 2)).toEqual(["Premedicate", "Made-up note"]);
  // Not twice, where the practice has the field.
  expect(texts(["Med Note"], {}, their)).toEqual(["Premedicate", "Made-up note"]);
  const others = cardOf([], { ...about({}, their), maySeeAlerts: false }).lines;
  const danger = (text: string) => expect.objectContaining({ text, tone: "danger" });
  expect(others).toEqual([danger("Medical alert"), danger("Alerts aren't shown to you")]);
  // Where the practice's own fields say them to everybody, it isn't said that they aren't shown; but an allergy may be there beside them.
  const said = cardOf(["Med Note"], { ...about({}, their), maySeeAlerts: false }).lines;
  expect(said.map((line) => line.kind === "text" && line.text)).toEqual([
    "Other alerts aren't shown to you",
    "Made-up note",
  ]);
  // Before the rights are known nobody is told that they lack one.
  expect(cardOf([], { ...about({}, their), maySeeAlerts: null }).lines).toEqual([danger("Medical alert")]);
  const onFile = { Premed: false, MedUrgNote: " ", HasMedicalAlert: true };
  expect(alertOf({ ...about({}, onFile).patient }, true)).toEqual({ mark: "+", words: ["Allergy or problem on file"] });
  expect(alertOf({ ...about({}, onFile).patient, HasMedicalAlert: false }, true)).toBeNull();
});

test("the card has the practice's fields in their order, or the usual ones", () => {
  const row = (InternalName: string, ItemOrder: number, Category = "AppointmentBubble") =>
    ({ InternalName, ItemOrder, Category }) as Parameters<typeof cardFields>[0][number];
  expect(cardFields([row("Age", 2), row("Note", 1), row("Fee", 0, "ProcedureGroupNote")])).toEqual(["Note", "Age"]);
  expect(cardFields([]).slice(0, 3)).toEqual(["Patient Name", "Patient Picture", "Appt Day"]);
});

test("what each field says, in the words of the Windows app, and nothing for what is empty", () => {
  expect(texts(["Appt Day", "Appt Date", "Appt Time", "Appt Length", "Provider", "Confirmed", "Billing Type"])).toEqual(
    ["Monday", "03/01/2027", "9:00 AM - 10:20 AM", "1 Hr, 20 Min", "Dr. Example", "Unconfirmed", "Standard"],
  );
  expect(texts(["ASAP", "Med Note", "Horizontal Line", "Note", "Email"], {}, { MedUrgNote: "", Email: "" })).toEqual([
    "----",
    "Mornings...",
  ]);
  expect(texts(["Contact Methods", "Language"], {}, { PreferRecallMethod: "Email", Language: "spa" })).toEqual([
    "Recall Method: Email",
    "Spanish",
  ]);
  const Referrals = [{ ReferralNum: 5, RefType: "RefFrom" as const }];
  expect(texts(["Referral From With Phone", "ReferralTo"], {}, { Referrals })).toEqual([
    "Referred From With Phone:\nMuster, Kim (No Phone Number)",
  ]);
  const [insurance] = cardOf(["Insurance Color"], about()).lines;
  expect(insurance).toMatchObject({ text: "Ins1: Example Dental", color: -256 });
  expect([30, 60, 125].map(lengthText)).toEqual(["30 Min", "1 Hr, 0 Min", "2 Hrs, 5 Min"]);
});

test("a view can switch it off, and without a view the practice", () => {
  expect([hasCards(1, lists), hasCards(0, lists)]).toEqual([false, true]);
});

let practice: Practice;
beforeEach(() => {
  practice = new Practice(["AppointmentsModule", "AppointmentMove"]);
  vi.stubGlobal("fetch", practice.fetch);
  vi.stubGlobal("EventSource", Stream);
});
afterEach(() => {
  cleanup();
  practice.end();
});

test("the card comes when the mouse rests, and goes with the next click or key", async () => {
  history.replaceState(null, "", `/appointments/book?date=${day}`);
  render(<Frame />);
  const book = await screen.findByRole("region", { name: /^Appointments on / });
  const box = book.querySelector("[data-appointment]");
  if (!box) throw new Error("nobody comes");
  const over = () => act(async () => void fireEvent.pointerOver(box, { pointerType: "mouse", buttons: 0 }));
  await over();
  const line = await screen.findByText("03/01/2027");
  expect(line.closest("[aria-hidden]")).toBeTruthy();
  fireEvent.keyDown(document.body, { key: "Shift" });
  expect(screen.queryByText("03/01/2027")).toBeNull();
  // A finger has no place to rest.
  act(() => void fireEvent.pointerOver(box, { pointerType: "touch" }));
  await new Promise((done) => setTimeout(done, 20));
  expect(screen.queryByText("03/01/2027")).toBeNull();
});
