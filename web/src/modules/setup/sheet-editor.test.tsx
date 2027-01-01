// SPDX-License-Identifier: AGPL-3.0-or-later
// The page of one layout against the made-up ones: its properties, saving with its version, and a colleague who saves at the same time.
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import { examFields } from "./sheets/editor/ExamWord";
import { service } from "./sheets/editor/offered";
import { openAt } from "./testing";

giveSizes();
// The test's browser has no pointers of its own.
Element.prototype.setPointerCapture ??= () => {};

const save = "POST /api/v1/sheetdefs/Save";
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const press = (name: string | RegExp) => fireEvent.click(button(name));
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const open = async (number = 9501, has?: readonly string[]) => {
  const page = openAt(`/setup/forms/sheets/${number}`, has ? { has } : {});
  await screen.findByText("Properties");
  return page;
};
/** What a colleague saves beside this page. */
const colleague = (
  { routes }: Awaited<ReturnType<typeof open>>,
  number: number,
  to: object,
  without: readonly number[] = [],
) => {
  const now = routes[`GET /api/v1/sheetdefs/{}/Whole`]?.(1, {}, number) as { Fields: { SheetFieldDefNum: number }[] };
  const Fields = now.Fields.map(({ SheetFieldDefNum }) => ({ SheetFieldDefNum })).filter(
    ({ SheetFieldDefNum }) => !without.includes(SheetFieldDefNum),
  );
  routes[save]?.(1, { SheetDefNum: number, SheetDef: to, Fields });
};

