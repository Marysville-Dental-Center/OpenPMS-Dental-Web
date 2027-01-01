// SPDX-License-Identifier: AGPL-3.0-or-later
// The panel of a broken appointment: it says so, doesn't offer that the patient has arrived, and leads to who could come instead.
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Frame } from "../../../app/Frame";
import { giveSizes } from "../../../ui/testing";
import { Practice, Stream, settle } from "../testing";

giveSizes();
const day = "2027-05-04";
let practice: Practice;
beforeEach(() => {
  practice = new Practice(["AppointmentsModule", "AppointmentEdit", "ApptConfirmStatusEdit"]);
  vi.stubGlobal("fetch", practice.fetch);
  vi.stubGlobal("EventSource", Stream);
  Element.prototype.scrollIntoView = () => {};
});
afterEach(() => {
  cleanup();
  practice.end();
});

test("a broken one is called so, and its time can be given to somebody else", async () => {
  history.replaceState(null, "", `/appointments/book?date=${day}`);
  render(<Frame />);
  const one = await waitFor(() => {
    const found = [...document.querySelectorAll<HTMLElement>("[data-appointment]")].find((each) =>
      /; broken;/.test(each.getAttribute("aria-label") ?? ""),
    );
    if (!found) throw new Error("The day isn't here yet");
    return found;
  });
  fireEvent.click(one);
  const panel = (await screen.findByText("Patient part")).closest("[data-panel]") as HTMLElement;
  within(panel).getByText("Broken");
  expect(within(panel).queryByRole("button", { name: "Mark as arrived" })).toBeNull();
  fireEvent.click(within(panel).getByRole("button", { name: "More for this appointment" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: /^Who could come\?/ }));
  await waitFor(() => expect(location.pathname).toBe("/appointments/worklist"));
  expect(location.search).toMatch(new RegExp(`^\\?list=asap&fits=\\d+&on=${day}$`));
  await settle();
});
