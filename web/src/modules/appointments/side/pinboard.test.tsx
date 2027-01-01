// SPDX-License-Identifier: AGPL-3.0-or-later
// Another provider for what lies on the pinboard.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Frame } from "../../../app/Frame";
import { pin, unpin } from "../../../app/pins";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import * as made from "../made-up/day.mjs";
import { Practice, patients, Stream, settle } from "../testing";

giveSizes();

let practice: Practice;
beforeEach(() => {
  practice = new Practice(["AppointmentsModule", "AppointmentMove", "AppointmentResize"]);
  vi.stubGlobal("fetch", practice.fetch);
  vi.stubGlobal("EventSource", Stream);
});
afterEach(() => {
  cleanup();
  practice.end();
});

const day = "2027-03-03";
type One = { AptNum: number; AptStatus: string; IsHygiene: boolean; ProvNum: number };

test("Change Provider saves the provider with the version that one saw, and what was changed meanwhile is said", async () => {
  const period = made.period({ DateFrom: day, DateTo: day }, patients) as unknown as { Appointments: One[] };
  const one = period.Appointments.find((each) => each.AptStatus === "Scheduled" && !each.IsHygiene) as One;
  history.replaceState(null, "", `/appointments/book?date=${day}`);
  render(<Frame />);
  act(() => pin(one.AptNum));
  // In a narrow window it lies over the book as soon as somebody asks for it.
  fireEvent.click(await screen.findByRole("button", { name: /^Waiting: / }));
  const board = within(await screen.findByRole("region", { name: "Pinboard" }));
  fireEvent.click(await board.findByRole("button", { name: /on the pinboard$/ }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Change Provider" }));
  const panel = within(
    (await screen.findByRole("heading", { name: "Change Provider" })).closest("[data-panel]") as HTMLElement,
  );
  await expectNoAxeFaults();
  expect(panel.getByRole("button", { name: /^Save/ }).getAttribute("aria-disabled")).toBe("true");
  fireEvent.click(panel.getByRole("combobox", { name: "Provider" }));
  const other = (await screen.findAllByRole("option")).find((each) => each.getAttribute("aria-selected") !== "true");
  fireEvent.click(other as HTMLElement);
  await waitFor(() => expect(panel.getByRole("button", { name: /^Save/ }).getAttribute("aria-disabled")).toBeNull());
  // Somebody else was faster.
  made.saveEdit(one.AptNum, { Note: "Another note" });
  fireEvent.click(panel.getByRole("button", { name: /^Save/ }));
  await panel.findByText(/changed/i);
  const [sent] = practice.saves(`/appointments/${one.AptNum}/ChangeProvider`);
  expect(sent?.headers.get("If-Match")).toBeTruthy();
  expect(sent?.body.ProvNum).not.toBe(one.ProvNum);
  act(() => unpin(one.AptNum));
  await settle();
});
