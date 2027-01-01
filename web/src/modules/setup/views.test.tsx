// SPDX-License-Identifier: AGPL-3.0-or-later
// Appointment views: what one shows, what can't be saved, what is sent, and the page against the made-up ones.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import type { ListRows } from "../../app/lists";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import {
  availableIn,
  draftOf,
  elements,
  faultOf,
  hasGround,
  movedView,
  type Names,
  operatoriesFor,
  requestOf,
  type Whole,
  withRow,
} from "./appointment-views/view";
import { openAt } from "./testing";

giveSizes();

const names = {
  appointment: [
    { ApptFieldDefNum: 61, FieldName: "Needs a ride" },
    { ApptFieldDefNum: 62, FieldName: "Interpreter" },
  ],
  patient: [
    { PatFieldDefNum: 65, FieldName: "School", IsHidden: false },
    { PatFieldDefNum: 66, FieldName: "Old one", IsHidden: true },
  ],
  links: [{ FieldDefLinkNum: 1, FieldDefNum: 62, FieldDefType: "Appointment", FieldLocation: "AppointmentEdit" }],
} as unknown as Names;
const whole: Whole = {
  ApptViewNum: 7,
  Description: "Front desk",
  RowsPerIncr: 0,
  ApptTimeScrollStart: "07:30:00",
  OnlySchedBeforeTime: "00:00:00",
  OnlySchedAfterTime: "16:00:00",
  OnlyScheduledProvs: true,
  Items: [
    { ApptViewItemNum: 1, OpNum: 11 },
    { ApptViewItemNum: 2, ProvNum: 3 },
    { ApptViewItemNum: 4, ElementDesc: "Procs", ElementOrder: 1, ElementColor: -5, ElementAlignment: "Main" },
    { ApptViewItemNum: 3, ElementDesc: "PatientName", ElementOrder: 0, ElementColor: -6, ElementAlignment: "Main" },
    { ApptViewItemNum: 5, ApptFieldDefNum: 62, ElementDesc: "", ElementOrder: 0, ElementAlignment: "UR" },
  ],
};
const how = { clinic: 0, names, hasNoBubbles: true };

test("a view as one edits it", () => {
  const draft = draftOf(whole, how);
  expect(draft).toMatchObject({ operatories: [11], providers: [3], rowsPerStep: "1", scroll: 450, before: null });
  expect(draft.after).toBe(960);
  expect(draft.rows.map(({ name, area }) => [name, area])).toEqual([
    ["PatientName", "Main"],
    ["Interpreter (Hidden)", "UR"],
    ["Procs", "Main"],
  ]);
  expect(draftOf(undefined, { ...how, clinic: 4 })).toMatchObject({
    ClinicNum: 4,
    scroll: 480,
    rows: [],
    IsApptBubblesDisabled: true,
  });
});

test("the rows one can add", () => {
  const draft = draftOf(whole, how);
  const free = availableIn(draft, names);
  expect(free).toHaveLength(elements.length - 2 + 1 + 1);
  expect(free.find(({ name }) => name === "HasIns[I]")?.color).toBe(-1);
  expect(free.find(({ name }) => name === "Age")?.color).toBe(-0x1000000);
  expect(hasGround({ kind: "patient", name: "LateColor" })).toBe(false);
  const [first] = free;
  const next = first ? withRow(draft, first) : draft;
  expect(next.rows.at(-1)).toMatchObject({ name: "Address", item: null, area: "Main", key: 4 });
});

test("what a view can't be saved with", () => {
  const draft = { ...draftOf(whole, how) };
  const fault = (more: object, operatories = [11]) => faultOf({ ...draft, ...more }, operatories);
  expect(fault({})).toBeNull();
  expect(fault({ rowsPerStep: "4" })).toMatch(/1 and 3/);
  expect(fault({ providers: [] })).toMatch(/provider/);
  expect(fault({}, [])).toMatch(/operatory/);
  expect(fault({ Description: "" })).toMatch(/description/);
  expect(fault({ width: "2001" })).toMatch(/width/);
  expect(fault({ rows: draft.rows.filter(({ area }) => area !== "Main") })).toMatch(/row type/);
});

