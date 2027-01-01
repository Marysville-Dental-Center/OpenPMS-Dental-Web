// SPDX-License-Identifier: AGPL-3.0-or-later
// The Setup Wizard: what is missing where, and going through its steps.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import { openAt } from "./testing";
import { type Seen, type Step, stateOf, stepsOf, unfinished } from "./wizard/steps";

giveSizes();

const known = (rows: object): Seen["known"] =>
  ({
    Providers: [],
    Clinics: [],
    Operatories: [],
    FeeScheds: [],
    Prefs: [],
    Defs: [{ DefNum: 9, Category: "ProviderSpecialties", ItemName: "Assistant" }],
    ...rows,
  }) as unknown as Seen["known"];
const seen = (rows: object, more: Partial<Seen> = {}): Seen => ({
  known: known(rows),
  employees: [],
  empty: null,
  ...more,
});
const step = (name: Step["name"]): Step => ({ name, key: "", about: "" });
const whole = { ProvNum: 1, Abbr: "DE", FName: "Ada", LName: "Example", Suffix: "DMD", NationalProvID: "0000000000" };

test("clinics are a step only where the practice uses them", () => {
  const names = (value: string) =>
    stepsOf(known({ Prefs: [{ PrefName: "EasyNoClinics", ValueString: value }] })).map(({ name }) => name);
  expect(names("0")).toContain("Clinics");
  expect(names("1")).not.toContain("Clinics");
  expect(names("1")[0]).toBe("Basic Features");
});

test("providers: a dentist needs more than a hygienist, and an assistant nothing", () => {
  const state = (...Providers: object[]) => stateOf(step("Providers"), seen({ Providers }));
  expect(state()).toMatchObject({ status: "Needs Input", text: "There are none yet" });
  expect(state(whole)).toMatchObject({ status: "OK", text: "1 providers" });
  expect(state({ ...whole, Suffix: "", NationalProvID: "" })?.text).toBe("DE: Suffix, NPI");
  expect(state({ ...whole, Suffix: "", NationalProvID: "", IsSecondary: true })?.status).toBe("OK");
  expect(state({ ...whole, LName: "", Specialty: 9 })?.status).toBe("OK");
  expect(state({ ...whole, IsHidden: true })?.status).toBe("Needs Input");
  const left = (...Providers: object[]) => unfinished(step("Providers"), seen({ Providers }));
  expect(left(whole)).toEqual([]);
  expect(left({ ...whole, FName: "default" })).toEqual([expect.stringMatching(/^You have no valid providers/)]);
  expect(left(whole, { ...whole, Abbr: "D2", FName: "Default" })).toEqual(["D2: First Name"]);
});

test("the others: what the list says, and what has to be there before one goes on", () => {
  const fees = { FeeScheds: [{ FeeSchedNum: 1, Description: "Office fees" }] };
  expect(stateOf(step("Fee Schedules"), seen(fees, { empty: undefined }))).toBeNull();
  expect(stateOf(step("Fee Schedules"), seen(fees, { empty: "Office fees" }))?.text).toBe("Office fees has no fees");
  expect(stateOf(step("Fee Schedules"), seen(fees))?.status).toBe("OK");
  expect(stateOf(step("Employees"), seen({}, { employees: null }))).toBeNull();
  expect(unfinished(step("Employees"), seen({}, { employees: [{ LName: "Demo", FName: "" }] }))).toEqual([
    "Demo: First Name",
  ]);
  const Clinics = [{ ClinicNum: 1, Abbr: "MS", Description: "Made-up", Phone: "5550100100", Address: "1 Example St" }];
  expect(stateOf(step("Clinics"), seen({ Clinics }))?.status).toBe("OK");
  expect(unfinished(step("Clinics"), seen({ Clinics }))).toEqual(["MS: City, State, ZIP"]);
  const practice = (phone: string, FeeSched: number) =>
    unfinished(
      step("Practice Info"),
      seen({
        Providers: [{ ...whole, FeeSched }],
        Prefs: [
          { PrefName: "PracticePhone", ValueString: phone },
          { PrefName: "PracticeFax", ValueString: "5550100101" },
          { PrefName: "PracticeDefaultProv", ValueString: "1" },
        ],
      }),
    );
  expect(practice("5550100100", 3)).toEqual([]);
  expect(practice("555", 0)).toHaveLength(2);
});

const has = ["SetupWizard", "Setup", "ProviderEdit", "DefEdit"];
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

test("the list, and a way through the steps", async () => {
  openAt("/setup/wizard", { has });
  const table = await screen.findByRole("table");
  within(table).getByRole("rowheader", { name: "Operatories" });
  await expectNoAxeFaults();
  press("Set Up All");
  await screen.findByRole("heading", { name: "Basic Features Setup" });
  expect(screen.getByRole("button", { name: "Back" }).getAttribute("aria-disabled")).toBe("true");
  press("Next");
  await screen.findByRole("heading", { name: "Providers Setup" });
  await expectNoAxeFaults();
  press("Skip");
  await screen.findByRole("heading", { name: "Employees Setup" });
  const steps = within(screen.getByRole("navigation", { name: "Steps of the wizard" }));
  fireEvent.click(steps.getByRole("button", { name: /Definitions/ }));
  expect((await screen.findByRole("link", { name: "Billing Types" })).getAttribute("href")).toBe(
    "/setup/definitions/billing-types",
  );
  press("Finish");
  await screen.findByRole("button", { name: "Set Up All" });
});

test("a step says what is missing, and Skip goes on", async () => {
  openAt("/setup/wizard?step=operatories", {
    has,
    lists: { Operatories: [{ OperatoryNum: 99, OpName: "", Abbrev: "" }] },
  });
  await screen.findByRole("heading", { name: "Operatories Setup" });
  press("Next");
  await screen.findByText("One without a name: Name, Abbreviation");
  press("Skip");
  await screen.findByRole("heading", { name: "Practice Info Setup" });
});

test("without the permission there is the list only", async () => {
  openAt("/setup/wizard?step=operatories", { has: [] });
  await screen.findByRole("table");
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Set Up All" }).getAttribute("aria-disabled")).toBe("true"),
  );
});
