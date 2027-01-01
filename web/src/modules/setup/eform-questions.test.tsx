// SPDX-License-Identifier: AGPL-3.0-or-later
// The questions of an eForm: what they ask, their choices and where the answer belongs, with the server of today and with the one after it.
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { PATHS } from "../../api/types";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import { openAt } from "./testing";

giveSizes();

const save = "POST /api/v1/eformdefs/Save";
const paths = PATHS as unknown as Record<string, readonly [string, string]>;
/** The operation isn't among the page's yet. */
const serveKinds = () => {
  paths.getEFormKind = ["GET", "/eformdefs/Kind"];
};
afterEach(() => {
  if (paths.getEFormKind) Reflect.deleteProperty(paths, "getEFormKind");
});

const open = async (has?: readonly string[], number = 751) => {
  const page = openAt(`/setup/forms/eforms/${number}`, has ? { has } : {});
  await screen.findByText("Properties");
  return page;
};
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const press = (name: string | RegExp) => act(async () => void fireEvent.click(button(name)));
const form = () => screen.getByRole("listbox", { name: "Fields of the form" });
const pick = (name: RegExp) => act(async () => void fireEvent.click(within(form()).getByRole("option", { name })));
/** In the form itself a choice without words is called by its place too. */
const typeIn = (field: HTMLElement | undefined, value: string) =>
  act(async () => void fireEvent.change(field as HTMLElement, { target: { value } }));
const type = (label: string, value: string) =>
  typeIn(
    screen.getAllByLabelText(label).find((one) => !form().contains(one)),
    value,
  );
const check = (label: string) => act(async () => void fireEvent.click(screen.getByLabelText(label)));
const choose = async (label: string, text: string) => {
  const field = screen.getByLabelText<HTMLSelectElement>(label);
  await type(label, [...field.options].find((one) => one.textContent === text)?.value ?? "missing");
};
const take = async (label: string, option: string | RegExp) => {
  await act(async () => void fireEvent.click(screen.getByRole("combobox", { name: label })));
  const list = await screen.findAllByRole("option", { name: option });
  await act(async () => void fireEvent.click(list.find((one) => one.tagName !== "OPTION") as HTMLElement));
};
/** The form as a whole has spaces of the same names. */
const layout = () => within(screen.getByRole("heading", { name: "Layout" }).closest("section") as HTMLElement);
type Sent = Record<string, unknown>;
const saved = async ({ last }: Awaited<ReturnType<typeof open>>): Promise<Sent[]> => {
  await press("Save");
  await screen.findByText("The eForm is saved.");
  return last(save)?.body?.Fields as Sent[];
};
const of = (fields: Sent[], number: number) => fields.find(({ EFormFieldDefNum }) => EFormFieldDefNum === number);

test("another label takes along what hangs on it, in one step, and only that is sent", async () => {
  const page = await open();
  await pick(/“Do you smoke\?”$/);
  expect(screen.getByText("1 field hangs on it by this label, and goes along when it changes.")).toBeTruthy();
  await type("Label", "");
  await type("Label", "Smoker");
  within(form()).getByRole("option", { name: /“How much\?”\. Shows when “Smoker” is checked/ });
  await expectNoAxeFaults();
  await press("Undo");
  within(form()).getByRole("option", { name: /“How much\?”\. Shows when “Do you smoke\?” is checked/ });
  await press("Redo");
  const fields = await saved(page);
  expect(of(fields, 8805)).toEqual({ EFormFieldDefNum: 8805, ValueLabel: "Smoker" });
  expect(of(fields, 8806)).toEqual({ EFormFieldDefNum: 8806, ConditionalParent: "Smoker" });
});

