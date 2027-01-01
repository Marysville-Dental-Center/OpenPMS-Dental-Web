// SPDX-License-Identifier: AGPL-3.0-or-later
// The page of one eForm against the made-up ones: how it looks to a patient, what one does with its fields, saving, and a colleague who saves at the
// same time. It is a page of the module of forms; its layouts are made up here.
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import { openAt } from "./testing";

giveSizes();

const save = "POST /api/v1/eformdefs/Save";
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const press = (name: string | RegExp) => act(async () => void fireEvent.click(button(name)));
const open = async (number = 751, has?: readonly string[]) => {
  const page = openAt(`/setup/forms/eforms/${number}`, has ? { has } : {});
  await screen.findByText("Properties");
  return page;
};
const form = () => screen.getByRole("listbox", { name: "Fields of the form" });
const option = (name: RegExp) => within(form()).getByRole("option", { name });
const pick = (name: RegExp, how: object = {}) => act(async () => void fireEvent.click(option(name), how));
/** By their words, the chosen ones in brackets. */
const order = () =>
  within(form())
    .getAllByRole("option")
    .map((one) => {
      const name = /“(.*?)”/.exec(one.getAttribute("aria-label") ?? "")?.[1] ?? "/";
      return one.getAttribute("aria-selected") === "true" ? `[${name}]` : name;
    });
const key = (name: string, how: object = {}) =>
  act(async () => void fireEvent.keyDown(document.activeElement ?? document.body, { key: name, ...how }));
const fieldsIn = (body: Record<string, unknown> | undefined) => (body?.Fields ?? []) as { EFormFieldDefNum?: number }[];
const numbers = (body: Record<string, unknown> | undefined) =>
  fieldsIn(body).map(({ EFormFieldDefNum }) => EFormFieldDefNum);
/** What a colleague saves beside this page. */
const colleague = ({ routes }: Awaited<ReturnType<typeof open>>, change: (fields: object[]) => object[], to = {}) => {
  const now = routes["GET /api/v1/eformdefs/{}/Whole"]?.(1, {}, 751) as { Fields: { EFormFieldDefNum: number }[] };
  const Fields = change(now.Fields.map(({ EFormFieldDefNum }) => ({ EFormFieldDefNum })));
  routes[save]?.(1, { EFormDefNum: 751, EFormDef: to, Fields });
};

