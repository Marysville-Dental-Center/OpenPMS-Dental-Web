// SPDX-License-Identifier: AGPL-3.0-or-later
// A colleague saves between typing and saving: what only one of the two has changed stays, and what both have changed isn't written over
// without a word.
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { giveSizes } from "../../ui/testing";
import { bothChanged, changedSince } from "./draft";
import { FeeCell } from "./procedure-codes/FeeCell";
import { openAt } from "./testing";

giveSizes();

const given = (label: string | RegExp) => screen.findByLabelText<HTMLInputElement>(label);
const type = async (label: string | RegExp, value: string) =>
  fireEvent.change(await given(label), { target: { value } });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
type Opened = ReturnType<typeof openAt>;
const row = (lists: Opened["lists"], list: string, field: string, value: unknown) => {
  const found = lists[list]?.find((one) => one[field] === value);
  if (!found) throw new Error(`${list} has no ${String(value)}`);
  return found;
};
/** How often this was saved by oneself. */
const times = ({ asked }: Opened, name: string) => asked.filter((one) => one.name === name).length;

const values = "PUT /api/v1/settings/values";
test("a setting of the server", async () => {
  const at = openAt("/setup/crm", { has: ["Setup"] });
  const they = (Values: object) =>
    at.theySave("settings.updated", (put) => put(values, { Values }, undefined, { Part: "Comm" }));
  await type(/waiting contact amber/, "15");
  await they({ "Comm.Inbox.RedAfter": 90 });
  expect((await given(/red \(overdue\)/)).value).toBe("90");
  press("Save");
  await waitFor(() => expect(at.last(values)?.body).toEqual({ Values: { "Comm.Inbox.AmberAfter": 15 } }));
  await waitFor(() => expect(screen.queryByText("1 changed")).toBeNull());

  await type(/waiting contact amber/, "16");
  await they({ "Comm.Inbox.AmberAfter": 25 });
  press("Save");
  await screen.findByText(bothChanged);
  expect(times(at, values)).toBe(1);
  press("Save");
  await waitFor(() => expect(at.last(values)?.body).toEqual({ Values: { "Comm.Inbox.AmberAfter": 16 } }));
});

const program = "POST /api/v1/programs/Save";
test("a card processor", async () => {
  const at = openAt("/setup/cards", { has: ["Setup", "ManageHighSecurityProgProperties"] });
  const they = (Value: string) =>
    at.theySave(
      "program.updated",
      (put) =>
        at.routes[program]?.(
          2,
          {
            ProgramNum: 7001,
            Properties: [{ PropertyDesc: "GlobalPaymentsV2AppId", ClinicNum: 0, Value }],
          },
          undefined,
          at.etagOf("GET /api/v1/programs/{}/Whole", 7001),
        ) ?? put("", {}),
    );
  const before = (await given("App ID")).value;
  await type("App ID", "mine");
  await they("theirs");
  press("Save");
  await screen.findByText(bothChanged);
  expect([times(at, program), (await given("App ID")).value === before]).toEqual([0, false]);
  press("Save");
  await waitFor(() => expect(at.last(program)?.body).toMatchObject({ Properties: [{ Value: "mine" }] }));
});

const job = "PUT /api/v1/workflow/jobs/{}";
test("the follow-up of predeterminations", async () => {
  const at = openAt("/setup/insurance/predeterminations", { has: ["Setup", "WorkflowSetup"] });
  const they = (more: object) =>
    at.theySave("workflow.job.updated", (put) => {
      const { Settings } = put("GET /api/v1/workflow/jobs/{}", {}, 1) as { Settings: object };
      put(job, { Settings: { ...Settings, ...more } }, 1);
    });
  await type("Answers needed to measure", "6");
  await they({ DefaultDaysToAnswer: 33 });
  expect((await given("Days to answer, until measured")).value).toBe("33");
  press("Save the follow-up");
  const both = { Settings: { AnswersNeeded: 6, DefaultDaysToAnswer: 33, Other: "stays" } };
  await waitFor(() => expect(at.last(job)?.body).toMatchObject(both));
  await screen.findByText("The follow-up is saved.");

  await type("Answers needed to measure", "7");
  await they({ AnswersNeeded: 9 });
  press("Save the follow-up");
  await screen.findByText(bothChanged);
  expect(times(at, job)).toBe(1);
});

