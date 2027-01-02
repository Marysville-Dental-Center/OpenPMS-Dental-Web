// SPDX-License-Identifier: AGPL-3.0-or-later
// Setup > Chart > EHR: what its rows can't be saved with, and the pages against made-up ones.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import { conditionsOf, listsOf, measured, ofProblem, textOf, withAlso } from "./ehr/conditions";
import { bodyOfResource, faultOfResource } from "./ehr/Education";
import { freshRoot, hasOwn, type Ids, idTypes, isOid, recommended, withRoot } from "./ehr/identifiers";
import { lists, makeEhr } from "./ehr/made-up/ehr.mjs";
import { bodyOfRule, faultOfRule } from "./ehr/Reminders";
import { openAt } from "./testing";

giveSizes();

function open(address: string, { has = ["Setup", "SecurityAdmin"], isMine = true, providers = [] as object[] } = {}) {
  const ehr = makeEhr({ isMine });
  const made = openAt(address, { has, lists: { ...lists, ...(providers.length > 0 && { Providers: providers }) } });
  // They are asked only once the sign-in has answered.
  for (const [name, route] of Object.entries(ehr.routes)) {
    const [method, path] = name.split(" ");
    (made.routes as Record<string, unknown>)[`${method} /api/v1${path}`] = (_: number, given: object, number: number) =>
      route(given, number);
  }
  const sent = (name: string) =>
    made.asked.filter((one) => one.name === name.replace(" /", " /api/v1/")).map(({ body }) => body);
  return { ...made, ...ehr, sent };
}
const press = (name: string | RegExp, at: Pick<typeof screen, "getByRole"> = screen) =>
  fireEvent.click(at.getByRole("button", { name }));
const panel = async (name: string) => within(await screen.findByRole("complementary", { name }));
const type = (at: Pick<typeof screen, "getByLabelText">, label: RegExp, value: string) =>
  fireEvent.change(at.getByLabelText(label), { target: { value } });
const choose = (at: Pick<typeof screen, "getByRole">, field: RegExp, option: string) => {
  fireEvent.click(at.getByRole("combobox", { name: field }));
  fireEvent.click(screen.getByRole("option", { name: option }));
};

test("conditions are read from the lists and written as the Windows app writes them", () => {
  const rule = { ProblemIcd9List: " 250.0  401.9 ", DemographicsList: " age,>55  gender,male,female " };
  const all = conditionsOf(rule);
  expect(all.map(textOf)).toEqual([null, null, "Age>55", "Gender: male, female"]);
  expect(listsOf(all)).toMatchObject({ ...rule, CvxList: "" });
  // Of the genders there is one condition, and nothing stands twice.
  const other = withAlso(all, [
    { kind: "DemographicsList", word: "gender,unknown" },
    { kind: "ProblemIcd9List", word: "250.0" },
  ]);
  expect(listsOf(other)).toMatchObject({
    DemographicsList: " age,>55  gender,unknown ",
    ProblemIcd9List: " 250.0  401.9 ",
  });
  const problem = { DiseaseDefNum: 4, ICD9Code: "1.1", Icd10Code: "", SnomedCode: "77" };
  expect(ofProblem(problem).map(({ word }) => word)).toEqual(["4", "1.1", "77"]);
  expect(measured("age", "<= 35")).toEqual({ kind: "DemographicsList", word: "age,<=35" });
  expect([measured("age", "35"), measured("age", ">3.5"), measured("BMI", ">=27.5%")?.word]).toEqual([
    null,
    null,
    "BMI,>=27.5%",
  ]);
});

test("identifiers below a root, and those that were set by hand", () => {
  const ids = Object.fromEntries(idTypes.map((one) => [one, ""])) as unknown as Ids;
  const first = withRoot(ids, "2.25.7", false);
  expect([first.LabOrder, first.Patient, first.Procedure]).toEqual(["2.25.7.1", "2.25.7.2", "2.25.7.8"]);
  const own = { ...first, Patient: "1.2.3" };
  expect([hasOwn(first), hasOwn(own)]).toEqual([false, true]);
  expect(withRoot(own, "2.25.9", false)).toMatchObject({ Patient: "1.2.3", Problem: "2.25.9.5" });
  expect(withRoot(own, "2.25.9", true).Patient).toBe(recommended("2.25.9", "Patient"));
  expect([isOid("1.3.6"), isOid("1.03"), isOid("3.1"), isOid("1"), isOid("")]).toEqual([
    true,
    false,
    false,
    false,
    false,
  ]);
  expect(freshRoot("00000000-0000-4000-8000-000000000001")).toBe("2.25.302240678275694148452353");
  expect(isOid(freshRoot())).toBe(true);
});

