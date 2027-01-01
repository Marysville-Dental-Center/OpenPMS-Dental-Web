// SPDX-License-Identifier: AGPL-3.0-or-later
// The list of eForms: what a copy and a rename send, when one is due, the settings for all, and the page against the made-up ones.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import {
  changesOf,
  copyName,
  copyOf,
  dueTexts,
  holdingText,
  languagesOf,
  pagesOf,
  type Rule,
  renamed,
  settingsOf,
  spaceFault,
  type Whole,
} from "./eforms/eforms";
import { openAt } from "./testing";

giveSizes();

const made = {
  EFormDef: {
    EFormDefNum: 5,
    Description: "One",
    FormType: "Consent",
    DateTCreated: "2026-01-02",
    RevID: 4,
    MaxWidth: 600,
  },
  Fields: [
    {
      EFormFieldDefNum: 7,
      EFormDefNum: 5,
      FieldType: "TextField",
      ValueLabel: "a",
      Translations: [{ Language: "spa", Translation: "b" }],
    },
    { EFormFieldDefNum: 8, EFormDefNum: 5, FieldType: "PageBreak", Translations: [] },
    { EFormFieldDefNum: 9, EFormDefNum: 5, FieldType: "SomethingNew", New: 1, Translations: [] },
  ],
} as unknown as Whole;

test("a copy has every field with its texts in each language, also of a kind that nobody knows", () => {
  expect(copyOf(made)).toEqual({
    EFormDef: { Description: "One Copy", FormType: "Consent", MaxWidth: 600 },
    Fields: [
      { FieldType: "TextField", ValueLabel: "a", Translations: [{ Language: "spa", Translation: "b" }] },
      { FieldType: "PageBreak", Translations: [] },
      { FieldType: "SomethingNew", New: 1, Translations: [] },
    ],
  });
  expect(copyName("x".repeat(255))).toBe(`${"x".repeat(250)} Copy`);
  expect(pagesOf(made)).toBe(2);
  expect(languagesOf(made)).toEqual(["spa"]);
});

test("a rename names every field, so that none is deleted, and changes none", () => {
  expect(renamed(made, "Two")).toEqual({
    EFormDefNum: 5,
    EFormDef: { Description: "Two" },
    Fields: [{ EFormFieldDefNum: 7 }, { EFormFieldDefNum: 8 }, { EFormFieldDefNum: 9 }],
  });
});

test("when a form is due, in the words of the Windows app", () => {
  const rule = (more: object) =>
    ({ RuleNum: 1, EFormDefNum: 5, Trigger: "Patient", Frequency: "Once", ...more }) as Rule;
  const say = (...rules: readonly object[]) => dueTexts(rules.map(rule), 5, (number) => `visit ${number}`);
  expect(say({ ItemOrder: 2 }, { RuleNum: 2, ItemOrder: 1, MinAge: 18 }, { EFormDefNum: 6 })).toEqual([
    "Every patient, once, ages 18 and older",
    "Every patient, once",
  ]);
  const visits = { Trigger: "Appointment", Frequency: "EachVisit" };
  expect(say({ ...visits, AppointmentTypeNums: null, MaxAge: 17 })).toEqual([
    "Before every visit, each visit, ages up to 17",
  ]);
  expect(say({ ...visits, AppointmentTypeNums: [1, 2, 3, 4, 5], MinAge: 6, MaxAge: 6 })).toEqual([
    "Before visits of visit 1, visit 2, visit 3 and 2 more, each visit, age 6",
  ]);
  const ranges = [
    { From: "EX001", To: "EX001" },
    { From: "EX010", To: "EX020" },
  ];
  expect(say({ Trigger: "Treatment", CodeRanges: ranges, Frequency: "Interval", IntervalDays: 365 })).toEqual([
    "Planned treatment EX001, EX010 to EX020, every 365 days",
  ]);
  const plan = { Trigger: "DiscountPlan", Frequency: "Interval", IntervalDays: 0 };
  expect(say({ ...plan, DiscountPlanNums: [3, 4], JoinedSince: "2026-10-01" })).toEqual([
    "Joining one of 2 discount plans on or after 10/01/2026, once",
  ]);
  expect(say({ Trigger: "Newer", Frequency: "Newest" })).toEqual(["Newer, Newest"]);
  expect(holdingText(["FormRule", "New"])).toMatch(/a rule that makes it due, New\./);
});

