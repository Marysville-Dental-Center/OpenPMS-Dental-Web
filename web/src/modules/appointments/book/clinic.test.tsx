// SPDX-License-Identifier: AGPL-3.0-or-later
// The clinic one works in, chosen in the header, and the views of the book that are its own.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Frame } from "../../../app/Frame";
import type { ListRows } from "../../../app/lists";
import { giveSizes } from "../../../ui/testing";
import * as made from "../made-up/day.mjs";
import { Practice, Stream, settle } from "../testing";

giveSizes();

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

/** Clinics 7 and 8; everybody may work in both, and begins at the headquarters where nothing else says so. */
function givePractice(ClinicTrackLast: string, Device?: { DeviceNum: number; ClinicNum: number | null }) {
  practice.set({ EasyNoClinics: "0", ClinicTrackLast });
  practice.instead.set("/auth/me", () => ({
    status: 200,
    body: {
      ...(Device && { Device }),
      User: { UserNum: 1, UserName: "Fran Dummy" },
      Permissions: [{ PermType: "AppointmentsModule" }],
      Clinics: { Enabled: true, ClinicNums: [], DefaultClinicNum: null },
    },
  }));
  const clinic = (ClinicNum: number, Abbr: string) => ({ ClinicNum, Abbr, Description: Abbr, ItemOrder: ClinicNum });
  practice.give("Clinics", [clinic(7, "Harbor"), clinic(8, "Main Street")]);
  practice.give("UserOdPrefs", []);
  const [views] = made.referenceData(["ApptViews"]) as { Rows: ListRows["ApptViews"][] }[];
  const [view] = views?.Rows ?? [];
  practice.give("ApptViews", [
    { ...view, ClinicNum: null, Description: "Everything" },
    { ...view, ApptViewNum: 91, ClinicNum: 7, Description: "Harbor rooms" },
  ]);
}

test("another clinic has its own views, and one begins there again", async () => {
  givePractice("User");
  history.replaceState(null, "", "/appointments/book?date=2027-03-04");
  render(<Frame />);
  await screen.findByRole("button", { name: "View: Everything" });
  fireEvent.click(screen.getByRole("button", { name: "Clinic: Headquarters" }));
  // Who isn't kept to some clinics sees them all, and the headquarters before them.
  const offered = await screen.findAllByRole("menuitemradio");
  expect(offered.map((one) => one.textContent)).toEqual(["Headquarters", "Harbor", "Main Street"]);
  fireEvent.click(screen.getByRole("menuitemradio", { name: "Harbor" }));
  await screen.findByRole("button", { name: "View: Harbor rooms" });
  await waitFor(() =>
    expect(practice.saves("/userodprefs/Set")[0]?.body).toEqual({
      Items: [{ FkeyType: "ClinicLast", Fkey: 7, ValueString: "" }],
    }),
  );
  expect(
    practice.asked.some(({ name, query }) => name === "GET /userodapptviews" && query.get("ClinicNum") === "7"),
  ).toBe(true);
  await settle();
});

test("where each computer has its clinic, one begins in the one chosen here last, else in the computer's", async () => {
  givePractice("Workstation", { DeviceNum: 4, ClinicNum: 7 });
  history.replaceState(null, "", "/appointments/book?date=2027-03-04");
  render(<Frame />);
  fireEvent.click(await screen.findByRole("button", { name: "Clinic: Harbor" }));
  fireEvent.click(await screen.findByRole("menuitemradio", { name: "Headquarters" }));
  await screen.findByRole("button", { name: "Clinic: Headquarters" });
  cleanup();
  render(<Frame />);
  await screen.findByRole("button", { name: "Clinic: Headquarters" });
  // It is the browser's, and not the person's.
  expect(practice.saves("/userodprefs/Set")).toEqual([]);
  localStorage.clear();
  await settle();
});

test("on a phone the person's menu has the clinic, as the header has no room for it", async () => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("max-width"),
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  givePractice("None");
  history.replaceState(null, "", "/appointments/book?date=2027-03-04");
  render(<Frame />);
  fireEvent.click(await screen.findByRole("button", { name: "Fran Dummy, Headquarters" }));
  expect(screen.queryByRole("button", { name: /^Clinic: / })).toBeNull();
  fireEvent.click(screen.getByRole("menuitem", { name: /^Clinic/ }));
  fireEvent.click(await screen.findByRole("menuitemradio", { name: "Harbor" }));
  await screen.findByRole("button", { name: "Fran Dummy, Harbor" });
  await settle();
});