test("what a reminder and a resource can't be saved with", () => {
  const rule = { ReminderCriterion: "Age" as const, CriterionFK: 5, CriterionValue: "<18", Message: "" };
  expect(faultOfRule(rule)).toBeNull();
  expect(bodyOfRule(rule)).toMatchObject({ CriterionFK: 0, CriterionValue: "<18" });
  expect(faultOfRule({ ...rule, CriterionValue: "<201" })).toBe("Age must be between 0 and 200.");
  expect(faultOfRule({ ...rule, ReminderCriterion: "Gender" })).toMatch(/male or female/);
  expect(faultOfRule({ ...rule, ReminderCriterion: "Problem", CriterionFK: null })).toBe(
    "Please select a valid problem.",
  );
  const resource = {
    about: "lab" as const,
    DiseaseDefNum: 3,
    MedicationNum: null,
    SmokingSnoMed: "",
    LabResultID: "",
    LabResultName: "INR",
    LabResultCompare: ">3",
    ResourceUrl: "https://example.com/inr",
  };
  expect(faultOfResource(resource)).toBeNull();
  expect(bodyOfResource(resource).DiseaseDefNum).toBeNull();
  expect(faultOfResource({ ...resource, LabResultCompare: "3" })).toMatch(/^Compare value/);
  for (const ResourceUrl of ["javascript:alert(1)", "data:text/html,x", "nowhere", "file:///etc"])
    expect(faultOfResource({ ...resource, ResourceUrl })).toBe("Please input an address of the web.");
});

test("a trigger: a condition added, one removed, and only the changed lists are sent", async () => {
  const { sent } = open("/setup/ehr");
  press(
    await screen
      .findByRole("button", { name: "Sample medicine and a raised age" })
      .then((one) => one.textContent ?? ""),
  );
  const form = await panel("Edit CDS Trigger");
  await form.findByText("Sample medicine");
  await expectNoAxeFaults();
  press("Remove Age>65", form);
  const ways = form.getByLabelText<HTMLSelectElement>("Add a condition");
  fireEvent.change(ways, { target: { value: [...ways.options].find((one) => one.text === "Height")?.value } });
  type(form, /^Height/, "tall");
  press("Add height", form);
  form.getByText("Invalid format.");
  type(form, /^Height/, ">80");
  press("Add height", form);
  form.getByText("Height>80 in.");
  press("Save", form);
  await waitFor(() => expect(sent("PUT /ehrtriggers/{}")).toHaveLength(1));
  expect(sent("PUT /ehrtriggers/{}")).toEqual([{ DemographicsList: "", VitalLoincList: " height,>80 " }]);
  // How many there are is noted once.
  expect(sent("POST /ehrmeasureevents")).toMatchObject([
    { EventType: "ClinicalInterventionRules", MoreInfo: "Triggers currently enabled: 2" },
  ]);
});

test("a new trigger for a problem has its codes too", async () => {
  const { sent } = open("/setup/ehr");
  await screen.findByRole("button", { name: "Sample problem" });
  press("Add");
  const form = await panel("Add CDS Trigger");
  press("Save", form);
  await form.findByText("Description cannot be blank.");
  type(form, /^Description/, "New");
  choose(form, /^Problem/, "Sample problem");
  press("Save", form);
  await waitFor(() => expect(sent("POST /ehrtriggers")).toHaveLength(1));
  expect(sent("POST /ehrtriggers")[0]).toMatchObject({
    Description: "New",
    Cardinality: "One",
    ProblemDefNumList: " 7831 ",
    ProblemIcd9List: " 999.1 ",
    ProblemIcd10List: " Z99.1 ",
    MedicationNumList: "",
  });
});

