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

const entry = (Description: string, AllergyDefNum: number, StatusIsActive = true) =>
  ({ Allergy: { AllergyDefNum, StatusIsActive }, AllergyDef: { Description } }) as never;

test("the entry for no allergies is none, by the practice's preference or by its name; an active one beside it wins", () => {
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
/** What waits on forms, for a server that lists the feature; `undefined`: one that doesn't know it. */
let waiting: object | null | undefined;
let isBesideBroken = false;
let Allergies: object[] | undefined;
/** What the server says to `getPatient`, one after the other; the last one stays. */
let row: { status: number; body: object }[];
const asked: string[] = [];
class Stream extends EventTarget {
  close() {}
}
beforeEach(() => {
  rights = ["ChartModule"];
  isBroken = false;
  waiting = undefined;
  isBesideBroken = false;
  Allergies = undefined;
  row = [{ status: 200, body: { PatNum: 912, Premed: true, MedUrgNote: note } }];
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
    if (path === "/capabilities")
      return say({
        TimeZone: "America/Los_Angeles",
        Parts: [
          {
            Name: "core",
            Resources: [{ Path: "/eforms", Since: "1.0", Features: waiting === undefined ? [] : ["HealthWaiting"] }],
          },
        ],
      });
    if (path === "/chartmodules/912/MedicalHistory")
      return isBesideBroken
        ? say({ code: "internal", title: "", status: 500 }, 500)
        : say({ PatNum: 912, Allergies: [], Problems: [], Medications: [], HealthWaiting: waiting });
    if (path === "/patients/Search")
      return say({ Items: [{ PatNum: 912, LName: "Sample", FName: "Anna", PatStatus: "Patient" }], ServerDateTime });
    if (path === "/chartmodules/912/HealthHistory")
      return !rights.some((one) => ["ChartModule", "MedicalInfoViewed"].includes(one))
        ? say({ code: "not_granted", title: "", status: 403 }, 403)
        : isBroken
          ? say({ code: "internal", title: "", status: 500 }, 500)
          : say(Allergies ? { ...history, Allergies } : history);
    if (path === "/patients/912") {
      const [now] = row.length > 1 ? row.splice(0, 1) : row;
      return say(now?.body, now?.status);
    }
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

const reads = () => asked.filter((one) => one === "/patients/912");
const unshown = "Other alerts aren't shown to you";

test("who may not read the names reads what is urgent from the patient's row, asked for once; until then it says that it looks", async () => {
  rights = ["FamilyModule", "AppointmentsModule"];
  start();
  await screen.findByText("Looking for alerts...");
  expect(screen.queryByText(/aren't shown/)).toBeNull();
  const words = await screen.findByText(unshown);
  expect(words.title).toBe('You need the permission "Chart Module" or "Medical Info Viewed".');
  expect(shown()).toEqual(["Premedicate", note]);
  expect(screen.queryByText(/Looking for alerts|couldn't be read/)).toBeNull();
  expect(reads()).toHaveLength(1);
  expect(asked).not.toContain("/chartmodules/912/HealthHistory");
});

test("nothing urgent: it says that the alerts aren't shown, and not that there are others", async () => {
  rights = ["FamilyModule"];
  row = [{ status: 200, body: { PatNum: 912, Premed: false, MedUrgNote: "" } }];
  start();
  await screen.findByText("Alerts aren't shown to you");
  expect(shown()).toEqual([]);
});

test("the row that can't be read is said to be so, and is read again", async () => {
  rights = ["AppointmentsModule"];
  const [good] = row;
  row = [{ status: 500, body: { code: "internal", title: "", status: 500 } }, good as (typeof row)[number]];
  start();
  const again = await screen.findByRole("button", { name: "Alerts couldn't be read: try again" });
  expect(screen.queryByText(/aren't shown/)).toBeNull();
  fireEvent.click(again);
  await screen.findByText(unshown);
  expect(shown()).toEqual(["Premedicate", note]);
});

test("who may not have the row either is told that they aren't shown, and not to try again", async () => {
  rights = ["Setup"];
  row = [{ status: 403, body: { code: "not_granted", title: "", status: 403 } }];
  start();
  await screen.findByText("Alerts aren't shown to you");
  expect(screen.queryByText(/couldn't be read/)).toBeNull();
});

test.each(["MedicalInfoViewed", "ChartModule"])(
  "%s is enough for all of them, and then the row isn't asked for",
  async (right) => {
    rights = [right];
    start();
    await waitFor(() => expect(shown()).toHaveLength(3));
    expect(reads()).toEqual([]);
  },
);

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

const form = (EFormNum: number, ...names: string[]) => ({
  EFormNum,
  Description: "Made-up health history",
  DateTimeShown: "2027-01-01T09:00:00-08:00",
  Allergies: names.map((Name) => ({ Reason: "by_hand", Name })),
  Problems: [],
  Medications: [],
});
const read = "/chartmodules/912/MedicalHistory";

test("an allergy that waits on a form stands after those of the chart, with the way to the form", async () => {
  waiting = { Allergies: 2, Problems: 0, Medications: 0, Forms: [form(31, "Made-up latex", "Made-up kiwi")] };
  start("/patients/912/account");
  await waitFor(() => expect(shown()).toContain("Made-up latex, Made-up kiwi"));
  expect(shown().at(-1)).toBe("Made-up latex, Made-up kiwi");
  expect(shown()).toHaveLength(4);
  expect(screen.getByText("From a form, not in the chart yet")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Look at the form" }));
  await waitFor(() =>
    expect(window.location.pathname + window.location.search).toBe("/patients/912/forms?Import=31&Is=eForm"),
  );
});

test("while something waits nobody reads that there are no known allergies", async () => {
  Allergies = [entry("None", 6)];
  waiting = { Allergies: 1, Problems: 0, Medications: 0, Forms: [form(31, "Made-up latex")] };
  start("/patients/912/account");
  await waitFor(() => expect(shown()).toContain("Made-up latex"));
  expect(screen.queryByText(/No known allergies/)).toBeNull();
  cleanup();
  // Nothing waits: as the chart has it.
  waiting = null;
  start("/patients/912/account");
  await screen.findByText("No known allergies");
  cleanup();
  // It can't be read, and that is said instead.
  waiting = {};
  isBesideBroken = true;
  start("/patients/912/account");
  await screen.findByRole("button", { name: "What waits on forms couldn't be read: try again" }, { timeout: 8000 });
  expect(screen.queryByText(/No known allergies/)).toBeNull();
});

test("who may not open the Chart is told that forms aren't shown, and nothing is asked", async () => {
  rights = ["MedicalInfoViewed"];
  Allergies = [entry("None", 6)];
  waiting = { Allergies: 1, Problems: 0, Medications: 0, Forms: [form(31, "Made-up latex")] };
  start("/patients/912/account");
  await screen.findByText("No known allergies in the chart. What waits on forms isn't shown to you");
  expect(asked).not.toContain(read);
});

test.each([
  ["nothing is on file", [], false],
  ["beside an allergy of the chart", [entry("Made-up latex", 7)], true],
])(
  "who may not open the Chart is told so also where %s: silence would say that nothing waits",
  async (_, chart, isShown) => {
    rights = ["MedicalInfoViewed"];
    Allergies = chart;
    waiting = { Allergies: 1, Problems: 0, Medications: 0, Forms: [form(31, "Made-up kiwi")] };
    start("/patients/912/account");
    const line = await screen.findByText("What waits on forms isn't shown to you");
    expect(line.title).toBe('You need the permission "Chart Module".');
    // A plain line, and no alarm for who never may.
    expect(line.closest("[data-alert]")).toBeNull();
    expect(screen.queryAllByText(/Made-up latex/).length > 0).toBe(isShown);
    expect(screen.queryByText(/Made-up kiwi/)).toBeNull();
    expect(asked).not.toContain(read);
  },
);

test("a server without the feature is asked for nothing more", async () => {
  Allergies = [entry("None", 6)];
  start("/patients/912/account");
  await screen.findByText("No known allergies");
  expect(asked).not.toContain(read);
});
