// SPDX-License-Identifier: AGPL-3.0-or-later
// Setup > Manage: what its rows can't be saved with, and the pages against the made-up ones.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults } from "../../ui/testing";
import type { Code } from "./codes";
import {
  actionsFor,
  automationFault,
  comparisonsFor,
  conditionFault,
  conditionWith,
  type Draft,
  fieldsFor,
} from "./manage/automation";
import { openAt } from "./testing";

const codes = [{ ProcCode: "EX001", Descript: "Example", LaymanTerm: "" }] as Code[];
const draft = (more: Partial<Draft>): Draft => ({
  Description: "A",
  Autotrigger: "ApptBreak",
  ProcCodes: "",
  AutoAction: "PatRestrictApptSchedTrue",
  SheetDefNum: null,
  CommType: null,
  MessageContent: "",
  AppointmentTypeNum: null,
  PatStatus: "Patient",
  conditions: [],
  ...more,
});

test("an automation needs what its trigger and its action take", () => {
  const fault = (more: Partial<Draft>) => automationFault(draft(more), codes);
  expect(fault({})).toBeNull();
  expect(fault({ Description: " " })).toMatch(/not allowed to be blank/);
  expect(actionsFor("ApptBreak")).not.toContain("SetApptType");
  expect(actionsFor("ApptCreate")).toContain("SetApptType");
  expect(actionsFor("RxCreate")).toContain("PrintRxInstruction");
  expect(fault({ AutoAction: "SetApptASAP" })).toMatch(/Action/);
  expect(fault({ Autotrigger: "ProcSchedule" })).toMatch(/enter valid procedure/);
  expect(fault({ Autotrigger: "ProcSchedule", ProcCodes: "EX001,EX9" })).toMatch(/not valid: EX9/);
  expect(fault({ AutoAction: "PopUp" })).toMatch(/message/);
  expect(fault({ AutoAction: "CreateCommlog" })).toMatch(/commlog type/);
  expect(fault({ AutoAction: "ShowConsentForm" })).toMatch(/sheet definition/);
  expect(fault({ conditions: [conditionWith(null, "CarriersMatch")] })).toMatch(
    /"Carriers Match" only works with the DoNotBillInsuranceCheck trigger/,
  );
});

test("a condition compares with what its field can be", () => {
  const fault = (field: Parameters<typeof conditionWith>[1], CompareString: string, more = {}) =>
    conditionFault({ ...conditionWith(null, field), CompareString, ...more }, codes);
  expect(fieldsFor("ApptBreak")).not.toContain("PatientProcedureClinicMismatch");
  expect(fieldsFor("ApptBreak", "CarriersMatch")).toContain("CarriersMatch");
  expect(comparisonsFor("InsuranceNotEffective")).toEqual([]);
  expect(comparisonsFor("Problem")).toHaveLength(2);
  expect(fault("InsuranceNotEffective", "")).toBeNull();
  expect(fault("Age", "17", { Comparison: "GreaterThan" })).toBeNull();
  expect(fault("Age", "old")).toMatch(/does not make sense/);
  expect(fault("Problem", "x", { Comparison: "LessThan" })).toMatch(/does not make sense/);
  expect(fault("Gender", "m")).toBeNull();
  expect(fault("Gender", "x")).toMatch(/M or F/);
  expect(fault("ClaimContainsProcCode", "EX9")).toMatch(/not valid/);
  expect(fault("CarriersMatch", "")).toMatch(/pick a carrier/);
});

test("an automation is saved with its conditions", async () => {
  const { last } = openAt("/setup/manage/automation", { has: ["Setup"] });
  fireEvent.click(await screen.findByRole("button", { name: "Missed, adults" }));
  const find = () => screen.findByRole("complementary", { name: /Edit Automation/ });
  await waitFor(async () => within(await find()).getByRole("group", { name: "Age" }));
  const panel = await find();
  const age = await within(panel).findByRole("group", { name: "Age" });
  await expectNoAxeFaults();
  fireEvent.change(within(age).getByLabelText("Text"), { target: { value: "18" } });
  fireEvent.click(within(panel).getByRole("button", { name: "Add a condition" }));
  fireEvent.click(within(panel).getByRole("button", { name: "Save" }));
  expect((await within(panel).findByRole("alert")).textContent).toMatch(/Problem: Text not allowed to be blank/);
  const problem = within(panel).getByRole("group", { name: "Problem" });
  fireEvent.change(within(problem).getByLabelText("Text"), { target: { value: "Made-up diabetes" } });
  fireEvent.click(within(panel).getByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect(last("POST /api/v1/automations/Save")?.body).toMatchObject({
      AutomationNum: 8301,
      Autotrigger: "ApptBreak",
      Conditions: [
        { AutomationConditionNum: 8401, CompareField: "Age", Comparison: "GreaterThan", CompareString: "18" },
        { CompareField: "Problem", Comparison: "Equals", CompareString: "Made-up diabetes" },
      ],
    }),
  );
  expect(last("POST /api/v1/automations/Save")?.ifMatch).toBeTruthy();
});