const book = "POST /api/v1/insbluebookrules/Save";
test("the blue book, which is saved all together", async () => {
  const at = openAt("/setup/insurance/insurance-blue-book");
  const they = (PrefName: string, ValueString: string) =>
    at.theySave("preference.updated", () =>
      Object.assign(row(at.lists, "Prefs", "PrefName", PrefName), { ValueString }),
    );
  await type("Limit of Group Number", "3");
  await they("InsBlueBookUcrFeePercent", "70");
  press("Save");
  await waitFor(() => expect(at.last(book)?.body).toMatchObject({ InsBlueBookUcrFeePercent: 70 }));
  const rules = (at.last(book)?.body?.Rules ?? []) as { LimitValue: number }[];
  expect(rules.some(({ LimitValue }) => LimitValue === 3)).toBe(true);
  await type(/Percent/, "60");
  await they("InsBlueBookUcrFeePercent", "50");
  press("Save");
  await screen.findByText(bothChanged);
  expect(times(at, book)).toBe(1);
});

const preferences = "POST /api/v1/preferences/Save";
test("the master template of email, and the bank", async () => {
  const at = openAt("/setup/manage/e-mail?view=master", { has: ["Setup"] });
  fireEvent.change(await screen.findByRole("textbox", { name: "Master Template" }), {
    target: { value: "<p>@@@body@@@ mine</p>" },
  });
  await at.theySave("preference.updated", () =>
    at.lists.Prefs?.unshift({ PrefName: "EmailMasterTemplate", ValueString: "@@@body@@@ theirs" }),
  );
  press("Save");
  await screen.findByText(bothChanged);
  expect(times(at, preferences)).toBe(0);
  press("Save");
  await waitFor(() => expect(at.last(preferences)?.body).toMatchObject({ Items: [{ ValueOld: "@@@body@@@ theirs" }] }));

  const bank = openAt("/setup/practice");
  await type("Bank Deposit Acct Number and Info", "Mine");
  await bank.theySave("preference.updated", (put) =>
    put(preferences, {
      Items: [
        {
          PrefName: "PracticeBankNumber",
          ValueString: "Theirs",
          ValueOld: "Sample Bank, account ending 0000",
        },
      ],
    }),
  );
  press("Save the bank");
  await screen.findByText(bothChanged);
  expect(times(bank, preferences)).toBe(0);
});

test("a page of preferences sends the one that was touched, and asks about the same one", async () => {
  const at = openAt("/setup/appointments/recall");
  const they = (PrefName: string, ValueString: string) =>
    at.theySave("preference.updated", () =>
      Object.assign(row(at.lists, "Prefs", "PrefName", PrefName), { ValueString }),
    );
  await type("Days Past", "300");
  await they("RecallDaysFuture", "44");
  press("Save");
  await waitFor(() =>
    expect(at.last(preferences)?.body).toEqual({
      Items: [{ PrefName: "RecallDaysPast", ValueString: "300", ValueOld: "545" }],
    }),
  );
  await waitFor(() => expect(screen.queryByRole("button", { name: "Save" })).toBeNull());
  await type("Days Past", "200");
  await they("RecallDaysPast", "100");
  press("Save");
  const question = within(await screen.findByRole("dialog"));
  question.getByText(/you changed them as well: Days Past/);
  fireEvent.click(question.getByRole("button", { name: "Keep theirs" }));
  await waitFor(() => expect(screen.getByLabelText<HTMLInputElement>("Days Past").value).toBe("100"));
});

