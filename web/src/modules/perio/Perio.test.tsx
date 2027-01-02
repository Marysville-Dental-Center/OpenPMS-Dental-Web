// SPDX-License-Identifier: AGPL-3.0-or-later
// The page in its frame: one types into it at once, and everything around it says what came of it.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../api/client";
import { Frame } from "../../app/Frame";
import { expectNoAxeFaults } from "../../ui/testing";
import { exam, reading } from "./invented";
import { asked, begin, known, problem, saves, serve } from "./testServer";

let stream: Stream | undefined;
class Stream extends EventTarget {
  constructor() {
    super();
    stream = this;
  }
  close() {}
}
const colleague = (Type: string) => {
  const change = { EventNum: 99, Type, PatNum: 912, ServerDateTime: "2026-12-31T18:00:00Z" };
  act(() => void stream?.dispatchEvent(new MessageEvent("change", { data: JSON.stringify(change) })));
};
beforeEach(() => {
  begin();
  vi.stubGlobal("fetch", serve);
  vi.stubGlobal("EventSource", Stream);
});
afterEach(() => {
  cleanup();
  setSession(null);
  localStorage.clear();
  window.name = "";
  delete document.documentElement.dataset.density;
  vi.unstubAllGlobals();
});

const open = async () => {
  history.replaceState(null, "", "/patients/912/perio");
  render(<Frame />);
  return await screen.findByRole("grid", { name: "Perio chart" });
};
const key = (...names: string[]) => {
  for (const name of names) {
    const ctrlKey = name.startsWith("Ctrl+");
    fireEvent.keyDown(document.activeElement ?? document.body, { key: name.replace("Ctrl+", ""), ctrlKey });
  }
};
const press = (name: string) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));
const entry = async (name: RegExp) => {
  await press("More for this chart");
  return screen.getByRole("menuitem", { name });
};
const choose = async (name: RegExp) => {
  const found = await entry(name);
  await act(async () => void fireEvent.click(found));
};
/** The place where the cursor is, as it is read out. */
const cursor = () => document.getElementById(screen.getByRole("grid").getAttribute("aria-activedescendant") ?? "");
const title = () => screen.getByRole("heading", { level: 1 }).parentElement?.textContent;

test("one types at once: numbers, a mark, back and undo; each is saved, and the title says where one is", async () => {
  const grid = await open();
  expect(document.activeElement).toBe(grid);
  expect(cursor()?.getAttribute("aria-label")).toBe("Probing, tooth 1, facial, distal, empty");
  key("3", "2", "b");
  expect(cursor()?.getAttribute("aria-label")).toBe("Probing, tooth 1, facial, mesial, empty");
  key("ArrowLeft");
  expect(cursor()?.getAttribute("aria-label")).toBe("Probing, tooth 1, facial, middle, 2, bleeding");
  await waitFor(() => expect(title()).toContain("Tooth 1, facial · saved"));
  key(" ");
  expect(cursor()?.getAttribute("aria-label")).toBe("Probing, tooth 1, facial, middle, 2");
  key("Ctrl+z", "Ctrl+z");
  expect(cursor()?.getAttribute("aria-label")).toContain("Probing, tooth 1, facial, mesial");
  key("Ctrl+2");
  expect(grid.querySelector("tr[data-section='0'][data-kind='Probing'] td[data-col='3']")?.textContent).toBe("12");
  await waitFor(() => expect(saves().length).toBeGreaterThan(1));
  expect(saves().every(({ address }) => address === "/api/v1/perioexams/2/Measures")).toBe(true);
  await expectNoAxeFaults();
});

test("a click sets the cursor, a click on tooth numbers selects teeth for a mark and for SkipTeeth", async () => {
  const grid = await open();
  expect((await entry(/SkipTeeth/)).getAttribute("aria-disabled")).toBe("true");
  key("Escape");
  const place = grid.querySelector("tr[data-section='3'][data-kind='MGJ'] td[data-col='8']") as Element;
  fireEvent.pointerDown(place, { button: 0, pointerType: "mouse" });
  expect(title()).toContain("Tooth 30, facial");
  await press("Tooth 3");
  await press("Tooth 4");
  expect(title()).toContain("2 teeth selected");
  await act(async () => key("p"));
  expect(screen.getByRole("button", { name: /^Plaque/ }).textContent).toContain("6%");
  await choose(/SkipTeeth/);
  await waitFor(() => expect(screen.getByRole("button", { name: "Tooth 3, skipped" })).toBeTruthy());
  expect(saves().at(-1)).toMatchObject({ address: "/api/v1/perioexams/2/SkippedTeeth", body: { ToothNums: [3, 4] } });
  expect(screen.getByRole("button", { name: "Tooth 19i" })).toBeTruthy();
});

