// SPDX-License-Identifier: AGPL-3.0-or-later
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Frame } from "../../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import * as made from "../made-up/day.mjs";
import { Practice, patients, Stream, settle } from "../testing";

giveSizes();

let practice: Practice;
const all = [
  "AppointmentsModule",
  "AppointmentCreate",
  "AppointmentEdit",
  "AppointmentResize",
  "AppointmentMove",
  "ApptConfirmStatusEdit",
  "ProcDelete",
  "ChartModule",
  "FamilyModule",
];
beforeEach(() => {
  practice = new Practice(all);
  vi.stubGlobal("fetch", practice.fetch);
  vi.stubGlobal("EventSource", Stream);
  Element.prototype.scrollIntoView = () => {};
});
afterEach(() => {
  cleanup();
  practice.end();
});
/** The number of one of a day, so that each test has its own. */
const oneOf = async (day: string, at = 0) => {
  const answer = await practice.fetch(`/api/v1/appointments/Period?DateFrom=${day}&DateTo=${day}`, {
    headers: new Headers(),
  });
  const { Appointments } = (await answer.json()) as {
    Appointments: { AptNum: number; AptStatus: string; CodeNums: number[] }[];
  };
  return Appointments.filter((one) => one.AptStatus === "Scheduled" && one.CodeNums.length > 1)[at] as {
    AptNum: number;
  };
};
const openOne = async (day: string) => {
  const { AptNum } = await oneOf(day);
  history.replaceState(null, "", `/appointments/${AptNum}`);
  render(<Frame />);
  await screen.findByRole("heading", { name: "Procedures" });
  return AptNum;
};
const main = () => screen.getByRole("main");
const press = (name: string | RegExp, at: HTMLElement = main()) =>
  fireEvent.click(within(at).getByRole("button", { name }));
const boxes = () => within(screen.getByRole("table")).getAllByRole<HTMLInputElement>("checkbox");

test("everything waits for Save, and only what was changed goes out with the version that was read", async () => {
  const AptNum = await openOne("2027-07-01");
  await expectNoAxeFaults();
  const length = () => screen.getByText(/^Length \d+ minutes/).textContent;
  const before = length();
  fireEvent.click(boxes().find((one) => one.checked) as HTMLInputElement);
  await waitFor(() => expect(length()).not.toBe(before));
  fireEvent.change(screen.getByRole("textbox", { name: "Appointment note" }), { target: { value: "Shade A2" } });
  expect(screen.getByText("Not saved yet")).toBeTruthy();
  // What is done with the appointment is done with the stored one.
  expect(within(main()).getByRole("button", { name: "Break" }).getAttribute("aria-disabled")).toBe("true");
  expect(practice.saves("/SaveEdit")).toHaveLength(0);
  press("Save");
  await screen.findByText(/: saved$/);
  const [saved] = practice.saves("/SaveEdit");
  expect(Object.keys(saved?.body.Appointment).toSorted()).toEqual(["Note", "Pattern"]);
  expect(saved?.body).toMatchObject({ AptNum, IsNew: false, Appointment: { Note: "Shade A2" } });
  expect(saved?.body.ProcNums).toHaveLength(boxes().filter((one) => one.checked).length);
  expect(saved?.headers.get("If-Match")).toBeTruthy();
  await waitFor(() => expect(screen.queryByText("Not saved yet")).toBeNull());
  await settle();
});

test("a colleague's change meanwhile is taken over, and one's own stays and can be saved", async () => {
  const AptNum = await openOne("2027-07-02");
  fireEvent.change(screen.getByRole("textbox", { name: "Appointment note" }), { target: { value: "Mine" } });
  await practice.fetch(`/api/v1/appointments/${AptNum}/Confirm`, {
    method: "POST",
    headers: new Headers(),
    body: JSON.stringify({ Confirmed: 506 }),
  });
  press("Save");
  await screen.findByText(/^Someone else changed this just now/);
  expect((screen.getByRole("textbox", { name: "Appointment note" }) as HTMLTextAreaElement).value).toBe("Mine");
  press("Save");
  await screen.findByText(/: saved$/);
  await settle();
});

