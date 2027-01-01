// SPDX-License-Identifier: AGPL-3.0-or-later
// Setup of the chart: what auto codes, code groups and buttons can't be saved with, and the pages against the made-up ones.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import type { ListRows } from "../../app/lists";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import {
  type ButtonDraft,
  buttonFault,
  type CodeItem,
  type Condition,
  type Group,
  groupFault,
  groupQuestions,
  groupRow,
  groupsInOrder,
  isIn,
  itemsFault,
  otherWith,
  placeIn,
  quickRows,
  tidied,
} from "./chart/rules";
import { openAt } from "./testing";

giveSizes();

test("the items of an auto code answer for each tooth, and each only once", () => {
  const fault = (...rows: readonly (readonly Condition[])[]) =>
    itemsFault(rows.map((conditions, code): CodeItem => ({ item: null, code, conditions })));
  expect(fault()).toMatch(/at least one/);
  expect(fault([])).toBeNull();
  expect(fault(["Anterior"], ["Posterior"])).toBeNull();
  expect(fault(["Anterior"], [])).toMatch(/same number/);
  expect(fault(["Maxillary"], ["Maxillary"])).toMatch(/duplicate/);
  expect(fault(["One_Surf", "Anterior"], ["Anterior", "One_Surf"])).toMatch(/duplicate/);
  expect(fault(["Anterior"], ["Posterior"], ["Molar"])).toMatch(/both Posterior/);
  expect(fault(["Anterior"])).toMatch(/without any corresponding/);
  expect(fault(["Anterior"], ["Maxillary"], ["Posterior"])).toMatch(/1 logical categories.*from 2/);
  expect(fault(["First"])).toMatch(/should have 2 entries in your list. You have 1/);
  // Primary premolars don't exist.
  const teeth: readonly Condition[] = ["Anterior", "Premolar", "Molar"];
  const both = teeth.flatMap((one): Condition[][] => [
    [one, "Permanent"],
    ...(one === "Premolar" ? [] : [[one, "Primary"] as Condition[]]),
  ]);
  expect(both).toHaveLength(5);
  expect(fault(...both)).toBeNull();
});

test("a code belongs to one auto code", () => {
  const items = [{ AutoCodeItemNum: 1, AutoCodeNum: 7, CodeNum: 5 }] as ListRows["AutoCodeItems"][];
  const codes = [{ AutoCodeNum: 7, Description: "Seven" }] as ListRows["AutoCodes"][];
  expect(otherWith(5, 8, items, codes)).toBe("Seven");
  expect(otherWith(5, 7, items, codes)).toBeUndefined();
  // One that a deleted auto code left behind is free.
  expect(otherWith(5, 8, items, [])).toBeUndefined();
});

const group: Group = {
  CodeGroupNum: 1,
  GroupName: "Group",
  ProcCodes: "EX501, ex501,EX503 - EX505",
  ItemOrder: 0,
  CodeGroupFixed: "None",
  IsHidden: false,
  ShowInAgeLimit: false,
  ShowInFrequency: true,
  ShowInOther: false,
  ShowInHistory: false,
  HistProcCode: "EX504",
  IsPerioFourQuads: true,
};

test("the codes of a group, and its history", () => {
  const known = [{ ProcCode: "EX504" }] as ListRows["ProcedureCodes"][];
  expect(tidied(group.ProcCodes)).toEqual({ codes: "EX501,EX503-EX505", fault: null });
  expect(tidied("EX505-EX503").fault).toMatch(/after its end: EX505-EX503/);
  expect([isIn("ex504", "EX501,EX503-EX505"), isIn("EX502", "EX501,EX503-EX505")]).toEqual([true, false]);
  expect(groupFault(group, known)).toBeNull();
  expect(groupFault({ ...group, GroupName: " " }, known)).toMatch(/Name is required/);
  const shown = { ...group, ShowInHistory: true };
  expect(groupFault(shown, known)).toBeNull();
  expect(groupFault({ ...shown, HistProcCode: "" }, known)).toMatch(/required when/);
  expect(groupFault({ ...shown, HistProcCode: "EX1,EX2" }, known)).toMatch(/single/);
  expect(groupFault({ ...shown, HistProcCode: "EX999" }, known)).toMatch(/not a valid/);
  expect(groupQuestions(shown, undefined)).toEqual([]);
  expect(groupQuestions({ ...shown, ProcCodes: "EX501" }, undefined)).toHaveLength(1);
  expect(groupQuestions(group, shown)[0]).toMatch(/disappears/);
  expect(groupQuestions({ ...shown, IsHidden: true }, shown)[0]).toMatch(/keep their Insurance History/);
  expect(groupRow(group)).toMatchObject({ ProcCodes: "EX501,EX503-EX505", HistProcCode: "", IsPerioFourQuads: false });
  expect(groupsInOrder([{ ...group, IsHidden: true, CodeGroupNum: 2 }, group]).map((one) => one.CodeGroupNum)).toEqual([
    1, 2,
  ]);
});

