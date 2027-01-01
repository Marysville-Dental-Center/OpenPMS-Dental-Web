// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { ApiError } from "../../api/client";
import type { Schemas } from "../../api/types";
import { named } from "../../app/recordNames";
import { jobForm, saysSomething, settingsForm, trimmed } from "./schemas";
import { countsText, faultsOf, practiceText, triggerText, willBeSetByPractice, word } from "./words";

test("a run's counts and states in words", () => {
  expect(countsText({ Sent: 1018, Failed: 2 } as Schemas["WorkflowRunCounts"])).toBe("1,018 sent, 2 failed");
  expect(countsText({} as Schemas["WorkflowRunCounts"])).toBe("nothing");
  expect(word("PartlySucceeded")).toBe("Partly succeeded");
  expect(word("Cancelled")).toBe("Canceled");
});

test("when a job runs", () => {
  const schedule = (Schedule: object) => triggerText({ Kind: "Schedule", Schedule } as Schemas["WorkflowTrigger"]);
  expect(schedule({ Kind: "Daily", Times: ["09:00", "17:30"] })).toBe("Daily at 9:00 AM and 5:30 PM");
  expect(schedule({ Kind: "Weekly", Times: ["09:00"], DaysOfWeek: ["Monday"] })).toBe("Weekly on Monday at 9:00 AM");
  expect(schedule({ Kind: "Interval", Every: "00:15:00", WindowStart: "08:00", WindowEnd: "18:00" })).toBe(
    "Every 00:15:00, 8:00 AM to 6:00 PM",
  );
  expect(triggerText({ Kind: "Manual" })).toBe("Only with Run now");
  expect(practiceText("InsuranceCheck", { Kind: "Schedule" })).toMatch(/^No time is set/);
});

test("a job whose times are the practice's has no trigger in its form", () => {
  const type = { JobType: "A", Triggers: ["Schedule"], SettingsSchema: {} } as unknown as Schemas["WorkflowJobType"];
  const how = { hasClinics: false, isAdmin: false, areSettingsFixed: false, hasOwnTrigger: false };
  const { schema, value } = jobForm(type, { Name: "A", Trigger: { Kind: "Schedule" }, Settings: {} }, how);
  expect(Object.keys(schema.properties as object)).toEqual(["Name", "Description", "StartAt", "ActsAsUserNum"]);
  expect(value).toEqual({ Name: "A" });
  expect(willBeSetByPractice("RecallSync", [], new Set(["RecallSync"]))).toBe(true);
  expect(willBeSetByPractice("RecallReminder", [], new Set(["RecallSync"]))).toBe(false);
});

test("a trigger keeps only what belongs to how it starts and repeats", () => {
  const Schedule = { Kind: "Daily", Every: "01:00:00", Times: ["09:00"], DaysOfMonth: [1] };
  expect(trimmed({ Kind: "Schedule", Schedule, EventTypes: ["a"] })).toEqual({
    Kind: "Schedule",
    Schedule: { Kind: "Daily", Times: ["09:00"] },
  });
  expect(trimmed({ Kind: "Manual", Schedule })).toEqual({ Kind: "Manual" });
  expect(saysSomething(["Settings", "Every"], "Manual", undefined)).toBe(true);
});

test("settings of the catalog: their groups, and who may change them", () => {
  const entry = (Key: string, Group: string, more: object) =>
    ({
      Key,
      Group,
      Label: Key,
      Order: 1,
      Kind: "Setting",
      Type: "Integer",
      Default: 1,
      ...more,
    }) as Schemas["SystemSetting"];
  const groups = settingsForm(
    [entry("A.B", "One", { Permission: "X" }), entry("C", "Two", {}), entry("D", "Two", { Kind: "Constant" })],
    { "A.B": 5, C: 1 },
    () => false,
  );
  expect(groups.map(({ title, value }) => [title, value])).toEqual([
    ["One", { A_B: 5 }],
    ["Two", { C: 1 }],
  ]);
  expect(groups[0]?.schema).toMatchObject({ properties: { A_B: { readOnly: true } } });
});

test("a setting whose value somebody may not read isn't shown, and not as its default either", () => {
  const entry = (Key: string, more: object) =>
    ({ Key, Group: "One", Label: Key, Order: 1, Kind: "Setting", Type: "Text", Default: "none", ...more }) as Entry;
  type Entry = Schemas["SystemSetting"];
  const groups = (may: boolean) =>
    settingsForm(
      [entry("A", {}), entry("B", {}), entry("C", { Kind: "Derived", ReadPermission: "X", Value: "read" })],
      { A: "stored" },
      () => may,
    ).map(({ value }) => value);
  expect(groups(false)).toEqual([{ A: "stored" }]);
  expect(groups(true)).toEqual([{ A: "stored", C: "read" }]);
});

test("the server's faults go to their fields", () => {
  const error = new ApiError(
    {
      type: "about:blank",
      title: "No",
      status: 400,
      code: "invalid",
      errors: [
        { field: "Settings.Steps[1].TemplateNum", code: "x", message: "No such template." },
        { field: "Other", code: "x", message: "Odd." },
      ],
    } as ConstructorParameters<typeof ApiError>[0],
    "",
  );
  expect(faultsOf(error, ["Name", "Settings.Steps"])).toEqual({
    byKey: { "Settings.Steps": "Settings.Steps[1].TemplateNum: No such template." },
    rest: ["Other: Odd."],
  });
});

test("a record in a text gets its name, and only that record", () => {
  const references = [
    { Kind: "Claim", Num: 12, Text: "claim 12", Name: "$& of Sample" },
  ] as Schemas["RecordReference"][];
  expect(named("claim 12 and claim 123", references)).toBe("$& of Sample and claim 123");
});