test("the keys belong to the note while one types there, and it is saved when one leaves it", async () => {
  await open();
  const note = screen.getByRole("textbox", { name: "Exam Notes" });
  await act(async () => note.focus());
  key("3", "b", "Ctrl+2");
  expect(saves()).toHaveLength(0);
  fireEvent.change(note, { target: { value: "Made-up note" } });
  await act(async () => note.blur());
  await waitFor(() => expect(saves()).toHaveLength(1));
  expect(saves()[0]).toMatchObject({ method: "PUT", address: "/api/v1/perioexams/2", body: { Note: "Made-up note" } });
});

test("a note whose save is refused is said with its words when its exam is no longer shown", async () => {
  await open();
  const note = screen.getByRole("textbox", { name: "Exam Notes" });
  await act(async () => note.focus());
  fireEvent.change(note, { target: { value: "Made-up note" } });
  known.instead = [["PUT", "/perioexams/2", () => problem(422, "validation_failed")]];
  await press("06/15/2026 MUST");
  await screen.findByText(
    /The note of the perio exam of 12\/31\/2026 of patient #912 was not saved\..*You typed: Made-up note/,
  );
  expect(saves().filter(({ body }) => (body as { Note?: string })?.Note === "Made-up note")).toHaveLength(1);
});

test("numbers that are refused keep their exam on the screen, and are said when the whole page is left", async () => {
  await open();
  known.instead = [["PUT", "/perioexams/2/Measures", () => problem(422, "validation_failed")]];
  key("3");
  await press("06/15/2026 MUST");
  // The exam with what was typed stays.
  await waitFor(() => expect(screen.getByRole("button", { name: "Save" })).toBeTruthy());
  expect(screen.getByRole("button", { name: "12/31/2026 MUST" }).getAttribute("aria-current")).toBe("true");
});

