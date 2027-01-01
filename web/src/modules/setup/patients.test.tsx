// SPDX-License-Identifier: AGPL-3.0-or-later
// Setup of patients: what the rules say, and the pages against the made-up ones.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import type { ListRows } from "../../app/lists";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import {
  availableFields,
  conditionDraft,
  conditionFault,
  conditionsFor,
  conditionsTo,
  fieldBody,
  fieldFault,
  groupsOf,
  type Link,
  linksWith,
  mergeFault,
  type Uses,
  wordsOf,
} from "./patients/rules";
import { openAt } from "./testing";

giveSizes();

const item = (key: number, Name: string, Abbreviation = "") => ({ key, Name, Abbreviation, IsHidden: false });
const list = {
  FieldName: "School",
  FieldType: "PickList" as const,
  IsHidden: false,
  items: [item(1, "A"), item(-1, "B")],
};

test("a field has a name of its own, and a pick list its items", () => {
  const fault = (more: object) => fieldFault({ ...list, ...more }, [{ FieldName: "Likes" }]);
  expect(fault({})).toBeNull();
  expect(fault({ FieldName: "likes" })).toMatch(/currently being used/);
  expect(fault({ items: [] })).toMatch(/cannot be blank/);
  expect(fault({ FieldType: "Text", items: [] })).toBeNull();
  expect(fault({ items: [item(1, "A"), item(2, "A")] })).toMatch(/name already exists/);
  expect(fault({ items: [item(1, "A", "x"), item(2, "B", "x")] })).toMatch(/abbreviation already exists/);
  expect(fieldBody(list, 5)).toMatchObject({
    PatFieldDefNum: 5,
    PickItems: [
      { PatFieldPickItemNum: 1, Name: "A", ItemOrder: 0 },
      { Name: "B", ItemOrder: 1 },
    ],
  });
  expect(fieldBody(list, null).PickItems[1]).not.toHaveProperty("PatFieldPickItemNum");
  expect(mergeFault(list.items, list.items.slice(0, 1))).toMatch(/save this field first/);
  expect(mergeFault(list.items.slice(0, 1), list.items)).toMatch(/exactly 2/);
});

test("a link hides a field at one place", () => {
  const links = [
    { FieldDefLinkNum: 1, FieldDefNum: 7, FieldLocation: "Account", FieldDefType: "Patient" },
  ] as readonly Link[];
  expect(linksWith(links, 7, "Account", true)).toEqual([]);
  expect(linksWith(links, 7, "Chart", false)).toHaveLength(2);
  expect(linksWith(links, 7, "AppointmentEdit", false)[1]).toMatchObject({ FieldDefType: "Appointment" });
});

const uses: Uses = {
  hospitals: false,
  trophy: false,
  clinics: false,
  ehr: false,
  medicaid: true,
  publicHealth: false,
  isCanada: false,
  languages: [],
};

test("fields that the practice doesn't use aren't offered", () => {
  const fields = availableFields("PatientInfo", uses, [
    { RequiredFieldNum: 1, FieldType: "PatientInfo", FieldName: "Address" },
  ]);
  expect(fields).not.toContain("Address");
  expect(fields).not.toContain("Ward");
  expect(fields).toContain("MedicaidID");
  expect(availableFields("PatientInfo", { ...uses, hospitals: true }, [])).toContain("Ward");
  expect(conditionsFor(uses, ["Gender"])).not.toContain("Gender");
  expect(conditionsFor(uses, [])).not.toContain("Language");
  expect([wordsOf("MedicaidID"), wordsOf("Address2"), wordsOf("TextOK")]).toEqual([
    "Medicaid ID",
    "Address 2",
    "Text OK",
  ]);
});