test("who may not change triggers sees them, and nothing is noted", async () => {
  const { sent } = open("/setup/ehr", { has: ["Setup"], isMine: false });
  fireEvent.click(await screen.findByRole("button", { name: "Sample problem" }));
  const form = await panel("Edit CDS Trigger");
  expect(form.queryByRole("button", { name: "Save" })).toBeNull();
  expect(form.queryByRole("button", { name: /^Remove/ })).toBeNull();
  expect(sent("POST /ehrmeasureevents")).toEqual([]);
});

test("the users of decision support: each switch is one save of one right", async () => {
  const { sent } = open("/setup/ehr?view=users");
  const labs = await screen.findAllByRole<HTMLInputElement>("switch", { name: /Labs/ });
  await expectNoAxeFaults();
  fireEvent.click(labs[0] as HTMLInputElement);
  await waitFor(() => expect(sent("POST /cdspermissions/Save")).toHaveLength(1));
  expect(sent("POST /cdspermissions/Save")[0]).toEqual({ Items: [{ UserNum: expect.any(Number), LabTestCDS: true }] });
});

test("a root is put in, the others follow it, and one save has them all", async () => {
  const { sent } = open("/setup/ehr?view=identifiers");
  await screen.findByText(/There is no OID root stored/);
  type(screen, /^Root OID/, "1.3.6.1.4.1.99999.1");
  press("Enter Root");
  await waitFor(() => expect(screen.getByLabelText<HTMLInputElement>(/^Patient/).value).toBe("1.3.6.1.4.1.99999.1.2"));
  await expectNoAxeFaults();
  press("Save");
  await waitFor(() => expect(sent("POST /oidinternals/Save")).toHaveLength(1));
  const { Items } = sent("POST /oidinternals/Save")[0] as { Items: { IDType: string; IDRoot: string }[] };
  expect(Items).toHaveLength(9);
  expect(Items.at(-1)).toEqual({ IDType: "Procedure", IDRoot: "1.3.6.1.4.1.99999.1.8" });
});

test.each([
  ["reminders", "Age <18", "Problem = Sample problem"],
  ["education", "Medication: Sample medicine", "https://example.com/medicine"],
  ["vaccines", "Sample vaccine", "Example Works"],
  ["manufacturers", "Example Works", "EXW"],
  ["units", "ml", "milliliter"],
  ["providers", "Example, Dr.", "27"],
])("the list %s", async (view, name, other) => {
  open(`/setup/ehr?view=${view}`);
  await screen.findByRole("button", { name });
  expect(screen.getAllByText(other).length).toBeGreaterThan(0);
  await expectNoAxeFaults();
});

test("identifiers that a colleague changes meanwhile: beside one's own they come in, and the same one is never written over unseen", async () => {
  const { sent, routes } = open("/setup/ehr?view=identifiers");
  const list = routes["GET /oidinternals"] as () => { Items: { IDType: string; IDRoot: string }[] };
  const change = (IDType: string, IDRoot: string) =>
    routes["POST /oidinternals/Save"]?.({ Items: [{ IDType, IDRoot }] }, 0);
  await screen.findByLabelText(/^Patient/);
  type(screen, /^Patient/, "1.3.6.1.4.1.5.2");
  change("Provider", "1.3.6.1.4.1.7.3");
  press("Save");
  await waitFor(() => expect(sent("POST /oidinternals/Save")).toHaveLength(1));
  expect(sent("POST /oidinternals/Save")[0]).toEqual({ Items: [{ IDType: "Patient", IDRoot: "1.3.6.1.4.1.5.2" }] });
  await waitFor(() => expect((screen.getByLabelText(/^Provider/) as HTMLInputElement).value).toBe("1.3.6.1.4.1.7.3"));
  type(screen, /^Patient/, "1.3.6.1.4.1.5.9");
  change("Patient", "1.3.6.1.4.1.8.8");
  press("Save");
  await screen.findByText(/Someone else has changed this just now: Patient is 1.3.6.1.4.1.8.8/);
  expect(sent("POST /oidinternals/Save")).toHaveLength(1);
  expect(list().Items.find((one) => one.IDType === "Patient")?.IDRoot).toBe("1.3.6.1.4.1.8.8");
  // Having read it, one decides.
  press("Save");
  await waitFor(() => expect(sent("POST /oidinternals/Save")).toHaveLength(2));
});