test("the paper with its fields, in each language, and what nobody knows here is kept", async () => {
  await open();
  const paper = screen.getByRole("group", { name: /The layout on paper, with 6 fields/ });
  expect(within(paper).getByText("Welcome")).toBeTruthy();
  expect(within(paper).getByText("Kept as it is: SomethingNew")).toBeTruthy();
  expect(screen.getByText(/1 of them is of a kind that this page doesn't know/)).toBeTruthy();
  expect(await screen.findByText(/3 lines are missing/)).toBeTruthy();
  const language = screen.getByLabelText<HTMLSelectElement>("Language");
  fireEvent.change(language, {
    target: { value: [...language.options].find(({ text }) => text === "Spanish")?.value },
  });
  expect(screen.getByRole("group", { name: /with 2 fields/ }).textContent).toMatch(/Bienvenidos/);
  await expectNoAxeFaults();
});

test("only what has changed is sent, with the version, and every field is named", async () => {
  const { last } = await open();
  type(/^Description/, "Another name");
  type(/^Width/, "800");
  press("Save");
  await screen.findByText("The layout is saved.");
  const sent = last(save);
  expect(sent?.ifMatch).toBeTruthy();
  expect(sent?.body?.SheetDef).toEqual({ Description: "Another name", Width: 800 });
  expect(sent?.body?.Fields).toHaveLength(8);
  const fields = (sent?.body?.Fields ?? []) as object[];
  for (const one of fields) expect(Object.keys(one)).toEqual(["SheetFieldDefNum"]);
  expect(await screen.findByRole("heading", { level: 1, name: "Another name" })).toBeTruthy();
});

test("all letters smaller is one step, which is undone and done again", async () => {
  const { last } = await open();
  press("All letters smaller");
  expect(screen.getByLabelText<HTMLInputElement>(/^Font size/).value).toBe("8.5");
  fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
  expect(screen.getByLabelText<HTMLInputElement>(/^Font size/).value).toBe("9");
  expect(button("Save").getAttribute("aria-disabled")).toBe("true");
  press("Redo");
  press("Save");
  await screen.findByText("The layout is saved.");
  expect(last(save)?.body?.Fields).toContainEqual({ SheetFieldDefNum: 9601, FontSize: 15.5 });
  expect(last(save)?.body?.Fields).toContainEqual({ SheetFieldDefNum: 9608 });
});

test("a page that is too low, a wrong size and a page too many aren't saved, and say why", async () => {
  const { last } = await open();
  type(/^Height/, "300");
  expect(await screen.findByText(/At least 381/)).toBeTruthy();
  press("Save");
  expect(await screen.findByText("Please fix data entry errors first.")).toBeTruthy();
  type(/^Height/, "abc");
  expect(await screen.findByText(/From 10 to 5000/)).toBeTruthy();
  expect(last(save)).toBeUndefined();
  type(/^Height/, "1100");
  press("Add page");
  expect(screen.getByText("Pages: 2")).toBeTruthy();
  press("Remove page");
  expect(screen.getByText("Pages: 1")).toBeTruthy();
});

test("a colleague saves at the same time: what each of both has changed stands there, and is saved again", async () => {
  const page = await open();
  type(/^Description/, "Mine");
  colleague(page, 9501, { Width: 700 });
  press("Save");
  expect(await screen.findByText(/What you both changed stands here now/)).toBeTruthy();
  expect(screen.getByLabelText<HTMLInputElement>(/^Width/).value).toBe("700");
  expect(screen.getByLabelText<HTMLInputElement>(/^Description/).value).toBe("Mine");
  press("Save");
  await screen.findByText("The layout is saved.");
  expect(page.last(save)?.body?.SheetDef).toEqual({ Description: "Mine" });
});

test("where both changed the same, both stand beside each other, and nothing is saved before one has chosen", async () => {
  const page = await open();
  type(/^Description/, "Mine");
  colleague(page, 9501, { Description: "Theirs" });
  press("Save");
  const table = (await screen.findByText("You both changed this")).closest("section") as HTMLElement;
  expect(within(table).getByText("Mine")).toBeTruthy();
  await expectNoAxeFaults();
  const before = page.asked.filter(({ name }) => name === save).length;
  press("Save");
  expect(await screen.findByText(/Choose first/)).toBeTruthy();
  expect(page.asked.filter(({ name }) => name === save)).toHaveLength(before);
  fireEvent.click(within(table).getByRole("button", { name: /^Take theirs/ }));
  expect(screen.queryByText("You both changed this")).toBeNull();
  expect(screen.getByLabelText<HTMLInputElement>(/^Description/).value).toBe("Theirs");
});

test("an answer is lost: the same save goes once more, and then what was typed since", async () => {
  const page = await open();
  const real = globalThis.fetch;
  const sent: { key: string | null; body: string }[] = [];
  let isLost = true;
  vi.stubGlobal("fetch", async (to: string, how: RequestInit = {}) => {
    const answer = await real(to, how);
    if (!to.endsWith("/sheetdefs/Save")) return answer;
    sent.push({ key: new Headers(how.headers).get("Idempotency-Key"), body: String(how.body) });
    if (!isLost) return answer;
    isLost = false;
    throw new TypeError("The network is gone");
  });
  // The server knows the key, and gives the first answer again.
  const first = page.routes[save];
  const answers = new Map<string, unknown>();
  page.routes[save] = (user, given, ...others) => {
    const key = JSON.stringify(given);
    if (!answers.has(key)) answers.set(key, first?.(user, given, ...others));
    return answers.get(key);
  };
  type(/^Description/, "First");
  press("Save");
  await waitFor(() => expect(sent).toHaveLength(1));
  await waitFor(() => expect(button("Save").getAttribute("aria-busy")).not.toBe("true"));
  type(/^Width/, "800");
  press("Save");
  await screen.findByText("The layout is saved.");
  expect(sent).toHaveLength(3);
  expect(sent[1]).toEqual(sent[0]);
  expect(sent[2]?.key).not.toBe(sent[0]?.key);
  expect(JSON.parse(sent[2]?.body ?? "{}").SheetDef).toEqual({ Width: 800 });
  expect(button("Save").getAttribute("aria-disabled")).toBe("true");
});

test("somebody has deleted it meanwhile: what one has isn't lost", async () => {
  const page = await open();
  type(/^Description/, "Still here");
  page.routes["DELETE /api/v1/sheetdefs/{}"]?.(1, {}, 9501);
  press("Save");
  fireEvent.click(await screen.findByRole("button", { name: "Save as a new layout" }));
  await waitFor(() => expect(location.pathname).not.toMatch(/9501$/));
  const sent = page.last(save)?.body;
  expect(sent).not.toHaveProperty("SheetDefNum");
  expect(sent?.Fields).toHaveLength(8);
  expect(await screen.findByRole("heading", { level: 1, name: "Still here" })).toBeTruthy();
});

test("who leaves with something unsaved is asked", async () => {
  await open();
  type(/^Description/, "Not saved");
  fireEvent.click(screen.getByRole("link", { name: /All layouts/ }));
  const question = await screen.findByRole("dialog", { name: "Leave without saving?" });
  fireEvent.click(within(question).getByRole("button", { name: "Stay" }));
  expect(screen.getByLabelText<HTMLInputElement>(/^Description/).value).toBe("Not saved");
});

test("without Setup one can look and change nothing", async () => {
  const { last } = await open(9501, []);
  expect(screen.getByLabelText<HTMLInputElement>(/^Description/).readOnly).toBe(true);
  press("All letters smaller");
  press("Add page");
  expect(screen.getByText("Pages: 1")).toBeTruthy();
  expect(last(save)).toBeUndefined();
});

test("a new one: its kind brings its paper and its name, and it opens", async () => {
  const { last } = openAt("/setup/forms");
  await screen.findByRole("table", { name: "Sheets" });
  fireEvent.click(screen.getAllByRole("button", { name: "Add" })[0] as HTMLElement);
  const kind = await screen.findByLabelText<HTMLSelectElement>(/^Kind/, { selector: "[data-panel] select" });
  press("Save");
  expect(await screen.findByText("Choose a kind first.")).toBeTruthy();
  fireEvent.change(kind, { target: { value: [...kind.options].find(({ text }) => text === "Label Patient")?.value } });
  await expectNoAxeFaults();
  press("Save");
  await screen.findByText("Properties");
  expect(last(save)?.body).toEqual({
    SheetDef: {
      SheetType: "LabelPatient",
      Description: "Label Patient",
      FontName: "Microsoft Sans Serif",
      FontSize: 12,
      Width: 108,
      Height: 346,
      IsLandscape: true,
      PageCount: 1,
    },
    Fields: [],
  });
  expect(location.pathname).toMatch(/^\/setup\/forms\/sheets\/\d+$/);
  expect(button("Add page").getAttribute("aria-disabled")).toBe("true");
});

// ---- Fields ------------------------------------------------------------------------------------------------------------------------------

const onPaper = (name: RegExp) =>
  within(screen.getByRole("group", { name: /The layout on paper/ })).getByRole("button", { name });
const key = (name: RegExp, pressed: string, more: object = {}) => {
  const one = onPaper(name);
  one.focus();
  fireEvent.keyDown(one, { key: pressed, ...more });
};
const sentFields = (page: Awaited<ReturnType<typeof open>>) =>
  (page.last(save)?.body?.Fields ?? []) as { SheetFieldDefNum?: number }[];
const areNew = (fields: readonly object[]) => fields.filter((one) => !("SheetFieldDefNum" in one));

test("by keyboard: a field is chosen, moved, sized, and both are undone", async () => {
  const page = await open();
  key(/Welcome/, " ");
  expect(onPaper(/Welcome/).getAttribute("aria-pressed")).toBe("true");
  key(/Welcome/, "ArrowRight");
  key(/Welcome/, "ArrowRight");
  key(/Welcome/, "ArrowDown", { shiftKey: true });
  key(/Welcome/, "ArrowRight", { altKey: true, shiftKey: true });
  expect(screen.getByText(/52 across, 60 down, 210 wide/)).toBeTruthy();
  await expectNoAxeFaults();
  press("Save");
  await screen.findByText("The layout is saved.");
  const sent = sentFields(page).find((one) => one.SheetFieldDefNum === 9601);
  expect(sent).toEqual({ SheetFieldDefNum: 9601, XPos: 52, YPos: 60, Width: 210 });
  // The page reads it once more then, and doesn't take its own save for somebody else's: the steps are still there.
  const reads = () => page.asked.filter(({ name }) => name === "GET /api/v1/sheetdefs/{}/Whole").length;
  await waitFor(() => expect(reads()).toBe(2));
  await act(async () => {});
  // All moves in a row are one step, and the sizing is another.
  press("Undo");
  press("Undo");
  expect(onPaper(/Welcome/).getAttribute("aria-label")).toMatch(/50 across, 50 down/);
});

test("with the mouse: what is dragged over the edge stays on the paper, and what nobody knows isn't moved by chance", async () => {
  await open();
  const paper = screen.getByRole("group", { name: /The layout on paper/ });
  const drag = (from: Element, x: number, y: number) => {
    fireEvent.pointerDown(from, { button: 0, pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(paper, { pointerId: 1, clientX: 100 + x, clientY: 100 + y, altKey: true });
    fireEvent.pointerUp(paper, { pointerId: 1, clientX: 100 + x, clientY: 100 + y });
  };
  drag(onPaper(/Welcome/), 30, 15);
  expect(onPaper(/Welcome/).getAttribute("aria-label")).toMatch(/80 across, 65 down/);
  drag(onPaper(/Welcome/), -900, 0);
  expect(onPaper(/Welcome/).getAttribute("aria-label")).toMatch(/ 0 across, 65 down/);
  drag(onPaper(/later/), 30, 30);
  expect(onPaper(/later/).getAttribute("aria-label")).toMatch(/50 across, 260 down/);
});

test("several at once: copied, pasted and deleted, and nothing else goes", async () => {
  const page = await open();
  const list = screen.getByRole("listbox", { name: "Fields" });
  fireEvent.click(within(list).getByRole("option", { name: /Welcome/ }));
  fireEvent.click(within(list).getByRole("option", { name: /FName/ }), { ctrlKey: true });
  press("Copy");
  press("Paste");
  expect(within(list).getAllByRole("option")).toHaveLength(8);
  press("Delete");
  expect(within(list).getAllByRole("option")).toHaveLength(6);
  press("Undo");
  press("Save");
  await screen.findByText("The layout is saved.");
  // In the other language too, as both were added in the usual one.
  expect(sentFields(page)).toHaveLength(12);
  expect(areNew(sentFields(page))).toMatchObject([
    { FieldType: "StaticText", FieldValue: "Welcome", XPos: 60, YPos: 60, Language: "" },
    { FieldType: "InputField", FieldName: "FName", XPos: 60, YPos: 130, Language: "" },
    { FieldType: "StaticText", FieldValue: "Welcome", XPos: 60, YPos: 60, Language: "spa" },
    { FieldType: "InputField", FieldName: "FName", XPos: 60, YPos: 130, Language: "spa" },
  ]);
});

test("a new text: placed, written, and its line ends are those of the Windows app", async () => {
  const page = await open(9504);
  press("Add");
  fireEvent.click(await screen.findByRole("menuitem", { name: /^Fixed text/ }));
  press("Put it in the middle");
  fireEvent.change(await screen.findByLabelText("Words"), { target: { value: "one\ntwo" } });
  press("Fit height");
  expect(screen.queryByText(/lines? (is|are) missing/)).toBeNull();
  press("Save");
  await screen.findByText("The layout is saved.");
  expect(areNew(sentFields(page))).toMatchObject([
    { FieldType: "StaticText", FieldValue: "one\r\ntwo", IsLocked: true, Language: "" },
  ]);
  // It has its number now: saved again, it isn't made twice.
  fireEvent.change(screen.getByLabelText("Words"), { target: { value: "three" } });
  press("Save");
  await waitFor(() => expect(areNew(sentFields(page))).toEqual([]));
  expect(sentFields(page)).toHaveLength(3);
});

test("what has no words holds the save up, is named, and a click goes there", async () => {
  const { last } = await open();
  key(/Welcome/, " ");
  fireEvent.change(screen.getByLabelText("Words"), { target: { value: "" } });
  press("Save");
  fireEvent.click(await screen.findByRole("button", { name: /It has no words/ }));
  expect(last(save)).toBeUndefined();
});

test("without Setup a field is looked at, and nothing moves it", async () => {
  await open(9501, []);
  key(/Welcome/, " ");
  key(/Welcome/, "ArrowRight");
  key(/Welcome/, "Delete");
  expect(onPaper(/Welcome/).getAttribute("aria-label")).toMatch(/50 across, 50 down/);
  expect(screen.getByLabelText<HTMLTextAreaElement>("Words").readOnly).toBe(true);
});

test("fields of public health: named before they go, out of it once it is saved, and back with Undo", async () => {
  const page = openAt("/setup/forms/sheets/9501");
  const hidden = { PrefName: "EasyHidePublicHealth", ValueString: "1" };
  page.lists.Prefs?.unshift(hidden);
  page.routes[save]?.(1, {
    SheetDefNum: 9501,
    SheetDef: {},
    Fields: [
      { SheetFieldDefNum: 9601 },
      { FieldType: "ComboBox", FieldName: "Gender Identity", Width: 90, Height: 20 },
    ],
  });
  await screen.findByText("Properties");
  type(/^Description/, "New");
  press("Save");
  const question = await screen.findByRole("dialog", { name: "Save without them?" });
  expect(question.textContent).toMatch(/1 field of public health is taken out.*Gender Identity/);
  fireEvent.click(within(question).getByRole("button", { name: "Cancel" }));
  expect(page.last(save)).toBeUndefined();
  press("Save");
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Save" }));
  await screen.findByText(/The layout is saved\. 1 field of public health is taken out/);
  expect(sentFields(page)).toEqual([{ SheetFieldDefNum: 9601 }]);
  press("Undo");
  expect(onPaper(/Gender Identity/)).toBeTruthy();
});

test("what the server offers: printed fields and words in brackets, once it says them", async () => {
  service.read = async ({ SheetType }) =>
    ({
      BuiltIn: [],
      ...(SheetType && {
        SheetType,
        FieldTypes: ["StaticText", "OutputText", "Line", "Rectangle", "Image"],
        OutputTexts: ["patient.nameFL"],
        Words: ["nameFL"],
        HiddenWithPublicHealth: [],
        HasExamWords: false,
      }),
    }) as unknown as Awaited<ReturnType<NonNullable<typeof service.read>>>;
  try {
    await open();
    key(/Welcome/, " ");
    press("Insert a field");
    fireEvent.click(await screen.findByRole("menuitem", { name: "nameFL" }));
    expect(screen.getByLabelText<HTMLTextAreaElement>("Words").value).toContain("[nameFL]");
    press("Add");
    fireEvent.click(await screen.findByRole("menuitem", { name: /^Printed field/ }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "patient.nameFL" }));
    press("Put it in the middle");
    await waitFor(() => expect(onPaper(/patient\.nameFL/)).toBeTruthy());
  } finally {
    service.read = null;
  }
});

/** What the server says of a patient form, as far as these tests need it. */
const offersForms = (more: object = {}) => {
  service.read = async ({ SheetType }) =>
    ({
      BuiltIn: [],
      ...(SheetType && {
        SheetType,
        FieldTypes: ["StaticText", "InputField", "CheckBox", "ComboBox", "SigBox", "Line", "Rectangle", "Image"],
        OutputTexts: [],
        InputFields: ["FName", "LName", "misc"],
        CheckBoxes: [
          { FieldName: "misc", Values: [] },
          { FieldName: "Gender", Values: ["Male", "Female"] },
        ],
        ComboBoxLists: [{ Name: "Patient Grade", FieldName: "GradeLevel", Options: ["First", "Second"] }],
        Words: [],
        HiddenWithPublicHealth: [],
        HasExamWords: false,
        ...more,
      }),
    }) as unknown as Awaited<ReturnType<NonNullable<typeof service.read>>>;
};
const addOne = async (kind: RegExp, name?: string) => {
  press("Add");
  fireEvent.click(await screen.findByRole("menuitem", { name: kind }));
  if (name) fireEvent.click(await screen.findByRole("menuitem", { name }));
  press("Put it in the middle");
};

test("boxes of a group: added one by one, and required and captioned together", async () => {
  offersForms();
  try {
    const page = await open();
    await addOne(/^Check box/, "Gender: Male");
    await waitFor(() => expect(onPaper(/Check box Gender/)).toBeTruthy());
    fireEvent.click(screen.getByLabelText("Required"));
    type("Caption of the group on phones", "Your gender");
    fireEvent.blur(screen.getByLabelText("Caption of the group on phones"));
    type("Down", "700");
    await addOne(/^Check box/, "Gender: Female");
    // It takes over what the other one has.
    expect(await screen.findByLabelText<HTMLInputElement>("Required: one of these 2 boxes")).toHaveProperty(
      "checked",
      true,
    );
    expect(screen.getByLabelText<HTMLInputElement>("Caption of the group on phones").value).toBe("Your gender");
    fireEvent.click(screen.getByLabelText("Required: one of these 2 boxes"));
    await expectNoAxeFaults();
    press("Save");
    await screen.findByText(/^The layout is saved/);
    const boxes = ((page.last(save)?.body?.Fields ?? []) as { FieldName?: string }[]).filter(
      ({ FieldName }) => FieldName === "Gender",
    );
    // Two in the usual language, and the same in the other one.
    expect(boxes).toHaveLength(4);
    for (const one of boxes.slice(0, 1)) expect(one).toMatchObject({ UiLabelMobile: "Your gender", IsRequired: false });
  } finally {
    service.read = null;
  }
});

test("a list: its choices in their order, one of the program's, and nothing that can't be stored", async () => {
  offersForms();
  try {
    const page = await open();
    await addOne(/^List/, "With your own choices");
    const choice = await screen.findByLabelText("New choice");
    const write = (text: string) => {
      fireEvent.change(choice, { target: { value: text } });
      fireEvent.keyDown(choice, { key: "Enter" });
    };
    write("One|two");
    expect(screen.getByText(/can't have a semicolon or a vertical bar/)).toBeTruthy();
    write("One");
    write("Two");
    press("Two up");
    expect(screen.getByLabelText<HTMLInputElement>("Choice 1").value).toBe("Two");
    press("Take One away");
    press("Take one of the program's lists");
    fireEvent.click(await screen.findByRole("menuitem", { name: "Patient Grade" }));
    await expectNoAxeFaults();
    press("Save");
    await screen.findByText(/^The layout is saved/);
    const Fields = (page.last(save)?.body?.Fields ?? []) as { FieldType?: string }[];
    expect(Fields.find(({ FieldType }) => FieldType === "ComboBox")).toMatchObject({
      FieldName: "GradeLevel",
      FieldValue: ";First|Second",
    });
  } finally {
    service.read = null;
  }
});

test("the order of the Tab key: by clicks or Enter, one after the other", async () => {
  await open();
  press("Tab key order");
  const name = onPaper(/FName/) as Element;
  expect(name.getAttribute("aria-label")).toMatch(/no number/);
  fireEvent.keyDown(name, { key: "Enter" });
  expect(screen.getByText(/FName is number 1/)).toBeTruthy();
  expect(onPaper(/FName.*number 1/)).toBeTruthy();
  // A signature is no place for the Tab key.
  fireEvent.keyDown(onPaper(/Signature/) as Element, { key: "Enter" });
  expect(screen.getByText(/has no place in the order/)).toBeTruthy();
  await expectNoAxeFaults();
  press("No order: from top to bottom");
  expect(onPaper(/FName.*no number/)).toBeTruthy();
  press("Done");
  expect(screen.queryByText(/Click the fields in the order/)).toBeNull();
});

test("two that print on each other: marked and said, and it can be saved", async () => {
  await open();
  key(/FName/, " ");
  expect(screen.queryByText("To look at")).toBeNull();
  type("Down", "52");
  expect(await screen.findByText(/Welcome.* and .*FName lie on each other, and print on each other/)).toBeTruthy();
  await expectNoAxeFaults();
  press("Save");
  await screen.findByText(/^The layout is saved/);
  // Once it is stored so, nobody is told again.
  await waitFor(() => expect(screen.queryByText("To look at")).toBeNull());
});

const speak = (name: string) => {
  const choice = screen.getByLabelText<HTMLSelectElement>("Language");
  const value = [...choice.options].find(({ text }) => text === name)?.value;
  fireEvent.change(choice, { target: { value } });
};
test("a language: added as a copy, translated by itself, counted, and taken away with its fields after a question", async () => {
  const page = openAt("/setup/forms/sheets/9501");
  page.lists.Prefs?.unshift({ PrefName: "LanguagesUsedByPatients", ValueString: "spa,vie,Declined to Specify" });
  await screen.findByText("Properties");
  press("Languages");
  expect(screen.queryByRole("menuitem", { name: /Declined/ })).toBeNull();
  fireEvent.click(await screen.findByRole("menuitem", { name: "Add Vietnamese" }));
  expect(await screen.findByText(/2 texts still stand there as in the usual language/)).toBeTruthy();
  await expectNoAxeFaults();
  // What one translates stays in that language.
  key(/Welcome/, " ");
  type("Words", "Xin chào");
  expect(await screen.findByText(/1 text still stands there/)).toBeTruthy();
  speak("Default");
  expect(onPaper(/Welcome/)).toBeTruthy();
  // What is changed in the usual one goes along where it is still the same.
  key(/FName/, " ");
  type("Down", "130");
  speak("Vietnamese");
  expect(onPaper(/FName.*130 down/)).toBeTruthy();
  press("Languages");
  fireEvent.click(await screen.findByRole("menuitem", { name: "Take Vietnamese away" }));
  const dialog = await screen.findByRole("dialog");
  expect(dialog.textContent).toMatch(/its 6 fields are taken away/);
  fireEvent.click(within(dialog).getByRole("button", { name: "Take it away" }));
  await waitFor(() => expect(screen.queryByText("Vietnamese")).toBeNull());
  press("Save");
  await screen.findByText("The layout is saved.");
  expect(JSON.stringify(sentFields(page))).not.toContain("vie");
});

test("on a phone: a list with its headers, moved by key, and with a caption beside it", async () => {
  const page = await open();
  fireEvent.click(screen.getByRole("radio", { name: "Phone" }));
  const list = await screen.findByRole("table", { name: "The form on a phone" });
  const names = () =>
    within(list)
      .getAllByRole("button", { name: /^Move / })
      .map((one) => one.getAttribute("aria-label")?.replace(/^Move (.*): .*/, "$1"));
  // Nobody has set an order yet.
  expect(names()).toEqual(["Your signature", "First name"]);
  await expectNoAxeFaults();
  type("New header", "About you");
  press("Add header");
  await waitFor(() => expect(names()).toEqual(["About you", "Your signature", "First name"]));
  fireEvent.keyDown(within(list).getByRole("button", { name: /^Move Your signature/ }), {
    key: "ArrowDown",
    altKey: true,
  });
  expect(names()).toEqual(["About you", "First name", "Your signature"]);
  expect(screen.getByText(/Your signature: place 3 of 3/)).toBeTruthy();
  fireEvent.click(within(list).getByRole("button", { name: /^First name/ }));
  type("Caption on phones", "Your first name");
  fireEvent.blur(screen.getByLabelText("Caption on phones"));
  expect(names()).toContain("Your first name");
  press("Save");
  await screen.findByText("The layout is saved.");
  const sent = sentFields(page);
  expect(sent.find(({ SheetFieldDefNum }) => SheetFieldDefNum === 9602)).toMatchObject({
    TabOrderMobile: 2,
    UiLabelMobile: "Your first name",
  });
  expect(areNew(sent)).toMatchObject([
    { FieldType: "MobileHeader", UiLabelMobile: "About you", TabOrderMobile: 1, Language: "" },
    { FieldType: "MobileHeader", Language: "spa" },
  ]);
});

test("a table: added in its size, with its columns to read, and it says what can't be set", async () => {
  offersForms({
    FieldTypes: ["StaticText", "Grid", "Special"],
    Grids: [
      {
        FieldName: "StatementAging",
        Width: 300,
        Height: 30,
        Columns: [{ Name: "Age00to30", Heading: "0-30", Width: 300 }],
        CanChangeGrowth: false,
      },
    ],
    Specials: [{ FieldName: "InserterBarcode", Width: 90, Height: 200, IsSizeFixed: true, KeepsShape: false }],
    ScreenCharts: [],
  });
  try {
    const page = await open(9503);
    expect(screen.queryByRole("menuitem", { name: /^Check box/ })).toBeNull();
    await addOne(/^Table/, "StatementAging");
    const columns = await screen.findByRole("table", { name: "Columns of StatementAging" });
    expect(columns.textContent).toContain("0-30");
    const inCard = (label: string) =>
      within(document.querySelector("[data-field-card]") as HTMLElement).getByLabelText<HTMLInputElement>(label);
    expect(inCard("Width").readOnly).toBe(true);
    await expectNoAxeFaults();
    await addOne(/^Special field/, "InserterBarcode");
    await waitFor(() => expect(onPaper(/InserterBarcode/)).toBeTruthy());
    expect(inCard("Height").readOnly).toBe(true);
    press("Save");
    await screen.findByText("The layout is saved.");
    expect(areNew(sentFields(page))).toMatchObject([
      { FieldType: "Grid", FieldName: "StatementAging", Width: 300, GrowthBehavior: "DownGlobal" },
      { FieldType: "Special", FieldName: "InserterBarcode", Width: 90, Height: 200 },
    ]);
  } finally {
    service.read = null;
  }
});

test("who signs in a box: said as long as the patient would sign all, and set beside it", async () => {
  const page = openAt("/setup/forms/sheets/9501");
  const box = { FieldType: "SigBox", FieldName: "", Language: "", XPos: 40, YPos: 600, Width: 300, Height: 60 };
  const whole = page.routes["GET /api/v1/sheetdefs/{}/Whole"]?.(1, {}, 9501) as {
    Fields: { SheetFieldDefNum: number }[];
  };
  const Fields = whole.Fields.map(({ SheetFieldDefNum }) => ({ SheetFieldDefNum }));
  page.routes[save]?.(
    1,
    { SheetDefNum: 9501, SheetDef: {}, Fields: [...Fields, { ...box, FieldName: "second" }] },
    undefined,
    page.etagOf("sheetdefs", 9501),
  );
  await screen.findByText("Properties");
  const told = /none is the practice's: the patient will be asked to sign all of them/;
  fireEvent.click(await screen.findByRole("button", { name: told }));
  const choice = screen.getByLabelText<HTMLSelectElement>("Who signs here");
  const value = [...choice.options].find(({ text }) => text === "The dentist")?.value;
  fireEvent.change(choice, { target: { value } });
  await waitFor(() => expect(screen.queryByRole("button", { name: told })).toBeNull());
  await expectNoAxeFaults();
  press("Save");
  await screen.findByText("The layout is saved.");
  expect(JSON.stringify(sentFields(page))).toContain("_dentist_signature");
});

test("Show: kinds of fields are out of view while one works, go with nothing, and come back when one is added", async () => {
  await open();
  const paper = () => screen.getByRole("group", { name: /^The layout on paper/ });
  const all = within(paper()).getAllByRole("button").length;
  press("Show");
  fireEvent.click(await screen.findByRole("menuitemcheckbox", { name: "Fixed text" }));
  const left = within(paper()).queryAllByRole("button").length;
  expect(left).toBeLessThan(all);
  expect(screen.queryByRole("option", { name: /Welcome/ })).toBeNull();
  // Not one of the layout's fields is gone by it, and nothing is there to be saved.
  expect(screen.getByText(/8 fields in all languages/)).toBeTruthy();
  expect(button("Save").getAttribute("aria-disabled")).toBe("true");
  await expectNoAxeFaults();
  fireEvent.click(screen.getByRole("menuitem", { name: "None" }));
  expect(within(paper()).queryAllByRole("button")).toHaveLength(0);
  fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
  expect(button(`Show (${all} hidden)`)).toBeTruthy();
  press("Add");
  fireEvent.click(await screen.findByRole("menuitem", { name: "Fixed text" }));
  press("Put it in the middle");
  expect(await screen.findByRole("option", { name: /Welcome/ })).toBeTruthy();
  expect(screen.getByRole("option", { name: /New text/ }).getAttribute("aria-selected")).toBe("true");
});

test("Alt and a click put down what was copied, as often as one likes; on a field too, but not while one drags it", async () => {
  const page = await open();
  // The paper is as large here as it is.
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 850, 1100));
  const paper = screen.getByRole("group", { name: /^The layout on paper/ });
  const at = (x: number, y: number) => ({ button: 0, pointerId: 1, clientX: x, clientY: y, altKey: true });
  const count = () => within(screen.getByRole("listbox", { name: "Fields" })).getAllByRole("option").length;
  key(/FName/, " ");
  press("Copy");
  fireEvent.pointerDown(paper, at(300, 500));
  fireEvent.pointerDown(paper, at(300, 600));
  expect(count()).toBe(8);
  const field = within(paper).getByRole("button", { name: /Welcome/ });
  fireEvent.pointerDown(field, at(60, 55));
  fireEvent.pointerUp(paper, at(60, 55));
  expect(count()).toBe(9);
  fireEvent.pointerDown(field, at(60, 55));
  fireEvent.pointerMove(paper, at(90, 95));
  fireEvent.pointerUp(paper, at(90, 95));
  expect(count()).toBe(9);
  vi.restoreAllMocks();
  press("Save");
  await screen.findByText(/^The layout is saved/);
  const places = areNew(sentFields(page)).filter((one) => "Language" in one && one.Language === "");
  expect(places).toMatchObject([
    { FieldName: "FName", XPos: 300, YPos: 500 },
    { FieldName: "FName", XPos: 300, YPos: 600 },
    { FieldName: "FName", XPos: 60, YPos: 55 },
  ]);
});

test("something on the barcode of a statement: asked at Save, once for the same fields", async () => {
  const page = await open(9503);
  const put = (what: string, FieldName: string, place: object) =>
    page.routes[save]?.(1, {
      SheetDefNum: 9503,
      SheetDef: {},
      Fields: [
        { SheetFieldDefNum: 9621 },
        {
          FieldType: what,
          FieldName,
          FieldValue: "",
          Width: 200,
          Height: 25,
          XPos: 500,
          YPos: 30,
          Language: "",
          ...place,
        },
      ],
    });
  await page.theySave("sheetdef.updated", () => put("Special", "StatementInserterBarcode", {}));
  await screen.findByRole("option", { name: /StatementInserterBarcode/ });
  press("Add");
  fireEvent.click(await screen.findByRole("menuitem", { name: "Line" }));
  press("Put it in the middle");
  type("Across", "520");
  type("Down", "40");
  press("Save");
  const dialog = await screen.findByRole("dialog");
  expect(dialog.textContent).toMatch(/inserter's barcode.*On it: Line/);
  fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
  expect(page.last(save)).toBeUndefined();
  press("Save");
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Save" }));
  await screen.findByText(/^The layout is saved/);
});

test("the ways by mouse and keys are there to read, and the revision stands at the properties", async () => {
  await open();
  press("Mouse and keys");
  expect(screen.getByText("Put down what was copied")).toBeTruthy();
  expect(screen.getByText(/It never changes\. Revision 3\./)).toBeTruthy();
  await expectNoAxeFaults();
});

test("a new picture: sent with its sum, placed in its own size, and its height follows its width", async () => {
  const page = await open(9504);
  const names: string[] = [];
  const sums: string[] = [];
  page.routes["GET /api/v1/practicefiles"] = () => ({
    Items: names.map((Name) => ({ Name, Size: 3, ModifiedAt: null })),
  });
  page.routes["GET /api/v1/practicefiles/File"] = () => new Blob(["abc"], { type: "image/png" });
  page.routes["POST /api/v1/practicefiles/Files"] = (_user, given) => {
    const form = given as unknown as FormData;
    const file = form.get("File") as File;
    sums.push((form.get("About") as Blob).type);
    if (file.name === "taken.png") throw Object.assign(new Error("It is there"), { status: 409, code: "name_in_use" });
    names.push(file.name);
    return { Name: file.name, Size: 3, ModifiedAt: null };
  };
  URL.createObjectURL ??= () => "blob:made-up";
  URL.revokeObjectURL ??= () => {};
  vi.stubGlobal("createImageBitmap", async (file: File) => {
    if (file.name?.startsWith("odd")) throw new Error("no picture");
    return { width: 1700, height: 850 };
  });
  press("Add");
  fireEvent.click(await screen.findByRole("menuitem", { name: "Picture" }));
  press("Put it in the middle");
  const give = (name: string) =>
    fireEvent.change(screen.getByLabelText("File of a picture"), { target: { files: [new File(["abc"], name)] } });
  give("words.txt");
  expect(await screen.findByText(/words.txt isn't added. A picture's name ends with/)).toBeTruthy();
  give("odd.png");
  expect(await screen.findByText(/odd.png isn't added. It can't be read as a picture/)).toBeTruthy();
  expect(sums).toEqual([]);
  give("taken.png");
  expect(await screen.findByText(/Another picture has this name already/)).toBeTruthy();
  give("made-up.png");
  expect(await screen.findByText(/made-up.png is added to the practice's pictures/)).toBeTruthy();
  expect(sums).toEqual(["application/json", "application/json"]);
  // Twice as wide as the page: as wide as the page, in its own shape.
  const own = () => within(document.querySelector<HTMLElement>("[data-field-card]") as HTMLElement);
  const value = (label: string) => own().getByLabelText<HTMLInputElement>(label).value;
  expect([value("Width"), value("Height")]).toEqual(["650", "325"]);
  await waitFor(() =>
    expect(own().getByRole("button", { name: "Its own size" }).getAttribute("aria-disabled")).not.toBe("true"),
  );
  fireEvent.change(own().getByLabelText("Width"), { target: { value: "300" } });
  expect(value("Height")).toBe("150");
  fireEvent.click(own().getByLabelText("Width and height keep its shape"));
  fireEvent.change(own().getByLabelText("Height"), { target: { value: "60" } });
  expect([value("Width"), value("Height")]).toEqual(["300", "60"]);
  await expectNoAxeFaults();
  vi.unstubAllGlobals();
});

test("a field of an exam sheet: its exam and its name, as a word in brackets where the cursor stands", async () => {
  offersForms({ HasExamWords: true });
  try {
    await open();
    key(/Welcome/, " ");
    press("Insert a field");
    fireEvent.click(await screen.findByRole("menuitem", { name: "A field of an exam sheet" }));
    const own = within(await screen.findByRole("group", { name: "A field of an exam sheet" }));
    fireEvent.click(own.getByRole("button", { name: /^Insert/ }));
    expect(screen.getByLabelText<HTMLTextAreaElement>("Words").value).toBe("Welcome");
    fireEvent.change(own.getByLabelText("Its field"), { target: { value: "Made-up answer" } });
    await expectNoAxeFaults();
    fireEvent.click(own.getByRole("button", { name: "Insert" }));
    expect(screen.getByLabelText<HTMLTextAreaElement>("Words").value).toMatch(
      /^(Welcome)?\[ExamSheet:Made-up exam;Made-up answer\](Welcome)?$/,
    );
    expect(screen.queryByRole("group", { name: "A field of an exam sheet" })).toBeNull();
  } finally {
    service.read = null;
  }
});

test("what can be asked of an exam, each name once", () => {
  const field = (FieldType: "CheckBox" | "InputField" | "ComboBox" | "StaticText", FieldName: string, more = {}) => ({
    FieldType,
    FieldName,
    ...more,
  });
  expect(
    examFields([
      field("InputField", "misc", { ReportableName: "Story" }),
      field("InputField", "misc"),
      field("CheckBox", "misc", { RadioButtonGroup: "Race", ReportableName: "first" }),
      field("CheckBox", "misc", { RadioButtonGroup: "Race", ReportableName: "second" }),
      field("CheckBox", "Gender", { RadioButtonValue: "Male" }),
      field("ComboBox", "", { ReportableName: "Grade" }),
      field("ComboBox", ""),
      field("StaticText", "Words"),
    ]),
  ).toEqual(["Gender", "Grade", "Race", "Story"]);
});

test("an allergy that the practice's list lacks: marked, and added to the list by a press", async () => {
  const page = await open(9504, ["Setup", "AllergyDefEdit"]);
  const whole = page.routes["GET /api/v1/sheetdefs/{}/Whole"]?.(1, {}, 9504) as { Fields: object[] } | undefined;
  await page.theySave("sheetdef.updated", () =>
    page.routes[save]?.(1, {
      SheetDefNum: 9504,
      SheetDef: {},
      Fields: [
        ...(whole?.Fields ?? []),
        {
          FieldType: "CheckBox",
          FieldName: "allergy:Made-up pollen",
          FieldValue: "",
          RadioButtonValue: "Y",
          Language: "",
          ...{ XPos: 50, YPos: 300, Width: 12, Height: 12 },
        },
      ],
    }),
  );
  fireEvent.click(await screen.findByRole("option", { name: /Made-up pollen/ }));
  expect((await screen.findByLabelText<HTMLSelectElement>("Allergy")).selectedOptions[0]?.text).toBe(
    "Made-up pollen (missing)",
  );
  await expectNoAxeFaults();
  fireEvent.click(await screen.findByRole("button", { name: "Add it to the list of allergies" }));
  await screen.findByText("Made-up pollen is in the practice's list of allergies now.");
  expect(page.last("POST /api/v1/allergydefs")?.body).toEqual({ Description: "Made-up pollen" });
  await page.theySave("allergydef.created", () => {});
  await waitFor(() => expect(screen.queryByRole("button", { name: "Add it to the list of allergies" })).toBeNull());
});