test("a button needs a code, and quick buttons stand in rows", () => {
  const draft: ButtonDraft = {
    Description: "Button",
    Category: 1,
    ButtonImage: "",
    IsMultiVisit: false,
    codes: [{ code: 5, visit: "" }],
    autoCodes: [],
  };
  const items = [{ AutoCodeNum: 7 }] as ListRows["AutoCodeItems"][];
  const fault = (more: object) => buttonFault({ ...draft, ...more }, items, (key) => `Auto ${key}`);
  expect(fault({})).toBeNull();
  expect(fault({ Description: "" })).toMatch(/description/);
  expect(fault({ codes: [] })).toMatch(/at least one/);
  expect(fault({ codes: [{ code: 5, visit: "100" }] })).toMatch(/1 to 99/);
  expect(fault({ autoCodes: [7] })).toBeNull();
  expect(fault({ autoCodes: [8] })).toMatch(/: Auto 8\./);
  const quicks = [
    { ProcButtonQuickNum: 1, YPos: 2, ItemOrder: 0 },
    { ProcButtonQuickNum: 2, YPos: 0, ItemOrder: 1 },
    { ProcButtonQuickNum: 3, YPos: 0, ItemOrder: 0 },
  ];
  expect(quickRows(quicks).map(({ row, quicks: some }) => [row, some.map((one) => one.ProcButtonQuickNum)])).toEqual([
    [0, [3, 2]],
    [2, [1]],
  ]);
  expect([placeIn(quicks, 0), placeIn(quicks, 3)]).toEqual([
    { YPos: 0, ItemOrder: 2 },
    { YPos: 3, ItemOrder: 0 },
  ]);
});

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

test("an auto code is saved as a whole", async () => {
  const { last } = openAt("/setup/chart/auto-codes");
  fireEvent.click(await screen.findByRole("button", { name: "Made-up filling" }));
  const tooth = await screen.findAllByLabelText("Tooth");
  expect(tooth).toHaveLength(2);
  await expectNoAxeFaults();
  fireEvent.change(screen.getByLabelText(/^Description/), { target: { value: "Filling" } });
  press("Save");
  await waitFor(() =>
    expect(last("POST /api/v1/autocodes/Save")?.body).toEqual({
      AutoCodeNum: 7101,
      Description: "Filling",
      IsHidden: false,
      LessIntrusive: false,
      Items: [
        { AutoCodeItemNum: 7201, CodeNum: 5503, Conditions: ["Anterior"] },
        { AutoCodeItemNum: 7202, CodeNum: 5504, Conditions: ["Posterior"] },
      ],
    }),
  );
});

test("code groups: a question about the history, then the whole list", async () => {
  const { last } = openAt("/setup/chart/code-groups");
  await screen.findByRole("table", { name: "Code groups" });
  expect(screen.queryByText("Old group")).toBeNull();
  await expectNoAxeFaults();
  press("Made-up exams");
  const codes = await screen.findByLabelText<HTMLTextAreaElement>(/^Proc Codes/);
  fireEvent.click(screen.getByRole("combobox", { name: "Add a code to the group" }));
  fireEvent.click(await screen.findByRole("option", { name: /^EX504/ }));
  expect(codes.value).toMatch(/,EX504$/);
  fireEvent.click(await screen.findByRole("switch", { name: /^Show in History/ }));
  press("Save");
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Yes" }));
  await waitFor(() => {
    const body = last("PUT /api/v1/codegroups")?.body as { Items: { ShowInHistory: boolean }[] } | undefined;
    expect(body?.Items.map(({ ShowInHistory }) => ShowInHistory)).toEqual([false, false, false]);
  });
});

test("procedure buttons: a quick button, and one of a category with its visits", async () => {
  const { last } = openAt("/setup/chart/procedure-buttons");
  await screen.findByRole("button", { name: "MO" });
  await expectNoAxeFaults();
  press("Add to row 1");
  fireEvent.change(await screen.findByLabelText("Description"), { target: { value: "MOD" } });
  press("Save");
  await waitFor(() =>
    expect(last("POST /api/v1/procbuttonquicks")?.body).toEqual({
      Description: "MOD",
      CodeValue: "",
      Surf: "",
      IsLabel: false,
      YPos: 0,
      ItemOrder: 2,
    }),
  );
  await screen.findByRole("button", { name: "MOD" });
  press("Made-up general");
  press("Filling in two visits");
  fireEvent.change(await screen.findByLabelText("Visit of EX502"), { target: { value: "2" } });
  await expectNoAxeFaults();
  press("Save");
  await waitFor(() =>
    expect(last("POST /api/v1/procbuttons/Save")?.body).toMatchObject({
      ProcButtonNum: 7302,
      Codes: [{ CodeNum: 5502, Visit: 2 }],
      AutoCodeNums: [7101],
    }),
  );
});