test("a reminder rule that a colleague changes while one types: another word stays, the same one isn't written over", async () => {
  const { sent, routes } = open("/setup/ehr?view=reminders");
  const first = ((routes["GET /reminderrules"] as () => { Items: Record<string, unknown>[] })().Items[0] ??
    {}) as Record<string, unknown>;
  const num = Number(first.ReminderRuleNum);
  const row = (await screen.findAllByText(String(first.Message)))[0]?.closest("button, [role=row], tr") as HTMLElement;
  fireEvent.click(row.matches("button") ? row : (row.querySelector("button") ?? row));
  const rule = await panel("Edit Reminder Rule");
  type(rule, /^Message/, "Mine");
  routes["PUT /reminderrules/{}"]?.({ Message: "Theirs" }, num);
  press("Save", rule);
  await rule.findByText(/Someone else has changed this just now/);
  expect(sent("PUT /reminderrules/{}")).toHaveLength(0);
});

test("a provider key needs the names of a provider, letter for letter", async () => {
  const { sent } = open("/setup/ehr?view=providers", {
    providers: [{ ProvNum: 1, LName: "Example", FName: "Dora", Abbr: "DOC1", IsHidden: false }],
  });

  fireEvent.click(await screen.findByRole("button", { name: "Add" }));
  const made = await panel("Add Provider Key");
  type(made, /^Last Name/, "Example");
  type(made, /^First Name/, "Nora");
  type(made, /^Year/, "27");
  press("Save", made);
  await made.findByText("No provider has exactly these names.");
  type(made, /^First Name/, "Dora");
  press("Save", made);
  await waitFor(() =>
    expect(sent("POST /ehrprovkeys")).toEqual([{ LName: "Example", FName: "Dora", YearValue: 27, ProvKey: "" }]),
  );
});

test("encounters for days that are over: after a question, and it says how many", async () => {
  const { sent, last } = open("/setup/ehr?view=settings");
  const title = await screen.findByRole("heading", { name: "Encounters for days that are over" });
  const field = (label: string, value: string) => {
    const one = screen.getAllByLabelText(label).at(-1) as HTMLElement;
    fireEvent.change(one, { target: { value } });
    fireEvent.blur(one);
  };
  field("From", "01/01/2026");
  field("To", "12/31/2026");
  fireEvent.click(within(title.closest("section") as HTMLElement).getByLabelText("Code"));
  await screen.findByRole("listbox");
  fireEvent.change(document.activeElement as HTMLElement, { target: { value: "visit" } });
  fireEvent.click(await screen.findByRole("option", { name: /Example visit/ }));
  press("Insert Encs");
  press("Insert", within(await screen.findByRole("dialog")));
  await screen.findByText("Number of encounters inserted: 12");
  expect(sent("POST /encounters/CreateFromProcedures")).toEqual([
    { DateFrom: "2026-01-01", DateTo: "2026-12-31", CodeValue: "999001", CodeSystem: "SNOMEDCT" },
  ]);
  // None is the default yet, so it can become this one.
  press("Set it", within(await screen.findByRole("dialog")));
  fireEvent.click(await screen.findByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect(last("POST /api/v1/preferences/Save")?.body).toMatchObject({
      Items: expect.arrayContaining([expect.objectContaining({ ValueString: "999001" })]),
    }),
  );
});

test("what needs Security Admin says so, and the rest can be changed", async () => {
  openAt("/setup/ehr?view=settings", { has: ["Setup"] });
  const alerts = await screen.findByRole("switch", { name: /^Only show high significance Rx alerts/ });
  expect(alerts.getAttribute("aria-disabled") ?? alerts.hasAttribute("disabled")).toBeTruthy();
  expect(screen.getAllByText(/It needs the permission Security Admin/).length).toBeGreaterThan(0);
  const now = screen.getByRole("switch", { name: /^Emergency Now/ });
  fireEvent.click(now);
  expect(screen.getByRole("button", { name: "Save" })).toBeTruthy();
});
