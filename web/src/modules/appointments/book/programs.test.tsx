// SPDX-License-Identifier: AGPL-3.0-or-later
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Frame } from "../../../app/Frame";
import { giveSizes } from "../../../ui/testing";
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

test("the program links of the appointments' toolbar, and Rapid Call where it is turned on", async () => {
  const program = (ProgramNum: number, more: object) => ({
    ProgramNum,
    Enabled: true,
    ProgName: "",
    Path: "",
    ...more,
  });
  practice.give("Programs", [
    program(1, { Path: "https://example.com/?p=[PatNum]" }),
    program(2, { Path: "https://example.com/rooms" }),
    program(3, { ProgName: "RapidCall" }),
    program(4, { Path: "https://example.com/off", Enabled: false }),
  ]);
  const button = (ToolButItemNum: number, ButtonText: string, ToolBar = "ApptModule") => ({
    ToolButItemNum,
    ProgramNum: ToolButItemNum,
    ButtonText,
    ToolBar,
  });
  practice.give("ToolButItems", [button(1, "Chart elsewhere"), button(2, "Rooms"), button(4, "Turned off")]);
  const open = vi.spyOn(window, "open").mockReturnValue(null);
  history.replaceState(null, "", "/appointments/book?date=2027-03-04");
  render(<Frame />);
  fireEvent.click(await screen.findByRole("button", { name: "More for the appointment book" }));
  const entry = await screen.findByRole("menuitem", { name: /^Chart elsewhere/ });
  expect(entry.textContent).toContain("Please select a patient first.");
  expect(screen.getByRole("menuitem", { name: /^Rapid Call/ }).textContent).toContain(
    "Opens only from the Windows app",
  );
  expect(screen.queryByRole("menuitem", { name: /^Turned off/ })).toBeNull();
  fireEvent.click(screen.getByRole("menuitem", { name: "Rooms" }));
  expect(open).toHaveBeenCalledWith("https://example.com/rooms", "_blank", "noopener,noreferrer");
  await settle();
});