test("procedures that a colleague changes meanwhile: neither one's ticks are taken back", async () => {
  const AptNum = await openOne("2027-07-07");
  const numbers = (
    made.edit(AptNum, patients) as { Procedures: { ProcNum: number; AptNum: number | null }[] }
  ).Procedures.flatMap((one) => (one.AptNum === AptNum ? one.ProcNum : []));
  const [, second] = numbers;
  fireEvent.click(boxes().find((one) => one.checked) as HTMLInputElement);
  const ProcNums = numbers.filter((one) => one !== second);
  made.saveWhole({ AptNum, Appointment: {}, ProcNums }, patients, String(made.appointment(AptNum)?.one.ETag));
  press("Save");
  await screen.findByText(/^Someone else changed the procedures of this appointment just now/);
  press("Save");
  await screen.findByText(/: saved$/);
  const sent = practice.saves("/SaveEdit").at(-1)?.body.ProcNums as number[];
  expect(sent.filter((one) => numbers.includes(one))).toHaveLength(numbers.length - 2);
  expect(sent).not.toContain(second);
  await settle();
});

test("one that is added is planned at once and attached with the save", async () => {
  await openOne("2027-07-06");
  const count = boxes().length;
  fireEvent.click(within(main()).getByRole("combobox", { name: "Add a procedure" }));
  const typing = await waitFor(() => {
    const field = document.querySelector<HTMLInputElement>("main [popover] input, [popover] input");
    expect(field).not.toBeNull();
    return field as HTMLInputElement;
  });
  fireEvent.change(typing, { target: { value: "crown" } });
  fireEvent.click((await screen.findAllByRole("option"))[0] as HTMLElement);
  await waitFor(() => expect(boxes()).toHaveLength(count + 1));
  expect(practice.saves("/procedurelogs/Batch")[0]?.body).toMatchObject({
    Source: "Appointment",
    AptDate: "2027-07-06",
    Entries: [{ ProcStatus: "TP" }],
  });
  press("Save");
  await screen.findByText(/: saved$/);
  const before = practice.saves("/SaveEdit")[0]?.body.ProcNums;
  expect(before.some((number: number) => number > 7_000_000_000)).toBe(true);
  await settle();
});

test("one of the past keeps the plans that it had then, and another one can be chosen", async () => {
  const { AptNum } = await oneOf("2027-07-09");
  made.saveEdit(AptNum, { AptStatus: "Complete", InsPlan1: 77 });
  practice.has = [...practice.has, "AppointmentCompleteEdit"];
  practice.instead.set("/InsPlansToChoose", () => ({
    status: 200,
    body: { InsSubs: [{ PlanNum: 78, CarrierName: "Example Dental", IsOfPatient: true }] },
  }));
  history.replaceState(null, "", `/appointments/${AptNum}`);
  render(<Frame />);
  const field = await screen.findByLabelText<HTMLSelectElement>("Ins Plan 1");
  await within(field).findByText("Example Dental");
  expect([...field.options].map((one) => one.text)).toEqual(["None", "Plan of then", "Example Dental"]);
  fireEvent.change(field, { target: { value: field.options[2]?.value } });
  press("Save");
  await waitFor(() => expect(practice.saves("/SaveEdit")).toHaveLength(1));
  expect(practice.saves("/SaveEdit")[0]?.body).toMatchObject({ Appointment: {}, InsPlan1: 78 });
  expect(practice.saves("/SaveEdit")[0]?.body).not.toHaveProperty("InsPlan2");
  await settle();
});

test("several codes with commas between them are planned in one save", async () => {
  await openOne("2027-07-08");
  const [one, other] =
    (made.referenceData(["ProcedureCodes"]) as { Rows: { ProcCode: string; CodeNum: number }[] }[])[0]?.Rows ?? [];
  const count = boxes().length;
  fireEvent.click(within(main()).getByRole("combobox", { name: "Add a procedure" }));
  const typing = await waitFor(() => {
    const field = document.querySelector<HTMLInputElement>("main [popover] input, [popover] input");
    expect(field).not.toBeNull();
    return field as HTMLInputElement;
  });
  fireEvent.change(typing, { target: { value: `${one?.ProcCode}, ${other?.ProcCode}` } });
  fireEvent.click(await screen.findByRole("option", { name: /^All 2/ }));
  await waitFor(() => expect(boxes()).toHaveLength(count + 2));
  const all = practice
    .saves("/procedurelogs/Batch")
    .map(({ body }) => body.Entries.map((each: { CodeNum: number }) => each.CodeNum));
  expect(all).toEqual([[one?.CodeNum, other?.CodeNum]]);
  await settle();
});