test("the whole view is sent, and a copy without the numbers of the other", () => {
  const draft = draftOf(whole, how);
  const sent = requestOf({ ...draft, operatories: [11, 12] }, [11, 12], whole, false);
  expect(sent).toMatchObject({ ApptViewNum: 7, ClinicNum: null, RowsPerIncr: 1, OnlySchedAfterTime: "16:00:00" });
  expect(sent.Items.slice(0, 4)).toEqual([
    { ApptViewItemNum: 1, OpNum: 11 },
    { OpNum: 12 },
    { ApptViewItemNum: 2, ProvNum: 3 },
    { ApptViewItemNum: 3, ElementDesc: "PatientName", ElementColor: -6, ElementAlignment: "Main" },
  ]);
  const copy = requestOf(draft, [11], whole, true);
  expect(copy).not.toHaveProperty("ApptViewNum");
  expect(copy.Items.some((item) => "ApptViewItemNum" in item)).toBe(false);
  // Without "only scheduled" the two times say nothing.
  expect(requestOf({ ...draft, OnlyScheduledProvs: false }, [11], whole, false).OnlySchedAfterTime).toBe("00:00:00");
});

test("operatories of the view's clinic, and the order of the views", () => {
  const operatory = (OperatoryNum: number, ClinicNum: number, IsHidden = false) =>
    ({ OperatoryNum, ClinicNum, IsHidden, ItemOrder: OperatoryNum }) as ListRows["Operatories"];
  const all = [operatory(12, 2), operatory(11, 1, true), operatory(13, 1), operatory(14, 1, true)];
  const first = draftOf(whole, how);
  const keys = (clinic: number) => operatoriesFor(all, clinic, first).map(({ OperatoryNum }) => OperatoryNum);
  expect(keys(0)).toEqual([11, 12, 13]);
  expect(keys(1)).toEqual([11, 13]);
  const views = [1, 2, 3].map((ApptViewNum, ItemOrder) => ({ ApptViewNum, ItemOrder }) as ListRows["ApptViews"]);
  expect(movedView(views, 2, -1)).toEqual([
    { ApptViewNum: 2, ItemOrder: 0 },
    { ApptViewNum: 1, ItemOrder: 1 },
  ]);
  expect(movedView(views, 3, 1)).toBeNull();
});

const address = "/setup/appointments/appointment-views";
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

test("a view is changed and saved; another one asks before what was changed is lost", async () => {
  const { last } = openAt(address);
  const name = await screen.findByLabelText<HTMLInputElement>(/^Description/);
  expect(name.value).toBe("Front desk");
  await expectNoAxeFaults();
  fireEvent.click(screen.getByLabelText("Op 2"));
  press(/Hygiene$/);
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancel" }));
  press("Save");
  await waitFor(() => expect(last("POST /api/v1/apptviews/Save")?.ifMatch).toBeTruthy());
  const body = last("POST /api/v1/apptviews/Save")?.body as { Items: { OpNum?: number }[] };
  expect(body.Items.flatMap(({ OpNum }) => OpNum ?? [])).toEqual([1, 2, 4]);
  await screen.findByText("The view Front desk is saved.");
});

test("a copy is there once it is saved", async () => {
  const { last } = openAt(address);
  await screen.findByLabelText(/^Description/);
  press("Copy View");
  await screen.findByDisplayValue("Front desk (Copy)");
  press("Save");
  await waitFor(() =>
    expect(last("POST /api/v1/apptviews/{}/Copy")?.body).toMatchObject({ View: { Description: "Front desk (Copy)" } }),
  );
  await screen.findByRole("button", { name: /Front desk \(Copy\)/ });
});
