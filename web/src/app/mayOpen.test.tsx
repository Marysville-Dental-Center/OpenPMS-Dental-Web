// SPDX-License-Identifier: AGPL-3.0-or-later
// Who may be opened by an address, by the search, and by a task; and whom nobody asks about.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../ui/testing";
import { Frame } from "./Frame";
import { Gated } from "./mayOpen";
import { notOpen } from "./patient";

giveSizes();

const person = (PatNum: number, FName: string, more = {}) => ({
  PatNum,
  LName: "Sample",
  FName,
  MiddleI: "",
  Preferred: "",
  PatStatus: "Patient",
  Guarantor: PatNum,
  MayOpen: true,
  ...more,
});
const people = [person(912, "Anna"), person(914, "Carla", { MayOpen: false })];
const asked: string[] = [];
let isBroken = false;
let held: Promise<void> = Promise.resolve();
beforeEach(() => {
  asked.length = 0;
  isBroken = false;
  held = Promise.resolve();
  Element.prototype.scrollIntoView = () => {};
  vi.stubGlobal(
    "EventSource",
    class extends EventTarget {
      close() {}
    },
  );
  vi.stubGlobal("fetch", async (address: string, { method = "GET", body }: { method?: string; body?: string } = {}) => {
    const path = address.replace("/api/v1", "");
    asked.push(`${method} ${path}`);
    if (path === "/app/session")
      return Response.json({
        SessionId: "s",
        CsrfToken: "c",
        User: { UserNum: 1, UserName: "Fran Dummy" },
        EndsAt: "2030-01-01T00:00:00Z",
        IdleMinutes: null,
        Workstation: { Name: "", IsShared: false, HasHelper: false },
        Version: "0",
      });
    if (path === "/auth/me") return Response.json({ User: { UserNum: 1 }, Permissions: [] });
    if (path === "/capabilities") return Response.json({ TimeZone: "America/Los_Angeles", Parts: [] });
    if (path === "/patients/Search") {
      await held;
      if (isBroken) return Response.json({ code: "internal", title: "It went wrong", status: 500 }, { status: 500 });
      const wanted = JSON.parse(body ?? "{}");
      const Items = people.filter((one) =>
        wanted.PatNums
          ? wanted.PatNums.includes(one.PatNum)
          : wanted.LName && "sample".startsWith(wanted.LName.toLowerCase()),
      );
      return Response.json({ Items, HasMore: false });
    }
    return Response.json({ code: "not_found", title: "Nothing", status: 404 }, { status: 404 });
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const open = async (address: string) => {
  history.replaceState(null, "", address);
  render(<Frame />);
  await screen.findByRole("main");
};
/** What a page of this patient asks for, other than who it is. */
const ofPage = () => asked.filter((one) => /912|914/.test(one));

test("by an address alone it is asked first, and who is refused isn't shown, nor selected", async () => {
  await open("/patients/914/family");
  expect(await screen.findByText(notOpen)).toBeTruthy();
  expect(screen.queryByText(/Carla/)).toBeNull();
  expect(screen.queryByRole("region", { name: "Patient" })).toBeNull();
  expect(ofPage()).toEqual([]);
  await expectNoAxeFaults();
  // What is done for the selected patient isn't done for this one.
  fireEvent.click(screen.getByRole("button", { name: /^New/ }));
  expect((await screen.findByRole("menuitem", { name: /^Payment/ })).textContent).toContain("Select a patient first.");
});

test("who may be opened is, and not before that is known", async () => {
  let go = () => {};
  held = new Promise((done) => {
    go = done;
  });
  await open("/patients/912/family");
  await act(async () => void (await new Promise((done) => setTimeout(done, 30))));
  expect(ofPage()).toEqual([]);
  go();
  expect(await screen.findByRole("region", { name: "Patient" })).toBeTruthy();
  await waitFor(() => expect(ofPage().length).toBeGreaterThan(0));
});

test("when nobody can say it the page stays closed, and one can try again", async () => {
  isBroken = true;
  await open("/patients/912/family");
  const again = await screen.findByRole("button", { name: /Retry|Try again/ });
  expect(ofPage()).toEqual([]);
  isBroken = false;
  fireEvent.click(again);
  expect(await screen.findByRole("region", { name: "Patient" })).toBeTruthy();
});

test("the search finds them all, and says of one why not", async () => {
  await open("/setup");
  const field = await screen.findByRole("combobox", { name: /^Search/ });
  fireEvent.focus(field);
  fireEvent.change(field, { target: { value: "sampl" } });
  const list = await screen.findByRole("listbox", { name: "Found" });
  const carla = await within(list).findByRole("option", { name: /Carla/ });
  expect(carla.getAttribute("aria-disabled")).toBe("true");
  fireEvent.click(carla);
  expect(await screen.findByText(notOpen)).toBeTruthy();
  expect(location.pathname).toBe("/setup");
  fireEvent.click(within(list).getByRole("option", { name: /Anna/ }));
  await waitFor(() => expect(screen.queryByRole("listbox", { name: "Found" })).toBeNull());
});

test("a page that stays from the first address to the next keeps what was typed on it", () => {
  const page = (isRecord: boolean) => (
    <Gated gate={{ is: "open", isRecord }} onSelectPatient={() => {}}>
      <input aria-label="Note" />
    </Gated>
  );
  const { rerender } = render(page(true));
  const field = screen.getByLabelText("Note");
  rerender(page(false));
  expect(screen.getByLabelText("Note")).toBe(field);
});