test("without the right everything can be read and nothing changed", async () => {
  practice.has = ["AppointmentsModule", "FamilyModule"];
  await openOne("2027-07-07");
  expect(screen.getAllByText(/You need the permission "Appointment Edit"/).length).toBeGreaterThan(0);
  expect(boxes().every((one) => one.disabled)).toBe(true);
  expect(within(main()).getByRole("button", { name: "Save" }).getAttribute("aria-disabled")).toBe("true");
});

test("a new one at a time of the book: nothing is stored before Save, and giving up is noted", async () => {
  history.replaceState(null, "", "/appointments/book?date=2027-07-08&patient=912");
  render(<Frame />);
  await screen.findByRole("region", { name: /^Appointments on / });
  const column = document.querySelector('[data-operatory="5"]') as HTMLElement;
  column.getBoundingClientRect = () => ({ top: 0, height: 1440, left: 0, width: 100 }) as DOMRect;
  const begin = async (part: string) => {
    fireEvent.contextMenu(column, { clientX: 20, clientY: 18 * 60 + 7 });
    fireEvent.click(await screen.findByRole("menuitem", { name: /^New Appointment/ }));
    return (await screen.findByRole("heading", { name: part })).closest("[data-panel]") as HTMLElement;
  };
  // Nobody is selected yet: that comes first.
  await begin("Select Patient");
  const visit = document.querySelector("[data-appointment]") as HTMLElement;
  fireEvent.click(visit);
  await screen.findByRole("button", { name: "Open" });
  const panel = await begin("Procedures");
  await expectNoAxeFaults();
  expect(panel.textContent).toContain("07/08/2027 6:00 PM, Hygiene 2");
  press("Cancel", panel);
  await waitFor(() => expect(practice.saves("/CancelUnsaved")).toHaveLength(1));
  expect(practice.saves("/SaveEdit")).toHaveLength(0);

  const again = await begin("Procedures");
  fireEvent.click(within(again).getAllByRole("checkbox", { name: /Filling/ })[0] as HTMLElement);
  press(/^Book for /, again);
  await screen.findByText(/: the appointment is made$/);
  const [saved] = practice.saves("/SaveEdit");
  expect(saved?.body).toMatchObject({
    IsNew: true,
    FitPlace: true,
    Appointment: { AptStatus: "Scheduled", Op: 5, AptDateTime: "2027-07-08T18:00:00-07:00" },
  });
  expect(saved?.body).not.toHaveProperty("AptNum");
  expect(saved?.body.ProcNums).toHaveLength(1);
  // Nothing was given up this time.
  expect(practice.saves("/CancelUnsaved")).toHaveLength(1);
  await settle();
});

test("a new one without a time is made and waits on the pinboard of the book", async () => {
  history.replaceState(null, "", "/patients/912/appointments");
  render(<Frame />);
  fireEvent.click(await screen.findByRole("button", { name: "Make Appt" }));
  // One waits already.
  fireEvent.click(await screen.findByRole("button", { name: "Make a new one" }));
  const panel = (await screen.findByRole("heading", { name: "Procedures" })).closest("[data-panel]") as HTMLElement;
  fireEvent.click(within(panel).getAllByRole("checkbox", { name: /Filling/ })[0] as HTMLElement);
  press("Save", panel);
  await waitFor(() => expect(location.pathname).toBe("/appointments/book"));
  expect(screen.queryByText("Leave without saving?")).toBeNull();
  expect(practice.saves("/SaveEdit")[0]?.body.Appointment.AptStatus).toBe("UnschedList");
  expect(practice.saves("/CancelUnsaved")).toHaveLength(0);
  await settle();
});

