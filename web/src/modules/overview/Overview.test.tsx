// SPDX-License-Identifier: AGPL-3.0-or-later
// The page in its frame, against made-up answers: what one sees, where it leads, and that it works by keyboard.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../api/client";
import { Frame } from "../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import {
  accountAnswer,
  commlog,
  covered,
  entry,
  formsAnswer,
  insuranceAnswer,
  listsAnswer,
  member,
  task,
  timesAnswer,
  visit,
  visitsAnswer,
} from "./invented";

giveSizes();

const everything = ["AccountModule", "AppointmentsModule", "ChartModule", "FamilyModule", "PaymentCreate", "TPModule"];
let granted: readonly string[];
let answers: Record<string, unknown>;
const asked: { method: string; path: string }[] = [];

const session = {
  SessionId: "s1",
  CsrfToken: "secret",
  User: { UserNum: 1, UserName: "Front Desk" },
  EndsAt: "2027-01-12T22:00:00Z",
  IdleMinutes: 20,
  Workstation: { Name: "FRONT-1", IsShared: false, HasHelper: false },
  Version: "0",
};
const people = [912, 911].map((PatNum) => ({
  PatNum,
  LName: "Demo",
  FName: PatNum === 912 ? "Ines" : "Jay",
  PatStatus: "Patient",
  Guarantor: 911,
}));

async function serve(address: string, { method = "GET" }: { method?: string }) {
  const say = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  const path = address.split("?", 1)[0]?.replace("/api/v1", "") ?? "";
  asked.push({ method, path });
  if (path === "/app/session") return say(200, session);
  if (path === "/auth/me") return say(200, { Permissions: granted.map((PermType) => ({ PermType })) });
  const answer = answers[path];
  if (answer === undefined) return say(404, { type: "about:blank", title: "", status: 404, code: "not_found" });
  return typeof answer === "number"
    ? say(answer, { type: "about:blank", title: "No", status: answer, code: "internal" })
    : say(200, answer);
}

class Stream extends EventTarget {
  close() {}
}