test("numbers that are refused when one leaves the page are not lost without a word", async () => {
  known.savesWhileTyping = false;
  await open();
  key("3");
  known.instead = [["PUT", "/perioexams/2/Measures", () => problem(422, "validation_failed")]];
  await act(async () => void fireEvent.click(screen.getByRole("link", { name: /^Family/ })));
  await screen.findByText(/The last numbers of the perio exam of 12\/31\/2026 of patient #912 were not saved\./);
});

test("the marks are known by their shapes", async () => {
  await open();
  const marks = [...document.querySelectorAll("main button i")].map((one) => one.className);
  expect(new Set(marks).size).toBe(4);
});

test("another exam from the list, and its date by a double click", async () => {
  await open();
  await press("06/15/2026 MUST");
  const chosen = screen.getByRole("button", { name: "06/15/2026 MUST" });
  await waitFor(() => expect(chosen.getAttribute("aria-current")).toBe("true"));
  await act(async () => void fireEvent.doubleClick(chosen));
  const panel = await screen.findByRole("complementary", { name: "Edit Perio Date" });
  const date = within(panel).getByLabelText(/Exam Date/) as HTMLInputElement;
  expect(date.value).toBe("06/15/2026");
  fireEvent.change(date, { target: { value: "" } });
  await act(async () => void fireEvent.click(within(panel).getByRole("button", { name: "Save" })));
  expect(panel.textContent).toContain("Please fix data entry errors first.");
  fireEvent.change(date, { target: { value: "06/16/2026" } });
  await expectNoAxeFaults();
  await act(async () => void fireEvent.click(within(panel).getByRole("button", { name: "Save" })));
  await waitFor(() => expect(saves()).toHaveLength(1));
  expect(saves()[0]).toMatchObject({ address: "/api/v1/perioexams/1", body: { ExamDate: "2026-06-16" } });
});

test("what is refused stays in the chart, and the page says so until it is saved", async () => {
  await open();
  known.instead.push(["PUT", "/perioexams/2/Measures", () => problem(502, "api_unreachable")]);
  key("3");
  const bar = await screen.findByRole("alert");
  expect(bar.textContent).toContain("What you typed isn't saved yet");
  expect(title()).not.toContain("saved");
  await act(async () => void fireEvent.click(within(bar).getByRole("button", { name: "Save" })));
  await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  expect(title()).toContain("saved");
});

test("somebody else changed the exam: a new one, said above the chart, and one goes on typing", async () => {
  await open();
  known.exams = known.exams.map((one) => (one.PerioExamNum === 2 ? { ...one, ETag: '"2.9"' } : one));
  key("3");
  await screen.findByText(/Your readings were saved as a new exam/);
  key("2");
  await waitFor(() => expect(saves().at(-1)?.address).toBe("/api/v1/perioexams/99/Measures"));
  expect(known.exams).toHaveLength(3);
});

test("Copy and Delete ask first, in the old words", async () => {
  await open();
  await choose(/^Copy$/);
  const copy = screen.getByRole("dialog", { name: "A copy will be made of the previous exam. Continue?" });
  await act(async () => void fireEvent.click(within(copy).getByRole("button", { name: "Cancel" })));
  expect(saves()).toHaveLength(0);
  await choose(/^Delete$/);
  const question = screen.getByRole("dialog", { name: "Delete Exam?" });
  await act(async () => void fireEvent.click(within(question).getByRole("button", { name: "Delete" })));
  await waitFor(() => expect(saves().at(-1)?.method).toBe("DELETE"));
  await waitFor(() => expect(screen.queryByRole("button", { name: "12/31/2026 MUST" })).toBeNull());
});

test("the limits beside the chart, with the teeth; without the right they say which is missing", async () => {
  known.exams = [exam(2, "2026-12-31", [reading("Probing", 3, 5)])];
  known.granted = [{ PermType: "PerioEdit" }];
  await open();
  expect((await entry(/Numbers in red/)).textContent).toContain('You need the permission "Setup"');
  key("Escape");
  await choose(/Count Teeth/);
  const panel = await screen.findByRole("complementary", { name: "Numbers in red" });
  expect(panel.textContent).toContain("Teeth: 3");
  const raise = within(panel).getByRole("button", { name: "Raise the limit for Probing" });
  expect(raise.getAttribute("aria-disabled")).toBe("true");
});

test("without the right to change it, the exam is only looked at", async () => {
  known.granted = [];
  const grid = await open();
  expect(grid.getAttribute("aria-readonly")).toBe("true");
  key("3");
  expect(saves()).toHaveLength(0);
  expect(screen.getByText(/you need the permission "Perio Chart Edit"/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Add" })).toBeNull();
  expect((await entry(/^Add/)).textContent).toContain('You need the permission "Perio Chart Edit"');
});

test("a patient without an exam: Add begins one, and one types into it", async () => {
  known.exams = [];
  history.replaceState(null, "", "/patients/912/perio");
  render(<Frame />);
  await screen.findByText(/has no perio exam yet/);
  await expectNoAxeFaults();
  await press("Add");
  const grid = await screen.findByRole("grid", { name: "Perio chart" });
  await waitFor(() => expect(document.activeElement).toBe(grid));
  key("3");
  await waitFor(() => expect(saves().at(-1)?.address).toBe("/api/v1/perioexams/99/Measures"));
});

test("Print: what was typed is saved first, then the paper with the chart's two switches, and a line when it is printed", async () => {
  await open();
  key("3");
  await choose(/^Print/);
  const paper = within(await screen.findByRole("complementary", { name: "Perio exam" }));
  const frame = await paper.findByTitle("Perio exam on paper");
  // The test's browser shows no frame.
  const shown = { focus: () => {}, print: () => {} } as unknown as Window;
  vi.spyOn(frame as HTMLIFrameElement, "contentWindow", "get").mockReturnValue(shown);
  const names = asked.map(({ method, address }) => `${method} ${address}`);
  const at = names.findIndex((name) => name.startsWith("GET /app/papers/PerioExams/2"));
  expect(names[at]).toMatch(/Previous=true/);
  expect(names[at]).toMatch(/PreviousProbing=true/);
  expect(names.indexOf("PUT /api/v1/perioexams/2/Measures")).toBeLessThan(at);
  const trail = (Action: string) => ({ Kind: "PerioChart", PerioExamNum: 2, Action });
  await waitFor(() => expect(saves().at(-1)?.body).toEqual(trail("Previewed")));
  await act(async () => void fireEvent.click(paper.getByRole("button", { name: "Print" })));
  await waitFor(() => expect(saves().at(-1)?.body).toEqual(trail("Printed")));
});

test("a colleague's note is shown, and mine takes its place only when a person says so, not by leaving the field", async () => {
  await open();
  const note = screen.getByRole("textbox", { name: "Exam Notes" }) as HTMLTextAreaElement;
  await act(async () => note.focus());
  fireEvent.change(note, { target: { value: "Mine" } });
  known.exams = known.exams.map((one) => (one.PerioExamNum === 2 ? { ...one, Note: "Theirs", ETag: '"2.9"' } : one));
  await act(async () => note.blur());
  await screen.findByText(/Someone else changed this note too\. Theirs is stored: “Theirs”/);
  const count = saves().length;
  await act(async () => note.focus());
  await act(async () => note.blur());
  expect(saves()).toHaveLength(count);
  expect(note.value).toBe("Mine");
  await press("Save mine");
  await waitFor(() => expect(known.exams.find((one) => one.PerioExamNum === 2)?.Note).toBe("Mine"));
  expect(screen.queryByText(/Someone else changed this note/)).toBeNull();
});

test("Delete Exam takes nothing that a colleague has entered while the question was open", async () => {
  await open();
  await choose(/Delete/);
  const question = await screen.findByRole("dialog", { name: "Delete Exam?" });
  known.exams = known.exams.map((one) => (one.PerioExamNum === 2 ? { ...one, Note: "Theirs", ETag: '"2.9"' } : one));
  colleague("perioexam.updated");
  await waitFor(() =>
    expect((screen.getByLabelText("Exam Notes", { selector: "textarea" }) as HTMLTextAreaElement).value).toBe("Theirs"),
  );
  await act(async () => void fireEvent.click(within(question).getByRole("button", { name: "Delete" })));
  await screen.findByText(/Someone else/);
  expect(saves()).toHaveLength(0);
  expect(known.exams).toHaveLength(2);
  await choose(/Delete/);
  await act(
    async () => void fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" })),
  );
  await waitFor(() => expect(known.exams).toHaveLength(1));
});

test("Save to Images: what was typed is saved first, then a picture with the whole birth date goes to the tooth charts", async () => {
  const words: string[] = [];
  // Stands for the canvas, which there is none of here.
  const pen = new Proxy({} as Record<string, unknown>, {
    get: (_, name) => (name === "fillText" ? (text: string) => words.push(text) : () => {}),
    set: () => true,
  });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(pen as never);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done) => done(new Blob(["made up"])));
  await open();
  key("7");
  await choose(/^Save to Images/);
  expect(await screen.findByText("The perio chart is saved to Images.")).toBeTruthy();
  const sent = saves().map(({ address }) => address.replace("/api/v1", ""));
  expect(sent.slice(0, 3)).toEqual(["/perioexams/2/Measures", "/documents/Files", "/documents"]);
  expect(saves()[2]?.body).toMatchObject({ PatNum: 912, DocCategory: 131, ImgType: "Photo", Origin: "PerioChart" });
  expect(words).toContain("Ines Demo (DOB: 03/14/1979)");
  expect(words).toContain("7");
  vi.restoreAllMocks();
});

test("Graphical: the drawing stands in place of the numbers, and no key goes into the exam until they are back", async () => {
  await open();
  await press("Graphical");
  const drawing = await screen.findByRole("img", { name: /^The perio exam of .* as a drawing/ });
  expect(screen.queryByRole("grid")).toBeNull();
  expect(screen.getByRole("button", { name: "Graphical" }).getAttribute("aria-pressed")).toBe("true");
  expect(screen.queryByText("Advance Sequence")).toBeNull();
  act(() => drawing.ownerDocument.body.focus());
  key("7", "b");
  await press("Graphical");
  expect(await screen.findByRole("grid")).toBeTruthy();
  expect(cursor()?.getAttribute("aria-label")).toBe("Probing, tooth 1, facial, distal, empty");
  expect(saves()).toEqual([]);
  await expectNoAxeFaults();
});

test("on a tablet the numbers and the marks are typed by taps, and the chart goes along with the cursor", async () => {
  localStorage.setItem("openpms-density", "touch");
  const went = vi.spyOn(Element.prototype, "scrollIntoView");
  await open();
  const pad = within(screen.getByRole("group", { name: "Numbers and marks" }));
  const tap = (name: string) => act(async () => void fireEvent.click(pad.getByRole("button", { name })));
  expect(went).not.toHaveBeenCalled();
  const where = () => pad.getByText(/^Tooth/).parentElement?.textContent;
  await tap("4");
  expect(where()).toBe("Tooth 1, facial4Undo");
  await tap("Bleeding");
  expect(went.mock.contexts.at(-1)).toBe(cursor());
  await tap("10");
  await tap("2");
  expect(cursor()?.getAttribute("aria-label")).toBe("Probing, tooth 1, facial, mesial, empty");
  const row = screen.getByRole("grid").querySelector("tr[data-section='0'][data-kind='Probing']:has(td[data-col])");
  expect(row?.querySelector("td[data-col='2']")?.textContent).toBe("12");
  expect(where()).toBe("Tooth 1, facial4 12Undo");
  await tap("Back, and take out the number there");
  expect(row?.querySelector("td[data-col='2']")?.textContent).toBe("");
  await tap("Undo");
  expect(row?.querySelector("td[data-col='2']")?.textContent).toBe("12");
  // At the very end it is said that another number would take the place of the last one.
  const last = screen.getByRole("grid").querySelector("tr[data-section='2'][data-kind='Probing'] td[data-col='1']");
  fireEvent.pointerDown(last as Element, { button: 0, pointerType: "mouse" });
  await tap("3");
  expect(where()).toContain("Tooth 32, lingual: last place");
  expect(title()).toContain("last place: another number replaces this one");
  await expectNoAxeFaults();
  went.mockRestore();
});

test("Add pressed again makes no second exam: an empty one of today is told, and beside one with numbers it is asked first", async () => {
  known.exams = [exam(1, "2026-06-15", [reading("Probing", 3, 3, 2, 3)])];
  await open();
  const made = () => saves().filter(({ method, address }) => method === "POST" && address === "/api/v1/perioexams");
  await press("Add");
  await waitFor(() => expect(screen.getByRole("button", { name: /^12\/31\/2026/ })).toBeTruthy());
  await press("Add");
  await screen.findByText("Today's exam is still empty: enter its numbers here.");
  expect(made()).toHaveLength(1);
  key("3");
  await press("Add");
  const question = await screen.findByRole("dialog", { name: "An exam of today is there. Add another one?" });
  expect(document.activeElement?.textContent).toBe("Cancel");
  await act(async () => void fireEvent.click(within(question).getByRole("button", { name: "Cancel" })));
  expect(made()).toHaveLength(1);
  // What one types goes into the exam that was there.
  key("4");
  expect(cursor()?.getAttribute("aria-label")).toBe("Probing, tooth 1, facial, mesial, empty");
  await press("Add");
  await act(async () => void fireEvent.click(await screen.findByRole("button", { name: "Add another" })));
  await waitFor(() => expect(made()).toHaveLength(2));
});

test("an exam that goes on says where, and one press begins at the first tooth", async () => {
  known.exams = [exam(2, "2026-12-31", [reading("Probing", 1, 3, 2, 3), reading("Probing", 2, 3, 2, 3)])];
  await open();
  expect(title()).toContain("Goes on at Tooth 3, facial");
  await expectNoAxeFaults();
  await press("Begin at tooth 1");
  expect(title()).not.toContain("Goes on");
  expect(cursor()?.getAttribute("aria-label")).toBe("Probing, tooth 1, facial, distal, 3");
  key("5");
  expect(cursor()?.getAttribute("aria-label")).toBe("Probing, tooth 1, facial, middle, 2");
  // It stays, so that nothing moves below the hand.
  expect(screen.getByRole("button", { name: "Begin at tooth 1" })).toBeTruthy();
});