test("a translation that is saved when one leaves it", async () => {
  const name = "POST /api/v1/languagepats/Set";
  const at = openAt("/setup/appointments/recall");
  const label = "first reminder: Email: subject line";
  await type(label, "Mine");
  await at.theySave("languagepat.updated", (put) =>
    put(name, { PrefName: "RecallEmailSubject", Language: "spa", Translation: "Theirs" }),
  );
  expect((await given(label)).value).toBe("Mine");
  fireEvent.blur(await given(label));
  await screen.findByText(bothChanged);
  expect(times(at, name)).toBe(0);
  fireEvent.blur(await given(label));
  await waitFor(() => expect(at.last(name)?.body).toMatchObject({ Translation: "Mine" }));
});

test("the words of dictation", async () => {
  const at = openAt("/setup/dictation?view=words", { has: ["Setup"] });
  const table = await screen.findByRole("table", { name: "Kinds of work" });
  const code = (at.lists.ProcedureCodes as { TreatArea: string; ProcCode: string }[]).find(
    ({ TreatArea }) => TreatArea === "None",
  )?.ProcCode;
  fireEvent.click(within(table).getByRole("button", { name: "Night guard" }));
  const panel = within(await screen.findByRole("complementary", { name: "Code for a Kind of Work" }));
  const field = panel.getByRole("textbox");
  const they = (SettingValue: string) =>
    at.theySave("referencedata.forksettings.changed", () => {
      const all = at.lists.ForkSettings ?? [];
      at.lists.ForkSettings = all;
      const now = all.find(({ SettingKey }) => SettingKey === "DictationWorkCodes");
      if (now) Object.assign(now, { SettingValue });
      else all.push({ SettingKey: "DictationWorkCodes", SettingValue });
    });
  // While the panel is open, before anything counts on the page: it goes beside theirs.
  await they("BridgePfm||||=EX9");
  fireEvent.change(field, { target: { value: code } });
  fireEvent.keyDown(field, { key: "Enter" });
  fireEvent.click(panel.getByRole("button", { name: "Save" }));
  await screen.findByRole("region", { name: "What you changed" });
  await they("BridgePfm||||=EX8");
  press("Save");
  await screen.findByText(bothChanged);
  expect(times(at, preferences)).toBe(0);
  press("Save");
  await waitFor(() =>
    expect(at.last(preferences)?.body).toEqual({
      ProgramSettings: [
        {
          SettingKey: "DictationWorkCodes",
          SettingValue: `BridgePfm||||=EX9;NightGuard||||=${code}`,
          ValueOld: "BridgePfm||||=EX8",
        },
      ],
    }),
  );
});

test("the account of the statement service", async () => {
  const name = "PUT /api/v1/ebills/{}";
  const at = openAt("/setup/account/electronic-billing");
  const number = (await screen.findAllByLabelText<HTMLInputElement>(/^Client Account Number|^Account Number/))[0];
  fireEvent.change(number as HTMLElement, { target: { value: "111" } });
  const ebill = at.lists.EbillRows?.[0] ?? {};
  await at.theySave("ebill.updated", () => Object.assign(ebill, { ClientAcctNumber: "222" }));
  fireEvent.click(screen.getAllByRole("button", { name: "Save the account" })[0] as HTMLElement);
  await screen.findByText(bothChanged);
  expect(times(at, name)).toBe(0);
  fireEvent.click(screen.getAllByRole("button", { name: "Save the account" })[0] as HTMLElement);
  await waitFor(() => expect(at.last(name)?.body).toEqual({ ClientAcctNumber: "111" }));
});

