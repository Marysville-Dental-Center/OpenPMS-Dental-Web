// SPDX-License-Identifier: AGPL-3.0-or-later
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Frame } from "../../../app/Frame";
import { pin, unpin } from "../../../app/pins";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import type { Appointment, Block, Operatory } from "../book/answers";
import * as made from "../made-up/day.mjs";
import { Practice, patients, Stream, settle } from "../testing";
import type { Opening } from "./finding";
import { roomFor } from "./room";
import { missingFor, searchFor, timesOf, type Wishes, whenOf } from "./search";

giveSizes();

const wishes: Wishes = {
  providers: new Set([1]),
  from: "2027-01-12",
  to: null,
  after: null,
  before: null,
  blockouts: new Set(),
  view: 0,
};
const prefs = (own: Record<string, string> = {}) => ({
  Prefs: Object.entries(own).map(([PrefName, ValueString]) => ({ PrefName, ValueString })) as never,
});
const one = { AptNum: 7, ClinicNum: 3 };

test("the usual search: the own provider, in the blockouts of its type, for two years", () => {
  expect(searchFor(one, wishes, "2027-01-20", prefs())).toEqual({
    AptNum: 7,
    DateFrom: "2027-01-20",
    DateTo: "2029-01-11",
    MaxResults: 10,
    ProvNums: [1],
    ByAppointmentType: true,
  });
});

test("times of day, blockouts, and where: a view, or with clinics the appointment's own", () => {
  const body = searchFor(
    one,
    { ...wishes, ...timesOf.morning, blockouts: new Set([451]), to: "2027-02-01" },
    "2027-01-12",
    prefs({ EasyNoClinics: "0" }),
  );
  expect(body).toMatchObject({ StartsBefore: "11:55", BlockoutTypes: [451], DateTo: "2027-02-01", ClinicNums: [3] });
  expect(body).not.toHaveProperty("ByAppointmentType");
  const inView = searchFor(one, { ...wishes, view: 2, after: 510 }, "2027-01-12", prefs({ EasyNoClinics: "0" }));
  expect(inView).toMatchObject({ ApptViewNum: 2, StartsAfter: "08:30" });
  expect(inView).not.toHaveProperty("ClinicNums");
  expect([whenOf(timesOf.after3), whenOf({ after: 510, before: null })]).toEqual(["after3", "own"]);
  expect(missingFor({ ...wishes, providers: new Set() })).toBe("Please pick a provider or blockout type.");
  expect(missingFor({ ...wishes, to: "2027-01-01" })).toContain("before the first");
  expect(missingFor({ ...wishes, to: "2031-01-01" })).toContain("1,100 days");
});

test("without an operatory in the answer: where the provider works then and nobody else is", () => {
  const operatories = [1, 2, 3].map((OperatoryNum) => ({
    OperatoryNum,
    ProvDentist: OperatoryNum === 3 ? 2 : 1,
    ProvHygienist: null,
  })) as Operatory[];
  const opening: Opening = {
    DateTimeAvail: "2027-01-12T09:00:00-08:00",
    OperatoryNum: null,
    ProvNum: 1,
    BlockoutType: null,
  };
  const at = (Op: number) =>
    ({ Op, AptDateTime: "2027-01-12T08:30:00-08:00", Pattern: "X".repeat(12) }) as unknown as Appointment;
  const find = (appointments: Appointment[], own = opening) =>
    roomFor(own, 30, { operatories, appointments, blocks: [] as Block[], lists: { Providers: [] } })?.OperatoryNum;
  expect(find([])).toBe(1);
  expect(find([at(1)])).toBe(2);
  expect(find([at(1), at(2)])).toBe(3);
  expect(find([at(1)], { ...opening, OperatoryNum: 1 })).toBe(1);
  expect(find([], { ...opening, OperatoryNum: 9 })).toBeUndefined();
});

let practice: Practice;
let AptNum = 0;
beforeEach(() => {
  practice = new Practice(["AppointmentsModule", "AppointmentCreate", "AppointmentEdit", "AppointmentMove"]);
  vi.stubGlobal("fetch", practice.fetch);
  vi.stubGlobal("EventSource", Stream);
  Element.prototype.scrollIntoView = () => {};
});
afterEach(() => {
  cleanup();
  unpin(AptNum);
  practice.end();
});

test("Find a time: openings of the own provider, the book goes along, and one click takes it", async () => {
  const day = "2027-04-05";
  const { Appointments } = made.period({ DateFrom: day, DateTo: day }, patients);
  AptNum = Appointments.find(({ Op, AptDateTime }) => Op === 1 && AptDateTime.slice(11, 13) >= "13")?.AptNum ?? 0;
  pin(AptNum);
  history.replaceState(null, "", `/appointments/book?date=${day}`);
  render(<Frame />);
  fireEvent.click(await screen.findByRole("button", { name: /, pinboard: 1$/ }));
  const board = await screen.findByRole("region", { name: "Pinboard" });
  fireEvent.click(await within(board).findByRole("button", { name: "Find a time" }));
  const openings = await screen.findByRole("region", { name: "Openings" });
  const takes = await within(openings).findAllByRole("button", { name: /^Take / });
  expect(takes).toHaveLength(10);
  const [search] = practice.saves("/SearchOpenings");
  expect(search?.body).toMatchObject({ AptNum, ByAppointmentType: true, MaxResults: 10, DateFrom: day });
  await expectNoAxeFaults();
  const rows = within(openings).getAllByRole("button", { pressed: false });
  fireEvent.click(rows[2] as HTMLElement);
  await waitFor(() => expect(location.search).toContain("date=2027-04-0"));
  fireEvent.click(screen.getByRole("radio", { name: "PM" }));
  await waitFor(() => expect(practice.saves("/SearchOpenings").at(-1)?.body.StartsAfter).toBe("12:00"));
  fireEvent.click((await within(openings).findAllByRole("button", { name: /^Take / }))[1] as HTMLElement);
  await waitFor(() => expect(practice.saves("/Move")).toHaveLength(1));
  expect(practice.saves("/Move")[0]?.body).toMatchObject({ Source: "Pinboard" });
  await settle();
});

test("from a patient's appointments to the book, with the panel open there", async () => {
  history.replaceState(null, "", "/patients/912/appointments");
  render(<Frame />);
  const list = await screen.findByRole("grid");
  fireEvent.click((await within(list).findAllByRole("button", { name: "Find a time" }))[0] as HTMLElement);
  await waitFor(() => expect(location.pathname).toBe("/appointments/book"));
  await settle();
  expect(await screen.findByRole("complementary", { name: "Find a time" })).toBeTruthy();
});
