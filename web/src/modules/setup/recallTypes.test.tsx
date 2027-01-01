// SPDX-License-Identifier: AGPL-3.0-or-later
// Recall types: what a special one means for the preferences, the intervals, and the panel against the made-up settings.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import type { Code } from "./codes";
import {
  bodyOf,
  type Draft,
  faultOf,
  holderOf,
  intervalText,
  prefChanges,
  progressText,
  specialFault,
  specialOf,
} from "./recallType";
import { openAt } from "./testing";

giveSizes();

const prefs: Record<string, string> = {
  RecallTypeSpecialProphy: "91",
  RecallTypeSpecialChildProphy: "92",
  RecallTypeSpecialPerio: "0",
  RecallAgeAdult: "13",
};
const pref = (name: string) => prefs[name] ?? "";
const draft: Draft = {
  Description: "Prophy",
  special: "Prophy",
  years: "0",
  months: "6",
  weeks: "",
  days: "1",
  TimePattern: "/X",
  AppendToSpecial: false,
  procedures: ["EX004"],
  triggers: ["EX004"],
  blockouts: [],
  adultAge: "13",
};
const code = (CodeNum: number, ProcCode: string, Descript: string) =>
  ({ CodeNum, ProcCode, Descript, LaymanTerm: "" }) as Code;
const lists = { ProcedureCodes: [code(4, "EX004", "Sample cleaning"), code(12, "EX012", "Sample exam")] };
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const panel = () => within(screen.getByRole("complementary"));

test("a special type stands in the preferences", () => {
  expect([specialOf(pref, 91), specialOf(pref, 93), specialOf(pref, 0)]).toEqual(["Prophy", "None", "None"]);
  expect(holderOf(pref, "ChildProphy")).toBe(92);
  expect(prefChanges(pref, 91, draft)).toEqual([]);
  // One that becomes another gives back what it was.
  expect(prefChanges(pref, 91, { special: "Perio", adultAge: "13" })).toEqual([
    { PrefName: "RecallTypeSpecialProphy", ValueString: "0", ValueOld: "91" },
    { PrefName: "RecallTypeSpecialPerio", ValueString: "91", ValueOld: "0" },
  ]);
  expect(prefChanges(pref, 92, { special: "ChildProphy", adultAge: "12" })).toEqual([
    { PrefName: "RecallAgeAdult", ValueString: "12", ValueOld: "13" },
  ]);
  expect(specialFault("Perio", { special: "Prophy", count: 214 }, 0)).toMatch(/using this recall type: 214/);
  expect(specialFault("Prophy", { special: "None", count: 0 }, 3)).toMatch(/using the other recall type: 3/);
  expect(specialFault("Perio", { special: "None", count: 0 }, 0)).toBeNull();
});

test("the interval, and what is refused", () => {
  expect(intervalText({ Years: 1, Months: 6, Days: 1 })).toBe("1y6m1d");
  expect(bodyOf(draft)).toMatchObject({
    DefaultInterval: { Years: 0, Months: 6, Weeks: 0, Days: 1 },
    Procedures: "EX004",
  });
  expect(bodyOf({ ...draft, special: "ChildProphy" })).not.toHaveProperty("DefaultInterval");
  expect(faultOf(draft)).toBeNull();
  expect(faultOf({ ...draft, Description: "" })).toBe("Description cannot be blank.");
  expect(faultOf({ ...draft, months: "six" })).toMatch(/data entry/);
});

test("the sync in words", () => {
  const counts = { PatientsTotal: 1200, PatientsDone: 300, RecallsAdded: 4, RecallsChanged: 31, PatientsFailed: 0 };
  expect(progressText(undefined)).toMatch(/^Forces/);
  expect(progressText({ State: "Running", ...counts })).toBe("300 of 1,200 patients. 4 recalls added, 31 changed.");
  expect(progressText({ State: "Succeeded", ...counts })).toBe(
    "The last Recall Sync is done: 4 recalls added, 31 changed.",
  );
});

