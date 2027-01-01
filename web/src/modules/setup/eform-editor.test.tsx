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
  const spanish = [...language.options].find(({ text }) => text.startsWith("Spanish"))?.value;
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
  // One member at least, as the API wants it: as it is stored.
  expect(sent?.body?.EFormDef).toEqual({ Description: "Registration and insurance" });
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
  expect(
    question.getByText(/“How much\?”.*Forms that are filled stay as they are\. Forms that patients have begun/),
  ).toBeTruthy();
  await act(
    async () => void fireEvent.click(question.getByRole("button", { name: "Keep them, and show them always" })),
  );
  expect(order()).not.toContain("Do you smoke?");
  option(/“How much\?”$/);
  expect(
    screen.getByText(/^Forms that are filled stay as they are. Forms that patients have begun in their own app change/),
  ).toBeTruthy();
  await press("Undo");
  option(/“How much\?”\. Shows when/);
  await pick(/“Do you smoke\?”$/);
  await press("Delete");
  const again = within(await screen.findByRole("dialog"));
  await act(async () => void fireEvent.click(again.getByRole("button", { name: "Delete them too" })));
  await press("Save");
  // Answers of forms that somebody has begun would go: that is asked before, and no number is made up.
  const before = within(await screen.findByRole("dialog", { name: "Delete 2 questions?" }));
  expect(before.getByText(/“Do you smoke\?”, “How much\?”.*goes with its answer.*doesn't say how many/)).toBeTruthy();
  expect(last(save)).toBeUndefined();
  await act(async () => void fireEvent.click(before.getByRole("button", { name: "Save" })));
  await screen.findByText("The eForm is saved.");
  expect(numbers(last(save)?.body)).toEqual([8801, 8804, 8807, 8808, 8802, 8803, 8809]);
});

const yes = async (title: string) => {
  const question = within(await screen.findByRole("dialog", { name: title }));
  await act(async () => void fireEvent.click(question.getByRole("button", { name: "Save" })));
};

