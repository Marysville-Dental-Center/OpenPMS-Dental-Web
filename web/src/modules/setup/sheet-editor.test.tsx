// SPDX-License-Identifier: AGPL-3.0-or-later
// The page of one layout against the made-up ones: its properties, saving with its version, and a colleague who saves at the same time.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import { openAt } from "./testing";

giveSizes();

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
  const paper = screen.getByRole("img", { name: /The layout on paper, with 6 fields/ });
  expect(within(paper).getByText("Welcome")).toBeTruthy();
  expect(within(paper).getByText("Kept as it is: SomethingNew")).toBeTruthy();
  expect(screen.getByText(/1 of them is of a kind that this page doesn't know/)).toBeTruthy();
  expect(await screen.findByText(/3 lines are missing/)).toBeTruthy();
  const language = screen.getByLabelText<HTMLSelectElement>("Language");
  fireEvent.change(language, {
    target: { value: [...language.options].find(({ text }) => text === "Spanish")?.value },
  });
  expect(screen.getByRole("img", { name: /with 2 fields/ }).textContent).toMatch(/Bienvenidos/);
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