test("an interval is changed, and the patients' too", async () => {
  const { last } = openAt("/setup/appointments/recall-types", { lists });
  await screen.findByRole("table", { name: "Recall Types" });
  expect(screen.getByText("6m1d")).toBeTruthy();
  await expectNoAxeFaults();
  press("Prophy");
  await screen.findByRole("heading", { name: "Edit Recall Type" });
  await screen.findByRole("button", { name: "Delete 214 recalls" });
  fireEvent.change(panel().getByLabelText("Months"), { target: { value: "4" } });
  await expectNoAxeFaults();
  press("Save");
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Reset them" }));
  await screen.findByText("12 recalls have the new interval.");
  expect(last("PUT /api/v1/recalltypes/{}")?.body).toEqual({
    DefaultInterval: { Years: 0, Months: 4, Weeks: 0, Days: 1 },
  });
  expect(last("POST /api/v1/recalltypes/{}/ApplyInterval")?.body).toMatchObject({ IntervalBefore: { Months: 6 } });
  // Now the recalls don't fit any more.
  await screen.findByText(/should be synchronized/);
  press("Sync");
  const question = within(await screen.findByRole("dialog"));
  question.getByText(/not a due date that somebody entered by hand\. How many change can't be told before/);
  fireEvent.click(question.getByRole("button", { name: "Synchronize" }));
  await screen.findByText(/4 recalls added, 31 changed/);
});

test("a sync is followed to its end, also when the server says the same again and again", async () => {
  const { routes, asked } = openAt("/setup/appointments/recall-types", { lists });
  const counts = { PatientsTotal: 1200, PatientsDone: 0, RecallsAdded: 0, RecallsChanged: 0, PatientsFailed: 0 };
  const look = "GET /api/v1/recalls/SynchAll";
  let looks = 0;
  routes["POST /api/v1/recalls/SynchAll"] = () => {
    routes[look] = () => {
      looks += 1;
      // The third look goes wrong: that is no end either.
      if (looks === 3) throw Object.assign(new Error("Away"), { status: 503, code: "unavailable" });
      return looks < 5
        ? { State: "Running", ...counts }
        : { State: "Succeeded", ...counts, PatientsDone: 1200, RecallsAdded: 133, RecallsChanged: 333 };
    };
    return { State: "Queued", ...counts };
  };
  await screen.findByText(/^Forces/);
  press("Sync");
  expect(asked.some(({ name }) => name === "POST /api/v1/recalls/SynchAll")).toBe(false);
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Synchronize" }));
  await screen.findByText("0 of 1,200 patients. 0 recalls added, 0 changed.");
  await screen.findByText("The last Recall Sync is done: 133 recalls added, 333 changed.", {}, { timeout: 15_000 });
  expect(screen.getByRole("button", { name: "Sync" }).getAttribute("aria-disabled")).not.toBe("true");
  // It has ended, so nobody asks any more.
  const count = asked.filter(({ name }) => name === look).length;
  await new Promise((done) => setTimeout(done, 2_000));
  expect(asked.filter(({ name }) => name === look)).toHaveLength(count);
});

test("a new one becomes Perio, with its triggers", async () => {
  const { last } = openAt("/setup/appointments/recall-types", { lists });
  await screen.findByRole("table", { name: "Recall Types" });
  press("Add");
  await screen.findByRole("heading", { name: "New Recall Type" });
  fireEvent.change(panel().getByLabelText(/^Description/), { target: { value: "Perio" } });
  fireEvent.change(panel().getByLabelText("Special Type"), { target: { value: "3" } });
  fireEvent.change(panel().getByLabelText("Add to Triggers"), { target: { value: "EX004" } });
  fireEvent.keyDown(panel().getByLabelText("Add to Triggers"), { key: "Enter" });
  press("Save");
  await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
  expect(last("POST /api/v1/recalltypes")?.body).toMatchObject({ Description: "Perio" });
  expect(last("POST /api/v1/recalltypes/{}/Triggers")?.body).toEqual({ CodeNums: [4] });
  expect(last("POST /api/v1/preferences/Save")?.body?.Items).toMatchObject([{ PrefName: "RecallTypeSpecialPerio" }]);
  await waitFor(() => expect(screen.getAllByText("Perio")).toHaveLength(2));
});

test("what patients have can't become something else", async () => {
  openAt("/setup/appointments/recall-types", { lists });
  await screen.findByRole("table", { name: "Recall Types" });
  press("Night guard check");
  await screen.findByRole("heading", { name: "Edit Recall Type" });
  await screen.findByRole("button", { name: "Delete 3 recalls" });
  fireEvent.change(panel().getByLabelText("Special Type"), { target: { value: "3" } });
  press("Save");
  await panel().findByText(/Cannot change Special Type\. Patients using this recall type: 3/);
});