test("the settings for all: on without a row, and only what was changed is sent, with what one saw", () => {
  const prefs = [
    { PrefName: "EformsSpaceBelowEachField", ValueString: "20" },
    { PrefName: "EFormImportProblemsAsOther", ValueString: "0" },
  ];
  const seen = settingsOf(prefs);
  expect(seen).toEqual({ below: "20", right: "10", allergies: true, problems: false });
  expect(changesOf(prefs, { ...seen, below: "020" })).toEqual([]);
  expect(changesOf(prefs, { below: "0", right: "10", allergies: false, problems: true })).toEqual([
    { PrefName: "EformsSpaceBelowEachField", ValueString: "0", ValueOld: "20" },
    { PrefName: "EFormImportAllergiesAsOther", ValueString: "0", ValueOld: null },
    { PrefName: "EFormImportProblemsAsOther", ValueString: "1", ValueOld: "0" },
  ]);
  expect(["0", "100"].map(spaceFault)).toEqual([null, null]);
  expect(["", "-1", "101", "1.5"].every((space) => spaceFault(space) !== null)).toBe(true);
});

const at = "/setup/forms?view=eforms";
const list = () => screen.findByRole("table", { name: "eForms" });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
/** In the panel of one form, which says what is in it once it is read. */
const openForm = async (name: string) => {
  fireEvent.click(within(await list()).getByRole("button", { name }));
  // Another one may still be open, and goes only now.
  const panel = () => within(screen.getByRole("complementary", { name: "eForm" }));
  await waitFor(() => {
    expect(panel().getByLabelText<HTMLInputElement>(/^Description/).value).toBe(name);
    panel().getByText("Max Width");
  });
};
const inPanel = (name: string | RegExp) =>
  fireEvent.click(within(screen.getByRole("complementary")).getByRole("button", { name }));
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

test("the list by name, with when each is due; the panel says what one is, and a new name is saved with every field", async () => {
  const { last } = openAt(at);
  const rows = within(await list())
    .getAllByRole("row")
    .slice(1);
  expect(rows.map((row) => within(row).getAllByRole("button")[0]?.textContent)).toEqual([
    "Made-up health questions",
    "Made-up lists",
    "Privacy notice",
    "Registration and insurance",
  ]);
  const due = "Every patient, once, ages 18 and older; Before every visit, each visit";
  expect(await screen.findByText(due)).toBeTruthy();
  await expectNoAxeFaults();
  await openForm("Registration and insurance");
  expect(screen.getByText("Default, Spanish")).toBeTruthy();
  // What holds it is said before anybody presses Delete.
  expect(screen.getByRole("button", { name: /^Delete/ }).getAttribute("aria-disabled")).toBe("true");
  await expectNoAxeFaults();
  type(/^Description/, "Made-up registration");
  inPanel("Save");
  expect(await within(await list()).findByRole("button", { name: "Made-up registration" })).toBeTruthy();
  expect(last("POST /api/v1/eformdefs/Save")).toMatchObject({
    body: {
      EFormDefNum: 751,
      EFormDef: { Description: "Made-up registration" },
      Fields: [8801, 8804, 8805, 8806, 8807, 8808, 8802, 8803, 8809].map((EFormFieldDefNum) => ({ EFormFieldDefNum })),
    },
    ifMatch: expect.any(String),
  });
});