test("Save and Find a Time makes it and looks for a time at once", async () => {
  history.replaceState(null, "", "/patients/912/appointments");
  render(<Frame />);
  fireEvent.click(await screen.findByRole("button", { name: "Make Appt" }));
  fireEvent.click(await screen.findByRole("button", { name: "Make a new one" }));
  const panel = (await screen.findByRole("heading", { name: "Procedures" })).closest("[data-panel]") as HTMLElement;
  fireEvent.click(within(panel).getAllByRole("checkbox", { name: /Filling/ })[0] as HTMLElement);
  press("Save and Find a Time", panel);
  await waitFor(() => expect(location.pathname).toBe("/appointments/book"));
  expect(await screen.findByRole("complementary", { name: "Find a time" })).toBeTruthy();
  expect(practice.saves("/SaveEdit")).toHaveLength(1);
  await settle();
});

test("a field of the practice that a colleague changes meanwhile isn't written over unseen", async () => {
  const AptNum = await openOne("2027-07-13");
  fireEvent.click(screen.getByRole("button", { name: /^Change Interpreter/ }));
  const field = () => screen.getByRole("textbox", { name: "Interpreter" }) as HTMLInputElement;
  fireEvent.change(field(), { target: { value: "Mine" } });
  await practice.fetch(`/api/v1/appointments/${AptNum}/SetField`, {
    method: "POST",
    headers: new Headers(),
    body: JSON.stringify({ FieldName: "Interpreter", FieldValue: "Theirs" }),
  });
  Stream.last?.say("position", { Series: "a", EventNum: 1 });
  Stream.last?.say("change", { EventNum: 2, Type: "appointment.updated", Key: AptNum, Days: ["2027-07-13"] });
  await screen.findByText("Stored now: Theirs");
  const sent = () => practice.saves("/SetField").map(({ body }) => body.FieldValue);
  fireEvent.keyDown(field(), { key: "Enter" });
  await settle();
  expect(sent()).toEqual(["Theirs"]);
  expect(field().value).toBe("Mine");
  fireEvent.keyDown(field(), { key: "Enter" });
  await waitFor(() => expect(sent()).toEqual(["Theirs", "Mine"]));
  await settle();
});

test("somebody who is limited to some clinics is offered these, and the appointment's own", async () => {
  practice.set({ EasyNoClinics: "0" });
  const { AptNum } = await oneOf("2027-07-01");
  const clinics = ["North", "South", "East"].map((Description, at) => ({
    ClinicNum: at + 1,
    Description,
    Abbr: Description,
    ItemOrder: at,
    IsHidden: false,
  }));
  const [mine, own] = clinics;
  practice.instead.set("/referencedata", ({ query }) => ({
    status: 200,
    body: {
      Items: (made.referenceData((query.get("Lists") ?? "").split(",")) as { Name: string }[]).map((one) =>
        one.Name === "Clinics" ? { ...one, Rows: clinics } : one,
      ),
      ServerDateTime: new Date().toISOString(),
    },
  }));
  practice.instead.set("/auth/me", () => ({
    status: 200,
    body: {
      User: { UserNum: 1, UserName: "Fran Dummy" },
      Permissions: all.map((PermType) => ({ PermType })),
      Clinics: { Enabled: true, IsRestricted: true, ClinicNums: [mine?.ClinicNum] },
    },
  }));
  // The appointment stands in the second one.
  const stored = await practice.fetch(`/api/v1/appointments/${AptNum}/Edit`, { headers: new Headers() });
  const window = (await stored.json()) as { Appointment: object };
  practice.instead.set(`/appointments/${AptNum}/Edit`, () => ({
    status: 200,
    body: { ...window, Appointment: { ...window.Appointment, ClinicNum: 2 } },
  }));
  history.replaceState(null, "", `/appointments/${AptNum}`);
  render(<Frame />);
  await screen.findByRole("heading", { name: "Procedures" });
  press("More fields");
  const field = await within(main()).findByRole("combobox", { name: "Clinic" });
  expect(field.textContent).toContain("South");
  fireEvent.click(field);
  const offered = (await screen.findAllByRole("option")).map((one) => one.textContent ?? "");
  const named = clinics.filter(({ Description }) => offered.some((one) => one.includes(Description)));
  expect(named).toEqual([mine, own]);
  expect(offered).toHaveLength(2);
  await settle();
});
