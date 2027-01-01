// SPDX-License-Identifier: AGPL-3.0-or-later
// Print and Save to Images while the drawing shows: then it is the drawing that is printed and kept.
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../../api/client";
import { Frame } from "../../../app/Frame";
import { begin, saves, serve } from "../testServer";

const headings: string[][] = [];
vi.mock("./paint", () => ({
  GraphicalPainter: class {
    draw = async () => ({ hasTeeth: true });
    end() {}
  },
  graphicalPicture: async (_: unknown, heading: string[]) => {
    headings.push(heading);
    return new Blob(["made up"]);
  },
}));

beforeEach(() => {
  begin();
  headings.length = 0;
  vi.stubGlobal("fetch", serve);
  vi.stubGlobal(
    "EventSource",
    class extends EventTarget {
      close() {}
    },
  );
  Object.defineProperty(HTMLImageElement.prototype, "decode", { configurable: true, value: async () => {} });
  vi.stubGlobal("print", vi.fn());
});
afterEach(() => {
  cleanup();
  setSession(null);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const press = (name: string) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));
const choose = async (name: RegExp) => {
  await press("More for this chart");
  await act(async () => void fireEvent.click(screen.getByRole("menuitem", { name })));
};

test("Print notes the patient before the print window opens, and Save to Images keeps the drawing with the exam's day", async () => {
  history.replaceState(null, "", "/patients/912/perio");
  render(<Frame />);
  await screen.findByRole("grid", { name: "Perio chart" });
  await press("Graphical");
  await screen.findByRole("img", { name: /as a drawing/ });

  await choose(/^Print$/);
  await waitFor(() => expect(window.print).toHaveBeenCalledTimes(1));
  const noted = saves().find(({ address }) => address.endsWith("/audit/trail/Printing"));
  expect(noted?.body).toEqual({ Kind: "GraphicalPerioChart", PatNum: 912, Action: "Previewed" });
  expect(document.querySelectorAll("[data-paper] img")).toHaveLength(1);
  act(() => void window.dispatchEvent(new Event("afterprint")));
  await waitFor(() => expect(document.querySelector("[data-paper]")).toBeNull());

  await choose(/^Save to Images/);
  expect(await screen.findByText("The perio chart is saved to Images.")).toBeTruthy();
  expect(saves().at(-1)?.body).toMatchObject({ PatNum: 912, Origin: "PerioChart" });
  const day = screen
    .getByRole("img", { name: /as a drawing/ })
    .getAttribute("aria-label")
    ?.slice(18, 28);
  expect(headings).toHaveLength(2);
  for (const heading of headings) expect(heading.slice(1)).toEqual(["Ines Demo", "DOB: 03/14/1979", day]);
});