const columns = "POST /api/v1/orthocharttabs/SaveColumns";
test("the columns of the ortho chart, tab by tab, and the names of its tabs", async () => {
  const at = openAt("/setup/display-fields?view=OrthoChart");
  const width = async (to: string) => {
    fireEvent.click(await screen.findByRole("button", { name: "What was done" }));
    await type(/^Column Width/, to);
    const panel = within(screen.getByRole("complementary", { name: /Edit Ortho Display Field/ }));
    fireEvent.click(panel.getByRole("button", { name: "Save" }));
    await screen.findByText(to);
  };
  await width("300");
  const links = at.lists.OrthoChartTabLinks as { OrthoChartTabNum: number; ColumnWidthOverride: number }[];
  const [first] = at.lists.OrthoChartTabs as { OrthoChartTabNum: number; TabName: string }[];
  await at.theySave("orthocharttablink.updated", () => {
    for (const one of links) if (one.OrthoChartTabNum === first?.OrthoChartTabNum) one.ColumnWidthOverride = 77;
  });
  // The page says it at once, and who saves has read it.
  await screen.findByText(/^Somebody else has changed .* meanwhile, too/);
  press("Save");
  await waitFor(() => expect(times(at, columns)).toBe(1));

  press("Ortho Chart Tabs");
  const panel = within(await screen.findByRole("complementary", { name: "Ortho Chart Tabs" }));
  fireEvent.click(panel.getAllByRole("switch").at(-1) as HTMLElement);
  await at.theySave("orthocharttab.updated", () =>
    Object.assign(at.lists.OrthoChartTabs?.[0] ?? {}, { TabName: "Theirs" }),
  );
  fireEvent.click(panel.getByRole("button", { name: "Save" }));
  await panel.findByText(changedSince);
  expect(times(at, "POST /api/v1/orthocharttabs/Replace")).toBe(0);
});

test("the materials of a code", async () => {
  const name = "POST /api/v1/supplyproccodes/ReplaceForCode";
  const at = openAt("/setup/manage/inventory", { has: ["Setup"] });
  const table = await screen.findByRole("table", { name: "Codes with materials" });
  const code = (at.lists.ProcedureCodes as { CodeNum: number; ProcCode: string }[])[0];
  fireEvent.click(within(table).getByRole("button", { name: code?.ProcCode ?? "" }));
  await type("Quantity of EX-100 Example gloves", "1.5");
  await at.theySave("supplyproccode.updated", (put) =>
    put(name, { CodeNum: code?.CodeNum, Items: [{ SupplyNum: 8901, Quantity: 7 }] }),
  );
  press("Save");
  await screen.findByText(changedSince);
  expect(times(at, name)).toBe(0);
});

test("a condition of a required field", async () => {
  const at = openAt("/setup/patients/required-fields");
  fireEvent.click(await screen.findByRole("button", { name: /^Medicaid State with conditions/ }));
  const table = within(await screen.findByRole("table", { name: "Conditions" }));
  fireEvent.click(table.getAllByRole("button")[0] as HTMLElement);
  await screen.findByRole("heading", { name: "Edit Required Field Condition" });
  const one = at.lists.RequiredFieldConditions?.find(({ ConditionValue }) => ConditionValue === "18");
  await type("Age in years", "17");
  await at.theySave("requiredfieldcondition.updated", () => Object.assign(one ?? {}, { ConditionValue: "21" }));
  press("Save");
  await screen.findByText(changedSince);
  expect(times(at, `PUT /api/v1/requiredfields/{}/Conditions/${String(one?.ConditionType)}`)).toBe(0);
});

test("the triggers of a recall type, beside what else a colleague changes of it", async () => {
  const code = (CodeNum: number, ProcCode: string) => ({ CodeNum, ProcCode, Descript: ProcCode, LaymanTerm: "" });
  const ProcedureCodes = [code(4, "EX004"), code(12, "EX012"), code(13, "EX013")];
  const name = "POST /api/v1/recalltypes/{}/Triggers";
  const at = openAt("/setup/appointments/recall-types", { lists: { ProcedureCodes } });
  fireEvent.click(await screen.findByRole("button", { name: "Prophy" }));
  await screen.findByRole("heading", { name: "Edit Recall Type" });
  await screen.findByRole("button", { name: "Delete 214 recalls" });
  const add = (await given("Add to Triggers")) as HTMLElement;
  fireEvent.change(add, { target: { value: "EX012" } });
  fireEvent.keyDown(add, { key: "Enter" });
  await at.theySave("recalltrigger.created", (put) => put(name, { CodeNums: [4, 13] }, 91));
  press("Save");
  await screen.findByText(changedSince);
  expect(times(at, name)).toBe(0);
});