test("the form as a patient gets it, with when each field shows, and what can't be meant so", async () => {
  await open();
  expect(within(form()).getAllByRole("group", { name: /^Page/ })).toHaveLength(2);
  option(/^Text Box “How much\?”\. Shows when “Do you smoke\?” is checked$/);
  option(/^SomethingNew “later”/);
  expect(screen.getByText(/1 field is of a kind that this page doesn't know/)).toBeTruthy();
  await expectNoAxeFaults();
  // A choice that was renamed: the way there, and both ends of it.
  await press("Never shows: “How did you hear of us?” can't be “A neighbor”.");
  await waitFor(() => expect(document.activeElement).toBe(option(/Who told you/)));
  expect(order()).toContain("[Who told you?]");
  await press("How did you hear of us?");
  expect(screen.getByText("1 field hangs on it")).toBeTruthy();
  await expectNoAxeFaults();
});

test("tried out: a question comes with its answer, and nothing of it is kept", async () => {
  const { asked } = await open();
  await act(async () => void fireEvent.click(screen.getByLabelText("Try it")));
  const trial = within(screen.getByRole("region", { name: "The form, to try out" }));
  expect(trial.queryByLabelText("How much?")).toBeNull();
  await act(async () => void fireEvent.click(trial.getByLabelText("Do you smoke?")));
  expect(trial.getByLabelText("How much?")).toBeTruthy();
  await expectNoAxeFaults();
  const language = screen.getByLabelText<HTMLSelectElement>("Language");
  const spanish = [...language.options].find(({ text }) => text === "Spanish")?.value;
  await act(async () => void fireEvent.change(language, { target: { value: spanish } }));
  expect(trial.getByLabelText(/^Nombre/)).toBeTruthy();
  expect(asked.some(({ name }) => name.startsWith("POST /api/v1/eform"))).toBe(false);
  expect(screen.getByRole("button", { name: "Save" }).getAttribute("aria-disabled")).toBe("true");
});

test("moved by key, undone, and saved: every field is named, in the new order, and only what has changed goes", async () => {
  const { last } = await open();
  await pick(/“Do you smoke\?”$/);
  option(/“Do you smoke\?”$/).focus();
  await key("ArrowUp", { altKey: true });
  expect(order().slice(0, 3)).toEqual(["[Do you smoke?]", "First name", "Last name"]);
  expect(screen.getByText("It is at page 1, row 1 now.")).toBeTruthy();
  await press("Undo");
  expect(order().slice(0, 3)).toEqual(["First name", "Last name", "[Do you smoke?]"]);
  await press("Redo");
  await press("Beside");
  expect(screen.getByText("Nothing stands above it on this page.")).toBeTruthy();
  await press("Save");
  await screen.findByText("The eForm is saved.");
  const sent = last(save);
  expect(sent?.ifMatch).toBeTruthy();
  expect(numbers(sent?.body)).toEqual([8805, 8801, 8804, 8806, 8807, 8808, 8802, 8803, 8809]);
  expect(fieldsIn(sent?.body).every((one) => Object.keys(one).length === 1)).toBe(true);
  expect(sent?.body?.EFormDef).toEqual({});
});

test("several by Shift and Ctrl, copied and pasted as new ones, with their texts in other languages", async () => {
  const { last } = await open();
  await pick(/“First name”/);
  await pick(/“Last name”/, { shiftKey: true });
  option(/“First name”/).focus();
  await key("c", { ctrlKey: true });
  await pick(/“Do you smoke\?”$/);
  await press("Paste");
  expect(order().slice(0, 6)).toEqual([
    "First name",
    "Last name",
    "Do you smoke?",
    "[First name]",
    "[Last name]",
    "How much?",
  ]);
  await press("Save");
  await screen.findByText("The eForm is saved.");
  const fresh = fieldsIn(last(save)?.body)[3];
  expect(fresh).toMatchObject({ ValueLabel: "First name", Translations: [{ Language: "spa", Translation: "Nombre" }] });
  expect(fresh).not.toHaveProperty("EFormFieldDefNum");
  // They have numbers now: saved again they aren't made a second time.
  await pick(/“Do you smoke\?”$/);
  await press("Up");
  await press("Save");
  await waitFor(() => expect(numbers(last(save)?.body).every(Boolean)).toBe(true));
});

test("what hangs on a deleted question is named, and a person says what becomes of it", async () => {
  const { last } = await open();
  await pick(/“Do you smoke\?”$/);
  await press("Delete");
  const question = within(await screen.findByRole("dialog", { name: "1 field hangs on this" }));
  expect(question.getByText(/“How much\?”.*Forms that are filled already stay as they are/)).toBeTruthy();
  await act(
    async () => void fireEvent.click(question.getByRole("button", { name: "Keep them, and show them always" })),
  );
  expect(order()).not.toContain("Do you smoke?");
  option(/“How much\?”$/);
  expect(screen.getByText(/^Forms that are filled already stay as they are, and so do those/)).toBeTruthy();
  await press("Undo");
  option(/“How much\?”\. Shows when/);
  await pick(/“Do you smoke\?”$/);
  await press("Delete");
  const again = within(await screen.findByRole("dialog"));
  await act(async () => void fireEvent.click(again.getByRole("button", { name: "Delete them too" })));
  await press("Save");
  await screen.findByText("The eForm is saved.");
  expect(numbers(last(save)?.body)).toEqual([8801, 8804, 8807, 8808, 8802, 8803, 8809]);
});

test("the layout's own properties: what is no number can't be saved, and nothing at all is the practice's own space", async () => {
  const { last } = await open(753);
  const type = (label: string | RegExp, value: string) =>
    act(async () => void fireEvent.change(screen.getByLabelText(label), { target: { value } }));
  await type("Max Width", "5 inches");
  await press("Save");
  expect(screen.getByText("A whole number from 50 to 1000.")).toBeTruthy();
  await type("Max Width", "600");
  await type("Space Below", "");
  await type(/^Description/, "Another name");
  await press("Save");
  await screen.findByText("The eForm is saved.");
  expect(last(save)?.body?.EFormDef).toEqual({ Description: "Another name", MaxWidth: 600, SpaceBelowEachField: -1 });
});

test("somebody else was faster: both orders are put together, and mine is offered", async () => {
  const page = await open();
  await pick(/“Last name”/);
  await press("Apart");
  await pick(/^Radio Buttons/);
  await press("Up");
  colleague(page, ([first, last, ...others]) => [last, first, ...others] as object[], { MaxWidth: 700 });
  await press("Save");
  await screen.findByText("You both changed this");
  expect(order().slice(0, 2)).toEqual(["Last name", "First name"]);
  expect(screen.getByLabelText<HTMLInputElement>("Max Width").value).toBe("700");
  await expectNoAxeFaults();
  await press(/^Keep yours.*The order of the fields/);
  expect(order().slice(0, 4)).toEqual(["First name", "Last name", "Do you smoke?", "[How did you hear of us?]"]);
  await press("Save");
  await screen.findByText("The eForm is saved.");
  expect(page.last(save)?.body?.EFormDef).toEqual({});
});

test("one that somebody else has deleted isn't lost: it is saved as a new one", async () => {
  const page = await open(753);
  await act(async () => void fireEvent.click(screen.getByLabelText("Labels Bold")));
  page.routes["DELETE /api/v1/eformdefs/{}"]?.(1, {}, 753);
  await press("Save");
  await press(await screen.findByText("Save as a new eForm").then((one) => one.textContent ?? ""));
  await waitFor(() => expect(window.location.pathname).not.toBe("/setup/forms/eforms/753"));
  const sent = page.last(save)?.body;
  expect(sent).not.toHaveProperty("EFormDefNum");
  expect(sent?.Fields).toMatchObject([{ FieldType: "CheckBox" }]);
});

test("without the right one may look, and try it", async () => {
  await open(751, []);
  expect(screen.queryByRole("toolbar", { name: "What is chosen" })).toBeNull();
  await pick(/“Last name”/);
  option(/“Last name”/).focus();
  await key("Delete");
  expect(order()).toContain("[Last name]");
  expect(screen.getByLabelText<HTMLInputElement>(/^Description/).readOnly).toBe(true);
});
