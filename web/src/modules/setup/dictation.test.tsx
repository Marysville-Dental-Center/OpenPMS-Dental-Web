// SPDX-License-Identifier: AGPL-3.0-or-later
// Dictation Setup: the codes of spoken words as the Windows app keeps them, devices and reviewers.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults } from "../../ui/testing";
import type { Code } from "./codes";
import {
  allWords,
  buttonText,
  type Choice,
  casesOf,
  caseText,
  choicesText,
  codeFault,
  codeFor,
  linesOf,
  readChoices,
  withCode,
} from "./dictation/work";
import { openAt } from "./testing";

const word = (key: string) => {
  const found = allWords.find((one) => one.key === key);
  if (!found) throw new Error(key);
  return found;
};
const choice = (key: string, code: string, more: Partial<Choice> = {}): Choice => ({
  key,
  surfaces: "",
  position: "",
  arch: "",
  dentition: "",
  code,
  ...more,
});

test("the text of the Windows app is read, and written the same", () => {
  const text = "Filling|2|Anterior||Primary=EX001;Denture|||U|=EX002;BridgePfm||||=EX003";
  const read = readChoices(text);
  expect(read?.[0]).toEqual(choice("Filling", "EX001", { surfaces: "2", position: "Anterior", dentition: "Primary" }));
  expect(choicesText(read ?? [])).toBe(text);
  expect(readChoices("")).toEqual([]);
  expect(readChoices("Filling=EX001")).toBeNull();
  expect(readChoices("Nothing||||=EX001")).toBeNull();
});

test("the code with the most conditions counts, and like cases are one line", () => {
  const all = [choice("RootCanal", "EX301"), choice("RootCanal", "EX303", { position: "Molar" })];
  const [front, , molar] = casesOf(word("RootCanal"));
  expect([front && codeFor(front, all), molar && codeFor(molar, all)]).toEqual(["EX301", "EX303"]);
  const lines = linesOf(all).filter(({ key }) => key === "RootCanal");
  expect(lines.map((one) => [caseText(one), one.code])).toEqual([
    ["Anterior", "EX301"],
    ["Premolar", "EX301"],
    ["Molar", "EX303"],
  ]);
  expect(casesOf(word("Filling"))).toHaveLength(20);
  // Without any code each word is one line.
  expect(linesOf([])).toHaveLength(allWords.length);
});

test("a code is given to the cases that it speaks for, and the others keep theirs", () => {
  const all = [choice("Denture", "EX1"), choice("BridgePfm", "EX9")];
  const next = withCode(all, choice("Denture", "EX2", { arch: "L" }));
  expect(choicesText(next)).toBe("BridgePfm||||=EX9;Denture|||U|=EX1;Denture|||L|=EX2");
  expect(choicesText(withCode(next, choice("Denture", "EX1")))).toBe("BridgePfm||||=EX9;Denture||||=EX1");
  expect(choicesText(withCode(next, choice("Denture", "")))).toBe("BridgePfm||||=EX9");
  const code = (TreatArea: string) => ({ ProcCode: "EX1", TreatArea }) as Code;
  expect(codeFault(word("Denture"), code("ToothRange"))).toBeNull();
  expect(codeFault(word("Crown"), code("Surf"))).toMatch(/entered for surfaces of a tooth, and crown.*said of a tooth/);
  expect(codeFault(word("Crown"), undefined)).toMatch(/Pick/);
  expect([buttonText("Key.F13"), buttonText("Key.PageUp"), buttonText("Key.Num4")]).toEqual([
    "F13",
    "Page Up",
    "Number pad 4",
  ]);
});

test("what a button does is saved with the whole list", async () => {
  const { last } = openAt("/setup/dictation", { has: ["SecurityAdmin"] });
  fireEvent.click(await screen.findByRole("button", { name: "Button ring 1" }));
  await expectNoAxeFaults();
  const field = await screen.findByLabelText<HTMLSelectElement>("F13");
  const perio = [...field.options].find(({ text }) => text === "Perio")?.value;
  fireEvent.change(field, { target: { value: perio } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect(last("PUT /api/v1/speech/devices")?.body).toMatchObject({
      Items: [
        { DeviceKey: "made-up-1" },
        { DeviceKey: "made-up-2", Buttons: [{ Action: "Perio" }, { Action: "Pause" }] },
      ],
    }),
  );
  expect(last("PUT /api/v1/speech/devices")?.ifMatch).toBeTruthy();
});

test("the words are changed on the page and saved together", async () => {
  const { last, lists } = openAt("/setup/dictation?view=words", { has: ["Setup"] });
  const table = await screen.findByRole("table", { name: "Kinds of work" });
  await expectNoAxeFaults();
  const code = (lists.ProcedureCodes as Code[]).find(({ TreatArea }) => TreatArea === "None");
  fireEvent.click(within(table).getByRole("button", { name: "Night guard" }));
  const panel = within(await screen.findByRole("complementary", { name: "Code for a Kind of Work" }));
  fireEvent.click(panel.getByRole("button", { name: "Save" }));
  expect(await panel.findByText("Pick a procedure code.")).toBeTruthy();
  const field = panel.getByRole("textbox");
  fireEvent.change(field, { target: { value: code?.ProcCode } });
  fireEvent.keyDown(field, { key: "Enter" });
  fireEvent.click(panel.getByRole("button", { name: "Save" }));
  const bar = within(await screen.findByRole("region", { name: "What you changed" }));
  // Another word opens beside what isn't saved yet, without a question.
  fireEvent.click(within(table).getByRole("button", { name: "Night guard" }));
  await screen.findByRole("complementary", { name: "Code for a Kind of Work" });
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  fireEvent.click(bar.getByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect(last("POST /api/v1/preferences/Save")?.body).toEqual({
      ProgramSettings: [
        { SettingKey: "DictationWorkCodes", SettingValue: `NightGuard||||=${code?.ProcCode}`, ValueOld: null },
      ],
    }),
  );
});

test("the computer that writes down says how it is", async () => {
  openAt("/setup/dictation?view=computer", { has: [] });
  expect(await screen.findByText("Ready")).toBeTruthy();
  expect(await screen.findByText("GPU, Example card")).toBeTruthy();
  await expectNoAxeFaults();
});