test("a name that a colleague has changed meanwhile isn't written over", async () => {
  const { lists, routes, asked } = openAt(at);
  await openForm("Privacy notice");
  const whole = routes["GET /api/v1/eformdefs/{}/Whole"];
  routes["GET /api/v1/eformdefs/{}/Whole"] = (...given: Parameters<NonNullable<typeof whole>>) => {
    const answer = whole?.(...given) as { EFormDef: object };
    return { ...answer, EFormDef: { ...answer.EFormDef, Description: "A colleague's name" } };
  };
  type(/^Description/, "Mine");
  inPanel("Save");
  expect(await screen.findByText(/Someone else has changed this/)).toBeTruthy();
  expect(asked.some(({ name }) => name.endsWith("eformdefs/Save"))).toBe(false);
  expect(lists.EFormDefs).toHaveLength(4);
});

test("a copy, a blank one, and Delete with what the server alone knows", async () => {
  const { last } = openAt(at);
  await openForm("Made-up health questions");
  inPanel("Copy");
  expect(await within(await list()).findByRole("button", { name: "Made-up health questions Copy" })).toBeTruthy();
  expect(last("POST /api/v1/eformdefs/Save")?.body).toMatchObject({
    EFormDef: { SpaceBelowEachField: 12 },
    Fields: [{ FieldType: "CheckBox", ValueLabel: "Made-up question" }],
  });

  press("Add");
  const add = within(await screen.findByRole("complementary", { name: "Add eForm" }));
  fireEvent.click(add.getByRole("button", { name: "Save" }));
  expect(await add.findByText("A description is needed.")).toBeTruthy();
  fireEvent.change(add.getByLabelText(/^Description/), { target: { value: "A blank one" } });
  fireEvent.click(add.getByRole("button", { name: "Save" }));
  expect(await within(await list()).findByRole("button", { name: "A blank one" })).toBeTruthy();
  expect(last("POST /api/v1/eformdefs/Save")?.body).toMatchObject({ EFormDef: { MaxWidth: 450 }, Fields: [] });

  await openForm("Privacy notice");
  inPanel("Delete");
  const question = async () => within(await screen.findByRole("dialog", { name: "Delete this eForm?" }));
  fireEvent.click((await question()).getByRole("button", { name: "Delete" }));
  expect(await screen.findByText(/asked to fill on a shared device/)).toBeTruthy();
  await openForm("A blank one");
  inPanel("Delete");
  fireEvent.click((await question()).getByRole("button", { name: "Delete" }));
  await waitFor(() => expect(screen.queryByRole("button", { name: "A blank one" })).toBeNull());
});

test("the settings for all are saved together, and a colleague's newer value is said", async () => {
  const { lists, last } = openAt(at);
  const below = await screen.findByLabelText("Default space below each field");
  fireEvent.change(below, { target: { value: "200" } });
  expect(screen.getByText("A whole number from 0 to 100.")).toBeTruthy();
  fireEvent.change(below, { target: { value: "15" } });
  fireEvent.click(screen.getByLabelText(/typed allergy/));
  press("Save");
  await waitFor(() =>
    expect(last("POST /api/v1/preferences/Save")?.body).toEqual({
      Items: [
        { PrefName: "EformsSpaceBelowEachField", ValueString: "15", ValueOld: null },
        { PrefName: "EFormImportAllergiesAsOther", ValueString: "0", ValueOld: null },
      ],
    }),
  );
  await waitFor(() => expect(screen.getByLabelText<HTMLInputElement>(/typed allergy/).checked).toBe(false));

  fireEvent.change(screen.getByLabelText("Default space below each field"), { target: { value: "16" } });
  for (const row of lists.Prefs ?? [])
    if ((row as { PrefName: string }).PrefName === "EformsSpaceBelowEachField")
      Object.assign(row, { ValueString: "30" });
  press("Save");
  expect(await screen.findByText(/Press Cancel, look at it/)).toBeTruthy();
  press("Cancel");
  await waitFor(() =>
    expect(screen.getByLabelText<HTMLInputElement>("Default space below each field").value).toBe("30"),
  );
});

test("without the right one may look", async () => {
  openAt(at, { has: [] });
  await openForm("Privacy notice");
  expect(screen.getByLabelText<HTMLInputElement>(/^Description/).readOnly).toBe(true);
  expect(screen.getByLabelText<HTMLInputElement>("Default space below each field").readOnly).toBe(true);
});