test("what is cut and pasted into the same layout stays the same question, and is a copy everywhere else", async () => {
  const { last } = await open();
  await pick(/^Radio Buttons/);
  await press("Cut");
  expect(screen.getByText(/^Forms that are filled stay as they are\./)).toBeTruthy();
  await pick(/“Signature”/);
  await press("Paste");
  // A second time it is another one.
  await press("Paste");
  await press("Save");
  await screen.findByText("The eForm is saved.");
  expect(numbers(last(save)?.body)).toEqual([8801, 8804, 8805, 8806, 8808, 8802, 8803, 8809, 8807, undefined]);
  expect(fieldsIn(last(save)?.body)[8]).toEqual({ EFormFieldDefNum: 8807 });
  // Undone it stands where it stood, and only once.
  await press("Undo");
  await press("Undo");
  await press("Undo");
  await press("Save");
  // The copy is stored by now, so it is one that goes.
  await yes("Delete 1 question?");
  await waitFor(() =>
    expect(numbers(last(save)?.body)).toEqual([8801, 8804, 8805, 8806, 8807, 8808, 8802, 8803, 8809]),
  );
  // What was cut, saved without it, is gone there: pasted later it is a new one.
  await pick(/“Last name”/);
  await press("Cut");
  await press("Save");
  await act(
    async () => void fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Save" })),
  );
  await waitFor(() => expect(numbers(last(save)?.body)).not.toContain(8804));
  await press("Paste");
  await press("Save");
  await waitFor(() => expect(numbers(last(save)?.body)).toContain(undefined));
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

const choose = (label: string | RegExp, text: RegExp) => {
  const field = screen.getByLabelText<HTMLSelectElement>(label);
  const value = [...field.options].find((one) => text.test(one.text))?.value;
  return act(async () => void fireEvent.change(field, { target: { value } }));
};
const tick = (label: string | RegExp) => act(async () => void fireEvent.click(screen.getByLabelText(label)));

test("a condition is set for one field and for a page, and nothing that would go in a circle is offered", async () => {
  const { last } = await open();
  await pick(/“Who told you\?”/);
  // The choice that isn't there any more stands there until it is taken away.
  await tick("A neighbor (no longer a choice)");
  const answers = within(screen.getByRole("group", { name: "when the answer is one of these" }));
  await act(async () => void fireEvent.click(answers.getByLabelText("A friend")));
  option(/“Who told you\?”\. Shows when “How did you hear of us\?” is A friend$/);
  expect(screen.queryByText("Look at these")).toBeNull();
  await expectNoAxeFaults();
  await pick(/“Do you smoke\?”$/);
  await choose("This field shows", /hear of us/);
  option(/^Check Box “Do you smoke\?”\. Shows when “How did you hear of us\?” isn't answered$/);
  await press("Save");
  // Once it stands at the fields that are to be mended, and it isn't sent.
  expect(await screen.findByText("Choose the answers by which “Do you smoke?” shows.")).toBeTruthy();
  expect(last(save)).toBeUndefined();
  await choose("This field shows", /^Always$/);
  await pick(/“Signature”/);
  await press("Choose page");
  expect(screen.getByText("For 2 fields at once.")).toBeTruthy();
  const offered = [...screen.getByLabelText<HTMLSelectElement>("They show").options].map(({ text }) => text);
  expect(offered).toEqual([
    "Always",
    "If the patient is a minor",
    "By the answer to “Do you smoke?” (Check Box)",
    "By the answer to “How did you hear of us?” (Radio Buttons)",
  ]);
  await choose("They show", /minor/);
  await press("Save");
  await screen.findByText("The eForm is saved.");
  const sent = fieldsIn(last(save)?.body);
  expect(sent.slice(-2)).toEqual(
    [8803, 8809].map((EFormFieldDefNum) => ({ EFormFieldDefNum, ConditionalParent: "{PatientIsMinor}" })),
  );
  expect(sent.find((one) => one.EFormFieldDefNum === 8808)).toEqual({
    EFormFieldDefNum: 8808,
    ConditionalValue: "A friend",
  });
});

test("while one tries the form, a condition that is changed counts at once, and the answers stay", async () => {
  await open();
  await tick("Try it");
  const trial = within(screen.getByRole("region", { name: "The form, to try out" }));
  await tick("Do you smoke?");
  expect(trial.getByLabelText("How much?")).toBeTruthy();
  await act(async () => trial.getByLabelText("How much?").focus());
  await choose("when the answer is", /^Not checked$/);
  expect(trial.queryByLabelText("How much?")).toBeNull();
  // It is still what is chosen, though it doesn't show now.
  await choose("This field shows", /^Always$/);
  expect(trial.getByLabelText("How much?")).toBeTruthy();
  expect(trial.getByLabelText<HTMLInputElement>("Do you smoke?").checked).toBe(true);
});

test("texts in another language beside the usual ones, with what lacks; an empty one takes the usual words", async () => {
  const { last } = await open();
  const counted = () => screen.getByText(/ are missing\./).textContent;
  await choose("Language", /^Spanish/);
  expect(counted()).toBe("6 of 7 are missing. A patient reads the usual words there.");
  await press("Next one that is missing");
  expect(order()).toContain("[Last name]");
  await pick(/^Radio Buttons/);
  const label = screen.getByLabelText("Label in Spanish");
  await act(async () => void fireEvent.change(label, { target: { value: "¿Cómo|?" } }));
  await act(async () => void fireEvent.blur(label));
  expect(screen.getByLabelText<HTMLInputElement>("Choice 1 in Spanish").value).toBe("A friend");
  expect(screen.getByText(/1 has the usual words/)).toBeTruthy();
  await act(
    async () => void fireEvent.change(screen.getByLabelText("Choice 1 in Spanish"), { target: { value: "Un amigo" } }),
  );
  expect(counted()).toMatch(/^5 of 7/);
  await expectNoAxeFaults();
  await press("Save");
  await screen.findByText("The eForm is saved.");
  expect(fieldsIn(last(save)?.body)[4]).toEqual({
    EFormFieldDefNum: 8807,
    Translations: [{ Language: "spa", Translation: "¿Cómo?|Un amigo|A sign" }],
  });
  await press("Take its Spanish texts away");
  expect(counted()).toMatch(/^6 of 7/);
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
  expect(Object.keys(page.last(save)?.body?.EFormDef ?? {})).toEqual(["Description"]);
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