beforeEach(() => {
  // The day of the made-up answers. Only the clock stands still.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-31T17:12:00Z") });
  asked.length = 0;
  granted = everything;
  answers = {
    "/patients/Search": { Items: people, HasMore: false, ServerDateTime: "2026-12-31T17:12:00Z" },
    "/patients/912/AppointmentsShown": visitsAnswer([visit(4)]),
    "/appointments/4": timesAnswer(4, { Confirmed: 21, DateTimeArrived: "2026-12-31T08:52:00-08:00" }),
    "/labcases": { Items: [{ LabCaseNum: 1, DateTimeRecd: "2026-12-28T10:00:00-08:00" }], Next: null },
    "/accountmodules/912": accountAnswer([
      entry("Payment", "2026-12-17", { Credit: 85, Payment: { PayNum: 81, PayType: 31, PayAmt: 85 } as never }),
    ]),
    "/patplans/Summary": insuranceAnswer(covered(1)),
    "/commlogs": {
      Items: Array.from({ length: 9 }, (_, at) =>
        commlog(at + 1, `2026-12-${20 - at}T16:10:00-08:00`, { Mode_: "Text", Note: `Line ${at + 1}` }),
      ),
      Next: null,
    },
    "/forms/due": formsAnswer({ EFormDefNum: 1, Description: "Sample history", IsDue: true, Reason: "Once" }),
    "/tasks": { Items: [task(5), task(6, { Descript: "Ask about the night guard" })], Next: null },
    "/referencedata": listsAnswer(),
    "/capabilities": { TimeZone: "America/Los_Angeles" },
  };
  vi.stubGlobal("fetch", serve);
  vi.stubGlobal("EventSource", Stream);
});
afterEach(() => {
  cleanup();
  setSession(null);
  localStorage.clear();
  window.name = "";
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const open = async (address = "/patients/912/overview") => {
  history.replaceState(null, "", address);
  render(<Frame />);
  return screen.findByRole("heading", { level: 1, name: "Overview" });
};
const card = (name: string) => screen.findByRole("region", { name });
const leadsTo = (element: HTMLElement, name: string) =>
  within(element).getByRole("link", { name }).getAttribute("href");
/** By the keyboard alone: only what can have the focus is pressed. */
const press = (element: HTMLElement) => {
  element.focus();
  expect(document.activeElement).toBe(element);
  fireEvent.click(element);
};

test("each card says what it has, and leads to where more of it is", async () => {
  await open();
  const visits = await card("Next visit");
  await within(visits).findByText("Arrived 8:52 AM");
  within(visits).getByRole("button", { name: "Today, 9:00 AM" });
  within(visits).getByText("Crown, #14 · Dr. Example · Op 2");
  within(visits).getByText("Lab Received");
  expect(leadsTo(visits, "All visits")).toBe("/patients/912/appointments");
  const balance = await card("Balance");
  await within(balance).findByText("$212.40");
  within(balance).getByText("Patient part $85.00 · insurance pending $127.40");
  const insurance = await card("Insurance");
  await within(insurance).findByText("$1,050 of $1,500 left");
  within(insurance).getByText("Met");
  const toDo = await card("To do");
  expect((await within(toDo).findByRole("link", { name: "Sample history" })).getAttribute("href")).toBe(
    "/patients/912/forms",
  );
  const family = await card("Family");
  expect(leadsTo(family, "Jay Demo")).toBe("/patients/911/overview");
  await within(family).findByRole("link", { name: "$318.90 together" });
  // One filled button on the whole page: that of the patient's header.
  expect([...document.querySelectorAll("button[class*=primary]")].map(({ textContent }) => textContent)).toEqual([
    "Schedule",
  ]);
  await expectNoAxeFaults();
});

test("the activity is filtered, goes on with the first new line, and opens its record", async () => {
  await open();
  const activity = await card("Recent activity");
  const rows = () => within(activity).getAllByRole("listitem");
  const show = (name: string) => fireEvent.click(within(activity).getByRole("radio", { name }));
  await within(activity).findByRole("button", { name: "Show more (3)" });
  expect(rows()).toHaveLength(8);
  press(within(activity).getByRole("button", { name: "Show more (3)" }));
  await waitFor(() => expect(rows()).toHaveLength(11));
  expect(rows()[8]?.contains(document.activeElement)).toBe(true);
  expect(leadsTo(activity, "Communication")).toBe("/patients/912/communication");
  show("Money");
  expect(rows().map(({ textContent }) => textContent)).toEqual(["Dec 17Payment $85.00Check"]);
  press(within(activity).getByRole("button", { name: "Payment $85.00" }));
  await screen.findByRole("complementary");
  show("Notes");
  within(activity).getByText("Nothing in the last 12 months.");
});

test("a task is ticked by key, and the next one has the focus then", async () => {
  await open();
  const toDo = await card("To do");
  const box = await within(toDo).findByRole("checkbox", { name: "Copy the new insurance card" });
  answers["/tasks/5/Done"] = { TaskNum: 5, TaskStatus: "Done", NextTaskNum: null };
  answers["/tasks"] = { Items: [task(6, { Descript: "Ask about the night guard" })], Next: null };
  press(box);
  await screen.findByText("Copy the new insurance card: done");
  await waitFor(() => expect(within(toDo).getAllByRole("checkbox")).toHaveLength(1));
  expect(document.activeElement).toBe(within(toDo).getByRole("checkbox"));
  answers["/tasks/6/Done"] = { TaskNum: 6, TaskStatus: "Done", NextTaskNum: null };
  answers["/tasks"] = { Items: [], Next: null };
  press(within(toDo).getByRole("checkbox"));
  await waitFor(() => expect(within(toDo).queryByRole("checkbox")).toBeNull());
  expect(document.activeElement).toBe(within(toDo).getByRole("button", { name: "Add task" }));
});

test("a new patient: each card says that it is empty, with the button that begins it", async () => {
  answers["/patients/912/AppointmentsShown"] = visitsAnswer([visit(7, { AptStatus: "Planned", AptDateTime: null })], {
    Family: [member(912, "Ines")],
  });
  answers["/accountmodules/912"] = accountAnswer([], { Balances: [{ PatNum: 912, Balance: 0 }], InsEstimates: [] });
  answers["/patplans/Summary"] = insuranceAnswer();
  answers["/commlogs"] = { Items: [], Next: null };
  answers["/forms/due"] = formsAnswer();
  answers["/tasks"] = { Items: [], Next: null };
  await open();
  await screen.findByText("No visit is scheduled.");
  screen.getByText("Waiting for a time: 1 planned");
  screen.getByRole("button", { name: "Schedule a visit" });
  await screen.findByText("No insurance is entered.");
  screen.getByRole("button", { name: "Add insurance" });
  await screen.findByText("Nothing in the last 12 months.");
  await screen.findByText("Nothing to do.");
  screen.getByText("Nobody else in this family.");
  expect(screen.queryByText(/together/)).toBeNull();
  await expectNoAxeFaults();
  press(screen.getByRole("button", { name: "Add family member" }));
  await waitFor(() => expect(location.pathname).toBe("/patients/912/family"));
});

test("what somebody may not see says which permission it needs, and the rest shows", async () => {
  granted = ["FamilyModule"];
  answers["/familymodules/912"] = { PatNum: 912, DiscountPlanSub: null, DiscountPlan: null };
  await open();
  const balance = await card("Balance");
  await within(balance).findByText('Not shown to you. You need the permission "Account Module".');
  expect(within(balance).queryByRole("button")).toBeNull();
  const visits = await card("Next visit");
  await within(visits).findByText('Status: You need the permission "Appointments Module" or "Chart Module".');
  const activity = await card("Recent activity");
  within(activity).getByText(
    'Treatment, claims, payments, e-mails and forms: You need the permission "Account Module".',
  );
  await expectNoAxeFaults();
});

test("Add insurance without the Family Module names that permission, and asks for nothing of the family", async () => {
  granted = ["AccountModule"];
  answers["/patplans/Summary"] = insuranceAnswer();
  await open();
  press(await screen.findByRole("button", { name: "Add insurance" }));
  expect(await screen.findByText('You need the permission "Family Module".')).toBeTruthy();
  expect(asked.map(({ path }) => path)).not.toContain("/familymodules/912");
  await expectNoAxeFaults();
});

test("without the permission for a payment its button says so", async () => {
  granted = everything.filter((one) => one !== "PaymentCreate");
  await open();
  const button = await screen.findByRole("button", { name: "Take payment" });
  expect(button.getAttribute("aria-disabled")).toBe("true");
  expect(button.parentElement?.textContent).toContain('You need the permission "Payment Create".');
});

test("a card that fails can be read again, and the others show", async () => {
  answers["/accountmodules/912"] = 500;
  await open();
  const balance = await card("Balance");
  const again = await within(balance).findByRole("button", { name: "Retry" });
  await within(await card("Insurance")).findByText("Met");
  await expectNoAxeFaults();
  // A part that wasn't read is no "nothing".
  const activity = await card("Recent activity");
  fireEvent.click(within(activity).getByRole("radio", { name: "Money" }));
  within(activity).getByText(/^Treatment, claims, payments, e-mails and forms: /);
  expect(within(activity).queryByText(/^Nothing/)).toBeNull();
  answers["/accountmodules/912"] = accountAnswer([]);
  act(() => press(again));
  await within(balance).findByText("$212.40");
});

test("without Account Module and Family Module nobody is shown, and both are named", async () => {
  granted = ["AppointmentsModule"];
  await open();
  await screen.findByText('You need the permission "Account Module" or "Family Module".');
  expect(screen.queryByRole("region", { name: "Next visit" })).toBeNull();
  expect(asked.map(({ path }) => path)).not.toContain("/patients/912/AppointmentsShown");
  await expectNoAxeFaults();
});

test("where the practice hides insurance there is no such card", async () => {
  answers["/referencedata"] = listsAnswer({ EasyHideInsurance: "1" });
  await open();
  await within(await card("Balance")).findByText("$212.40");
  expect(screen.queryByRole("region", { name: "Insurance" })).toBeNull();
});
