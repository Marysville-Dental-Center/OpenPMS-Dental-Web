// SPDX-License-Identifier: AGPL-3.0-or-later
// The day as the appointment book opens it: from there one goes on to the calendar.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { useOpenPanel } from "../../../app/panels";
import { open } from "../testing";

// In the place of the calendar stands a page that opens the panel, as another module does.
vi.mock("../SchedulesPage", () => ({
  SchedulesPage: function Another() {
    const openPanel = useOpenPanel();
    return (
      <button type="button" onClick={() => void openPanel("provider-hours", { day: "2027-01-12" })}>
        Hours
      </button>
    );
  },
}));

test("Go to Schedules saves the day first, and goes to its month", async () => {
  const { of } = open("/appointments/schedules");
  fireEvent.click(await screen.findByRole("button", { name: "Hours" }));
  const stop = await screen.findByLabelText("Stop of EXAM");
  const day = within(screen.getByRole("complementary", { name: "Tuesday, January 12, 2027" }));
  // What can't be saved stays, and so does the panel.
  fireEvent.change(stop, { target: { value: "7a" } });
  fireEvent.blur(stop);
  fireEvent.click(day.getByRole("button", { name: "Go to Schedules" }));
  await day.findByText("Stop time must be later than start time.");
  expect(location.search).toBe("");
  fireEvent.change(stop, { target: { value: "6p" } });
  fireEvent.blur(stop);
  fireEvent.click(day.getByRole("button", { name: "Go to Schedules" }));
  await waitFor(() => expect(location.search).toBe("?date=2027-01-12"));
  expect(of("POST /schedules/SaveDay")).toHaveLength(1);
  expect(screen.queryByRole("complementary", { name: "Tuesday, January 12, 2027" })).toBeNull();
});
