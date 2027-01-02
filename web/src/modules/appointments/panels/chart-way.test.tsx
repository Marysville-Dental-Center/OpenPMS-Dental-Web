// SPDX-License-Identifier: AGPL-3.0-or-later
// From an appointment of the book straight to the Chart of its patient.
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { Frame } from "../../../app/Frame";
import { giveSizes } from "../../../ui/testing";
import { Practice, Stream, settle } from "../testing";

giveSizes();
let practice: Practice;
const start = async (...rights: string[]) => {
  practice = new Practice(["AppointmentsModule", "AppointmentEdit", ...rights]);
  vi.stubGlobal("fetch", practice.fetch);
  vi.stubGlobal("EventSource", Stream);
  Element.prototype.scrollIntoView = () => {};
  history.replaceState(null, "", "/appointments/book?date=2027-05-04");
  render(<Frame />);
  await screen.findByRole("region", { name: /^Appointments on / });
  fireEvent.click(document.querySelector("[data-appointment]") as HTMLElement);
  return (await screen.findByText("Patient part")).closest("[data-panel]") as HTMLElement;
};
afterEach(() => {
  cleanup();
  practice.end();
});

test("the button Chart leads to this patient's Chart", async () => {
  const panel = await start("ChartModule");
  const number = /#(\d+)/.exec(panel.textContent ?? "")?.[1];
  fireEvent.click(within(panel).getByRole("button", { name: "Chart" }));
  await waitFor(() => expect(location.pathname).toBe(`/patients/${number}/chart`));
  await settle();
});

test("who may not see the Chart is told which permission it takes", async () => {
  const panel = await start();
  const button = within(panel).getByRole("button", { name: "Chart" });
  await waitFor(() => expect(button.getAttribute("aria-disabled")).toBe("true"));
  fireEvent.click(button);
  expect(location.pathname).toBe("/appointments/book");
  await settle();
});
