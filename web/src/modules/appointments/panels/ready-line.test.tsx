// SPDX-License-Identifier: AGPL-3.0-or-later
// In the panel of an appointment: how many before and afters of this patient are ready.
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Frame } from "../../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import * as made from "../made-up/day.mjs";
import { Practice, patients, Stream, settle } from "../testing";

giveSizes();
const day = "2027-05-04";
let practice: Practice;
let features: string[];
beforeEach(() => {
  features = ["ImageShares"];
  practice = new Practice(["AppointmentsModule", "AppointmentEdit"]);
  practice.instead.set("/capabilities", () => ({
    status: 200,
    body: {
      TimeZone: "America/Los_Angeles",
      Parts: [{ Name: "core", Resources: [{ Path: "/imageshares", Features: features }] }],
    },
  }));
  practice.instead.set("/appointments/Period", ({ query }) => ({
    status: 200,
    body: {
      ...made.period(
        {
          DateFrom: query.get("DateFrom") ?? day,
          DateTo: query.get("DateTo") ?? day,
          PinnedAptNums: query.get("PinnedAptNums") ?? "",
          ApptViewNum: query.get("ApptViewNum") ?? undefined,
        },
        patients,
      ),
      ...(query.get("Parts")?.includes("ReadyComparisons") && {
        ReadyComparisons: patients.map(({ PatNum }) => ({ PatNum, Count: 3 })),
      }),
    },
  }));
  vi.stubGlobal("fetch", practice.fetch);
  vi.stubGlobal("EventSource", Stream);
  Element.prototype.scrollIntoView = () => {};
});
afterEach(() => {
  cleanup();
  practice.end();
});
const alone = () =>
  practice.asked.filter(({ name, query }) => name === "GET /appointments/Period" && query.has("PinnedAptNums"));
const openInBook = async () => {
  history.replaceState(null, "", `/appointments/book?date=${day}`);
  render(<Frame />);
  await screen.findByRole("region", { name: /^Appointments on/ });
  const one = await waitFor(() => {
    const found = document.querySelector<HTMLElement>("[data-appointment]");
    if (!found) throw new Error("The day isn't here yet");
    return found;
  });
  fireEvent.click(one);
  await screen.findByText("Patient part");
};

test("in the book it comes with the day, and leads to the images", async () => {
  await openInBook();
  const link = await screen.findByRole("link", { name: "3 ready" });
  expect(link.getAttribute("href")).toMatch(/^\/patients\/\d+\/images$/);
  expect(alone()).toHaveLength(0);
  await expectNoAxeFaults();
});

test("beside another page it is asked for with this appointment alone", async () => {
  history.replaceState(null, "", `/appointments/confirmations?from=${day}&to=${day}&kind=all`);
  render(<Frame />);
  const list = await screen.findByRole("grid");
  const row = within(list)
    .getAllByRole("row")
    .find((one) => /\d:\d\d [AP]M/.test(one.textContent ?? "")) as HTMLElement;
  fireEvent.doubleClick(within(row).getAllByRole("gridcell")[1] as HTMLElement);
  await screen.findByRole("link", { name: "3 ready" });
  expect(alone()).toHaveLength(1);
  expect(alone()[0]?.query.get("Parts")).toBe("Appointments,ReadyComparisons");
  await settle();
});

test("without the feature there is no such line, and nothing is asked for it", async () => {
  features = [];
  await openInBook();
  await settle();
  expect(screen.queryByText(/ready$/)).toBeNull();
  expect(alone()).toHaveLength(0);
});