test("conditions in words, and back", () => {
  const rows = [
    ["Birthdate", "GreaterThan", "18", "And"],
    ["Birthdate", "LessThan", "26", "And"],
    ["Gender", "NotEquals", "Male", "None"],
    ["Gender", "NotEquals", "Other", "None"],
  ].map(([ConditionType, Operator, ConditionValue, ConditionRelationship]) => ({
    ConditionType,
    Operator,
    ConditionValue,
    ConditionRelationship,
  })) as unknown as ListRows["RequiredFieldConditions"][];
  const [age, gender] = groupsOf(rows, (_, value) => value);
  expect(age).toMatchObject({ relation: "Is", value: "Greater than 18 and less than 26" });
  expect(gender).toMatchObject({ relation: "Is not", value: "Male or Other" });
  const draft = conditionDraft(age ?? null);
  expect(conditionFault(draft)).toBeNull();
  expect(conditionsTo(draft)).toHaveLength(2);
  expect(conditionFault({ ...draft, join: null })).toMatch(/'And' or 'Or'/);
  expect(conditionFault({ ...draft, value1: "x" })).toMatch(/integer/);
  expect(conditionFault({ ...draft, name: "AdmitDate", value1: "2/30/2027" })).toMatch(/valid date/);
  expect(conditionFault({ ...draft, name: "AdmitDate", value1: "2/28/2027", value2: "" })).toBeNull();
  expect(conditionsTo({ ...draft, value2: "" })).toEqual([
    { Operator: "GreaterThan", ConditionValue: "18", ConditionRelationship: "None" },
  ]);
  expect(conditionFault({ ...conditionDraft(gender ?? null), values: [] })).toMatch(/condition value/);
  expect(conditionsTo(conditionDraft(gender ?? null))).toEqual([
    { Operator: "NotEquals", ConditionValue: "Male" },
    { Operator: "NotEquals", ConditionValue: "Other" },
  ]);
});

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

test("a pick list: a new item, and two that are merged", async () => {
  const { last } = openAt("/setup/patients/patient-field-defs");
  fireEvent.click(await screen.findByRole("button", { name: "School" }));
  fireEvent.click(await screen.findByRole("button", { name: "Add an item" }));
  fireEvent.change(screen.getByLabelText("Name of new item 1"), { target: { value: "New School" } });
  await expectNoAxeFaults();
  press("Save");
  await waitFor(() => expect(last("POST /api/v1/patfielddefs/Save")?.body).toMatchObject({ PatFieldDefNum: 6001 }));
  const body = last("POST /api/v1/patfielddefs/Save")?.body as { PickItems: { Name: string }[] } | undefined;
  expect(body?.PickItems.map(({ Name }) => Name)).toEqual([
    "Sample School",
    "Example School",
    "Trial Academy",
    "New School",
  ]);
  await waitFor(() => expect(screen.queryByText("Edit Patient Field Def")).toBeNull());
  press("School");
  fireEvent.click(await screen.findByLabelText("Select Sample School"));
  fireEvent.click(screen.getByLabelText("Select Example School"));
  press("Merge the selected two");
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Merge" }));
  await screen.findByLabelText("Name of Sample School/Example School");
});

test("a field is hidden at one place", async () => {
  const { last } = openAt("/setup/patients/field-display");
  fireEvent.click(await screen.findByRole("switch", { name: "Shows: School" }));
  await expectNoAxeFaults();
  await waitFor(() =>
    expect(last("PUT /api/v1/fielddeflinks")?.body).toMatchObject({
      Items: [{ FieldDefLinkNum: 6081 }, { FieldDefNum: 6001, FieldLocation: "Family", FieldDefType: "Patient" }],
    }),
  );
});

test("required fields: one more, and a condition for another", async () => {
  const { last } = openAt("/setup/patients/required-fields");
  fireEvent.click(await screen.findByRole("button", { name: "City" }));
  await waitFor(() =>
    expect(last("POST /api/v1/requiredfields/Add")?.body).toEqual({ FieldType: "PatientInfo", FieldNames: ["City"] }),
  );
  press(/^Medicaid State with conditions/);
  await screen.findByText("Greater than 18 and less than 26");
  await expectNoAxeFaults();
  press("Add a condition");
  const type = await screen.findByLabelText<HTMLSelectElement>("Condition Type");
  const at = [...type.options].find(({ text }) => text === "Medicaid ID")?.value;
  fireEvent.change(type, { target: { value: at } });
  press("Save");
  await screen.findByText("Please select 'Is' or 'Is not'.");
  fireEvent.change(screen.getByLabelText("It"), { target: { value: "0" } });
  fireEvent.click(screen.getByLabelText("One of these"));
  fireEvent.click(await screen.findByRole("option", { name: "Blank" }));
  press("Save");
  await waitFor(() =>
    expect(last("PUT /api/v1/requiredfields/{}/Conditions/MedicaidID")?.body).toEqual({
      Items: [{ Operator: "Equals", ConditionValue: "Blank" }],
    }),
  );
});