test("the clinics of a pharmacy: only the one that was put in goes along", async () => {
  const Clinics = [1, 2, 3].map((ClinicNum) => ({ ClinicNum, Abbr: `Clinic ${ClinicNum}`, IsHidden: false }));
  const at = openAt("/lists/pharmacies", {
    lists: { Clinics, Prefs: [{ PrefName: "EasyNoClinics", ValueString: "0" }] },
    clinics: { Enabled: true, ClinicNums: [] },
  });
  fireEvent.click(await screen.findByRole("button", { name: "Example Pharmacy" }));
  await type(/^Address$/, "1 Example Street");
  await at.theySave("pharmclinic.created", () =>
    at.lists.PharmClinics?.push({ PharmClinicNum: 4699, PharmacyNum: 4601, ClinicNum: 3 }),
  );
  press("Save");
  await waitFor(() => expect(at.last("POST /api/v1/pharmacies/Save")).toBeTruthy());
  const sent = at.last("POST /api/v1/pharmacies/Save")?.body?.Clinics as { ClinicNum: number }[];
  expect(sent.map(({ ClinicNum }) => ClinicNum)).toContain(3);
});

test("a word typed in a row, and a fee typed over", async () => {
  const at = openAt("/setup/definitions/appt-confirmed");
  await screen.findByRole("table", { name: "Appt Confirmed" });
  press(/^Name of Texted/);
  await type("Name of Texted", "Mine");
  await at.theySave("definition.updated", () =>
    Object.assign(row(at.lists, "Defs", "ItemName", "Texted"), { ItemName: "Theirs" }),
  );
  const field = screen.getByDisplayValue("Mine");
  fireEvent.keyDown(field, { key: "Enter" });
  await screen.findByText(changedSince);
  expect(times(at, "PUT /api/v1/definitions/{}")).toBe(0);
});

test("a fee over which a colleague has typed meanwhile", () => {
  const saved: string[] = [];
  const cell = (text: string) => (
    <FeeCell
      name="EX001"
      cell="1"
      text={text}
      onMove={() => {}}
      onDone={async (typed) => {
        saved.push(`${typed} over ${text}`);
        return false;
      }}
    />
  );
  const { rerender } = render(cell("50.00"));
  const field = screen.getByLabelText<HTMLInputElement>("EX001");
  fireEvent.change(field, { target: { value: "60" } });
  rerender(cell("55.00"));
  expect(field.value).toBe("60");
  fireEvent.blur(field);
  // With the version of what stood there when one began: the server refuses it.
  expect(saved).toEqual(["60 over 50.00"]);
});

const yes = async (name: string) =>
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name }));

test("a deletion goes by what the question was about", async () => {
  const at = openAt("/lists/employers");
  const employer = at.lists.Employers?.[0] as { EmpName: string };
  const named = employer.EmpName;
  const remove = async () => {
    fireEvent.click(await screen.findByRole("button", { name: `What can be done with ${employer.EmpName}` }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Delete" }));
    await screen.findByRole("dialog");
  };
  const erased = "DELETE /api/v1/employers/{}";
  await remove();
  await at.theySave("employer.updated", () => Object.assign(employer, { EmpName: "Theirs" }));
  await yes("Delete");
  await screen.findByText(changedSince);
  expect(times(at, erased)).toBe(0);
  expect(named).not.toBe("Theirs");
  await remove();
  await yes("Delete");
  await waitFor(() => expect(times(at, erased)).toBe(1));
});

test("a definition that was given another name while the question stood isn't deleted", async () => {
  const at = openAt("/setup/definitions/auto-note-categories");
  fireEvent.click(await screen.findByRole("button", { name: /^What can be done with .*Large ones/ }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Delete" }));
  await screen.findByRole("dialog");
  await at.theySave("definition.updated", () =>
    Object.assign(row(at.lists, "Defs", "ItemName", "Large ones"), { ItemName: "Theirs" }),
  );
  await yes("Delete");
  await screen.findByText(changedSince);
  expect(times(at, "DELETE /api/v1/definitions/{}")).toBe(0);
});