test("choices: another word, a new one, another order, and never fewer than two", async () => {
  const page = await open();
  await pick(/“How did you hear of us\?”$/);
  expect(button(/^Delete ?: Choice 1$/).getAttribute("aria-disabled")).toBe("true");
  await press("Add a choice");
  await type("Choice 3", "A neigh|bor");
  await press(/^Up ?: Choice 3$/);
  await press(/^Delete ?: Choice 3$/);
  // What was marked as a choice that isn't there is one again.
  expect(screen.queryByText(/can't be “A neighbor”/)).toBeNull();
  const fields = await saved(page);
  expect(of(fields, 8807)).toMatchObject({ PickListVis: "A friend|A neighbor", PickListDb: "|" });
});

test("with the server of today the rest of a question is changed too, and the page says what waits", async () => {
  const page = await open();
  await pick(/“How much\?”/);
  expect(screen.getByText(/can't be chosen here yet\. It comes with the next version of the server\./)).toBeTruthy();
  // A new field needs nothing of the server.
  expect(button("Add").getAttribute("aria-disabled")).toBeNull();
  await check("Required");
  await check("Text wraps");
  await choose("Used as", "Signer's name");
  expect(screen.getByLabelText<HTMLInputElement>("Reportable Name").value).toBe("SignerName");
  await type("Reportable Name", "cigarettes");
  expect(screen.getByLabelText<HTMLSelectElement>("Used as").selectedOptions[0]?.textContent).toBe("None");
  await type("Font Scale", "20");
  await press("Save");
  expect(screen.getAllByText(/A whole number from 50 to 300/).length).toBeGreaterThan(0);
  await type("Font Scale", "120");
  await type("Width", "90");
  await check("Border");
  expect(of(await saved(page), 8806)).toEqual({
    EFormFieldDefNum: 8806,
    ...{ IsRequired: true, IsTextWrap: true, ReportableName: "cigarettes" },
    ...{ FontScale: 120, Width: 90, Border: "ThreeD" },
  });
});

test("a row has one kind of width, and its space below is set at its last one", async () => {
  const page = await open();
  await pick(/“First name”/);
  expect(layout().queryByLabelText("Space Below")).toBeNull();
  await check("Width is a percentage");
  await type("Width%", "40");
  const fields = await saved(page);
  expect(of(fields, 8801)).toMatchObject({ IsWidthPercentage: true, Width: 40 });
  expect(of(fields, 8804)).toMatchObject({ IsWidthPercentage: true });
  await pick(/“Last name”/);
  expect(layout().getByLabelText("Space Below")).toBeTruthy();
});

test("a new question with a link: its choices come with it, and what imports by itself is required", async () => {
  serveKinds();
  const page = await open();
  await pick(/“Do you smoke\?”$/);
  await press("Add");
  expect(screen.getAllByRole("menuitem").map((one) => one.textContent)).toEqual([
    ...["Text Box", "Label", "Date Field", "Check Box", "Radio Buttons", "Signature Box"],
    ...["Medication List", "Patient List", "Ins Pick", "Page Break"],
  ]);
  await act(async () => void fireEvent.click(screen.getByRole("menuitem", { name: "Radio Buttons" })));
  await take("Db Link", "Gender");
  expect(screen.getByLabelText<HTMLTextAreaElement>("Label").value).toBe("Gender");
  await choose("Stored for choice 3", "Unknown");
  await type("Choice 3", "Another");
  await check("Auto Import");
  expect(screen.getByLabelText<HTMLInputElement>("Required").disabled).toBe(true);
  await expectNoAxeFaults();
  // Choices made by hand aren't taken away without a question.
  await take("Db Link", "None");
  await take("Db Link", "Gender");
  const question = within(await screen.findByRole("dialog", { name: "Take the choices of this link?" }));
  await act(async () => void fireEvent.click(question.getByRole("button", { name: "Keep those that are here" })));
  const fields = await saved(page);
  const made = fields.find((one) => !one.EFormFieldDefNum);
  expect(fields.indexOf(made as Sent)).toBe(3);
  expect(made).toMatchObject({
    ...{ FieldType: "RadioButtons", DbLink: "Gender", ValueLabel: "Gender", PickListVis: "Male|Female|Another" },
    // None had none stored for them, so each is said anew.
    PickListDb: "||",
  });
});

test("an allergy is chosen from the practice's list, and isn't saved without one", async () => {
  serveKinds();
  const page = await open();
  await pick(/“Do you smoke\?”$/);
  await take("Db Link", "An allergy");
  await press("Save");
  expect(screen.getByRole("button", { name: /^Choose the allergy to which “Do you smoke\?” belongs/ })).toBeTruthy();
  const box = screen.getByRole("combobox", { name: "Allergy" });
  await act(async () => void fireEvent.click(box));
  const list = await screen.findAllByRole("option");
  const first = list.find((one) => one.tagName !== "OPTION" && !form().contains(one));
  const name = first?.textContent ?? "";
  await act(async () => void fireEvent.click(first as HTMLElement));
  expect(of(await saved(page), 8805)).toEqual({ EFormFieldDefNum: 8805, DbLink: `allergy:${name}` });
});

test("two boxes to sign in: the page asks whose they are, and a choice at the box says it", async () => {
  const page = await open();
  await pick(/“Signature”/);
  await press("Copy");
  await press("Paste");
  await press(/^Two or more signature boxes, and none is the practice's/);
  await choose("Signed by", "The practice: dentist");
  expect(screen.queryByText(/^Two or more signature boxes/)).toBeNull();
  expect(screen.getByLabelText<HTMLInputElement>("Reportable Name").value).toBe("form_dentist_signature");
  const fields = await saved(page);
  expect(fields.filter(({ ReportableName }) => ReportableName === "form_dentist_signature")).toHaveLength(1);
});

test("who may only look sees what a question is, and changes nothing", async () => {
  await open([]);
  await pick(/“How did you hear of us\?”$/);
  expect(screen.getByLabelText<HTMLTextAreaElement>("Label").readOnly).toBe(true);
  expect(screen.queryByRole("button", { name: "Add a choice" })).toBeNull();
  await waitFor(() => expect(screen.getByLabelText<HTMLInputElement>("Choice 1").readOnly).toBe(true));
  await expectNoAxeFaults();
});

test("a medication list, a person and insurance are set here, and only what is different is sent", async () => {
  const page = await open(undefined, 754);
  await pick(/Your medications/);
  expect(screen.queryByText(/still changed in the Windows app/)).toBeNull();
  await type("Header Col 1", "Name of it");
  await check("A second column, for strength and frequency");
  expect(screen.queryByLabelText("Header Col 2")).toBeNull();
  await expectNoAxeFaults();
  await pick(/“Primary insurance”$/);
  await type("Choice: New", "A new one");
  within(form()).getByRole("option", { name: /Subscriber.*Shows when “Primary insurance” is A new one/ });
  await pick(/Subscriber/);
  await type("Label", "Who is insured?");
  const fields = await saved(page);
  const list = JSON.parse(String(of(fields, 8831)?.ValueLabel));
  expect(list).toMatchObject({
    Title: "Your medications",
    HeaderCol1: "Name of it",
    IsCol2Visible: false,
    Later: "kept",
  });
  expect(of(fields, 8832)).toEqual({ EFormFieldDefNum: 8832, PickListVis: "None|A new one|Existing" });
  expect(of(fields, 8833)).toEqual({
    EFormFieldDefNum: 8833,
    ConditionalValue: "A new one",
    ValueLabel: '{"Label":"Who is insured?"}',
  });
});

test("two questions about the same insurance can't be saved", async () => {
  const page = await open(undefined, 754);
  await pick(/Secondary insurance/);
  expect(
    screen.getByLabelText<HTMLInputElement>("Auto Import").disabled ||
      screen.getByLabelText("Auto Import").getAttribute("aria-disabled"),
  ).toBeTruthy();
  await choose("Insurance", "Insurance 1");
  await press("Save");
  expect((await screen.findAllByText(/Another field asks about the insurance/)).length).toBeGreaterThan(0);
  expect(page.last(save)).toBeUndefined();
});

test("a question about insurance is added with its first free place, and with the questions that the server has for it", async () => {
  const page = await open(undefined, 754);
  /** The list of medications in the form has a button of this name too. */
  const add = async (name: string) => {
    const [first] = screen.getAllByRole("button", { name: "Add" }).filter((one) => !form().contains(one));
    await act(async () => void fireEvent.click(first as HTMLElement));
    await act(async () => void fireEvent.click(screen.getByRole("menuitem", { name })));
  };
  await add("Ins Pick");
  // Without the next server there is nothing to ask about.
  expect(screen.queryByRole("dialog")).toBeNull();
  within(form()).getByRole("option", { name: /“Secondary Insurance”$/ });
  await add("Medication List");
  const fields = await saved(page);
  const fresh = fields.filter(({ EFormFieldDefNum }) => !EFormFieldDefNum);
  expect(fresh).toHaveLength(2);
  expect(fresh[0]).toMatchObject({
    FieldType: "InsPick",
    ValueLabel: "Secondary Insurance",
    DbLink: "ins2PlanFromList",
    PickListVis: "None|New|Existing",
    FontScale: 100,
  });
});

// ---- Labels ----

/** As a browser does it: it changes what stands there, and then tells. */
const write = (box: HTMLElement, lines: readonly string[]) =>
  act(async () => {
    box.replaceChildren(
      ...lines.map((text) => {
        const line = document.createElement("p");
        line.textContent = text;
        return line;
      }),
    );
    box.dispatchEvent(new Event("input", { bubbles: true }));
  });

test("the words of a label are typed with their look, aligned, and stored as the program writes them", async () => {
  const page = await open(undefined, 754);
  await pick(/Made-up welcome/);
  const box = screen.getByRole("textbox", { name: "Words of the label" });
  expect(box.querySelector("span")?.style.fontWeight).toBe("700");
  expect(button("Bold").getAttribute("aria-pressed")).toBe("true");
  await write(box, ["Made-up welcome to you"]);
  await choose("Text Alignment", "Right");
  await press("Dots");
  await expectNoAxeFaults();
  const fields = await saved(page);
  expect(of(fields, 8835)).toEqual({
    EFormFieldDefNum: 8835,
    ValueLabel:
      '<FlowDocument><List MarkerStyle="Disc"><ListItem><Paragraph TextAlignment="Right"><Run FontWeight="Bold">Made-up welcome to you</Run></Paragraph></ListItem></List></FlowDocument>',
  });
});

test("a label that has more than the page can show is only looked at", async () => {
  await open(undefined, 754);
  await pick(/Label “\(no label\)”|Label “”|Table/);
  expect(screen.getByText(/It has Table, which can't be shown here/)).toBeTruthy();
  expect(screen.queryByRole("textbox", { name: "Words of the label" })).toBeNull();
});

test("a label is added, needs words, and says so until it has some", async () => {
  const page = await open();
  await press("Add");
  await act(async () => void fireEvent.click(screen.getByRole("menuitem", { name: "Label" })));
  await press("Save");
  expect((await screen.findAllByText("The label has no words yet.")).length).toBeGreaterThan(0);
  expect(page.last(save)).toBeUndefined();
  await write(screen.getByRole("textbox", { name: "Words of the label" }), ["Dear [nameFL]", "welcome"]);
  const fresh = (await saved(page)).find(({ EFormFieldDefNum }) => !EFormFieldDefNum);
  expect(fresh?.ValueLabel).toBe(
    '<FlowDocument><Paragraph Margin="0,0,0,0"><Run>Dear [nameFL]</Run></Paragraph><Paragraph Margin="0,0,0,0"><Run>welcome</Run></Paragraph></FlowDocument>',
  );
});

test("pasted are words, bold, paragraphs and lists, and nothing that runs; a label has words of its own in each language", async () => {
  const page = await open(undefined, 754);
  await pick(/Made-up welcome/);
  const language = screen.getByLabelText<HTMLSelectElement>("Language");
  const spanish = [...language.options].find((one) => one.text.startsWith("Spanish"))?.value ?? "missing";
  await typeIn(language, spanish);
  const box = screen.getByRole("textbox", { name: "Words in Spanish" });
  expect(box.textContent).toBe("Hola");
  const given: Record<string, string> = {
    "text/html": "<style>p{}</style><p>Uno <b>dos</b><img src=x></p><ol><li>tres</li></ol><script>x</script>",
    "text/plain": "other",
  };
  await act(async () => void fireEvent.paste(box, { clipboardData: { getData: (kind: string) => given[kind] ?? "" } }));
  expect([...box.children].map((line) => line.textContent)).toEqual(["Uno dos", "tresHola"]);
  const fields = await saved(page);
  const sent = JSON.stringify(of(fields, 8835)?.Translations);
  expect(sent).toContain('<Run xml:space=\\"preserve\\">Uno </Run><Run FontWeight=\\"Bold\\">dos</Run>');
  expect(sent).toContain('<List MarkerStyle=\\"Decimal\\"><ListItem>');
  expect(sent).not.toContain("script");
});
