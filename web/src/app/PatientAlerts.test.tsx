// SPDX-License-Identifier: AGPL-3.0-or-later
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../ui/testing";
import { Frame } from "./Frame";
import { alertsOf, isWithoutAllergies } from "./PatientAlerts";

giveSizes();

const note = "Made-up alert that must not be overlooked";
const history = {
  PatNum: 912,
  Premed: true,
  MedUrgNote: note,
  Allergies: [
    { Allergy: { StatusIsActive: true, Reaction: "Rash" }, AllergyDef: { Description: "Made-up pills" } },
    { Allergy: { StatusIsActive: false }, AllergyDef: { Description: "Long gone" } },
    { Allergy: { StatusIsActive: true }, AllergyDef: null },
  ],
  Problems: [],
  Medications: [],
} as unknown as Parameters<typeof alertsOf>[0];

test("premedication, the urgent note and the allergies that still are", () => {
  expect(alertsOf(history)).toEqual([
    { name: "", text: "Premedicate" },
    { name: "Med Urgent", text: note },
    {
      name: "Allergies",
      text: "Made-up pills (Rash), an allergy whose name is gone",
      short: "Made-up pills, an allergy whose name is gone",
    },
  ]);
  expect(alertsOf({ ...history, Premed: false, MedUrgNote: " ", Allergies: [] })).toEqual([]);
});

test("the entry for no allergies is none, by the practice's preference or by its name; an active one beside it wins", () => {
  const entry = (Description: string, AllergyDefNum: number, StatusIsActive = true) =>
    ({ Allergy: { AllergyDefNum, StatusIsActive }, AllergyDef: { Description } }) as never;
  const own = entry("Asked: nothing", 5);
  const named = entry("NKDA", 6);
  const pills = entry("Made-up pills", 7);
  const shown = (...Allergies: never[]) => alertsOf({ ...history, Premed: false, MedUrgNote: "", Allergies }, 5);
  expect(shown(own)).toEqual([]);
  expect(shown(named)).toEqual([]);
  expect(shown(own, pills).map(({ text }) => text)).toEqual(["Made-up pills"]);
  expect(isWithoutAllergies({ Allergies: [own] }, 5)).toBe(true);
  expect(isWithoutAllergies({ Allergies: [named] })).toBe(true);
  expect(isWithoutAllergies({ Allergies: [own, pills] }, 5)).toBe(false);
  // An empty list, or one with nothing active, doesn't say that there are none.
  expect(isWithoutAllergies({ Allergies: [] }, 5)).toBe(false);
  expect(isWithoutAllergies({ Allergies: [entry("NKDA", 6, false)] }, 5)).toBe(false);
});

let rights: string[];
let isBroken = false;
const asked: string[] = [];
class Stream extends EventTarget {
  close() {}
}
beforeEach(() => {
  rights = ["ChartModule"];
  isBroken = false;
  asked.length = 0;
  vi.stubGlobal("EventSource", Stream);
  vi.stubGlobal("fetch", async (address: string) => {
    const path = new URL(address, "http://localhost").pathname.replace("/api/v1", "");
    asked.push(path);
    const say = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
    const User = { UserNum: 1, UserName: "Fran Dummy" };
    const ServerDateTime = new Date().toISOString();
    if (path === "/app/session")
      return say({
        SessionId: "s1",
        CsrfToken: "c",
        User,
        EndsAt: "2030-01-01T00:00:00Z",
        IdleMinutes: 20,
        Workstation: { Name: "FRONT-1", IsShared: false, HasHelper: false },
        Version: "0",
      });
    if (path === "/auth/me") return say({ User, Permissions: rights.map((PermType) => ({ PermType })) });
    if (path === "/capabilities") return say({ TimeZone: "America/Los_Angeles" });
    if (path === "/patients/Search")
      return say({ Items: [{ PatNum: 912, LName: "Sample", FName: "Anna", PatStatus: "Patient" }], ServerDateTime });
    if (path === "/chartmodules/912/HealthHistory")
      return !rights.some((one) => ["ChartModule", "MedicalInfoViewed"].includes(one))
        ? say({ code: "not_granted", title: "", status: 403 }, 403)
        : isBroken
          ? say({ code: "internal", title: "", status: 500 }, 500)
          : say(history);
    if (path === "/popups/ByFamily")
      return say({
        PatNum: 912,
        Items: [1, 2, 3].map((PopupNum) => ({ PopupNum, IsForPatient: PopupNum < 3, Description: "Hello" })),
        ServerDateTime,
      });
    return say({ code: "not_found", title: "", status: 404 }, 404);
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
const start = (address = "/patients/912/forms") => {
  window.history.replaceState(null, "", address);
  render(<Frame />);
};
const shown = () => [...document.querySelectorAll("[data-alert] strong")].map((one) => one.textContent);

test("they stand whole in the patient's header, with the popups; without room beside the name they have lines of their own", async () => {
  start();
  await waitFor(() => expect(shown()).toContain(note));
  await screen.findByRole("button", { name: "2 popups" });
  await expectNoAxeFaults();
  cleanup();
  vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(10_000);
  // The pages of the chart have the header of one line.
  start("/patients/912/ehr");
  await waitFor(() => expect(shown()).toHaveLength(3));
  await waitFor(() => expect(document.querySelector("[data-place]")?.getAttribute("data-place")).toBe("below"));
  expect(shown()).toHaveLength(3);
});

test("who may not read them isn't asked to try again: it says that they aren't shown, and nothing is asked for", async () => {
  rights = ["FamilyModule", "AppointmentsModule"];
  start();
  const words = await screen.findByText("Alerts aren't shown to you");
  expect(words.title).toBe('You need the permission "Chart Module" or "Medical Info Viewed".');
  expect(screen.queryByText(/couldn't be read/)).toBeNull();
  expect(asked).not.toContain("/chartmodules/912/HealthHistory");
  cleanup();
  rights = ["MedicalInfoViewed"];
  start();
  await waitFor(() => expect(shown()).toHaveLength(3));
});

test("so long that the page has no room: once it is scrolled each keeps its first line, and a press or its top shows them whole", async () => {
  const sizes = [
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(function (this: HTMLElement) {
      return this.tagName === "MAIN" ? 5000 : 600;
    }),
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(600),
  ];
  start();
  await waitFor(() => expect(shown()).toHaveLength(3));
  const main = screen.getByRole("main");
  await waitFor(() => expect(main.querySelector("h1")).toBeTruthy());
  const scrolled = (to: number) => {
    main.scrollTop = to;
    fireEvent.scroll(main);
  };
  const whole = () => screen.queryByRole("button", { name: "Show the alerts whole" });
  expect(whole()).toBeNull();
  scrolled(300);
  expect(whole()).toBeTruthy();
  // Each is still there, and no allergy lies behind the words about another one.
  expect(shown()).toEqual(["Premedicate", note, "Made-up pills, an allergy whose name is gone"]);
  fireEvent.click(whole() as HTMLElement);
  expect(whole()).toBeNull();
  scrolled(400);
  expect(whole()).toBeTruthy();
  scrolled(0);
  expect(whole()).toBeNull();
  for (const one of sizes) one.mockRestore();
});

test("what can't be read is said, and who may not see them is not asked", async () => {
  isBroken = true;
  start();
  await screen.findByRole("button", { name: "Alerts couldn't be read: try again" }, { timeout: 5000 });
  cleanup();
  rights = ["AccountModule"];
  asked.length = 0;
  start();
  await screen.findByRole("button", { name: "2 popups" });
  expect(asked).not.toContain("/chartmodules/912/HealthHistory");
});
