// SPDX-License-Identifier: AGPL-3.0-or-later
// The requests of the perio chart, against made-up answers: what is sent, with which version, and what shows afterwards.
import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { newMemory, takeChange, takePosition } from "../../app/data";
import { actionNames, arrange, type Situation } from "./actions";
import { chartOf } from "./chart";
import { reading } from "./invented";
import { indexLines, patientLine, redLines } from "./paper";
import { asked, begin, known, problem, saves, serve } from "./testServer";
import { useLimits, usePerio } from "./usePerio";

let memory: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={memory}>{children}</QueryClientProvider>
);
beforeEach(() => {
  begin();
  memory = newMemory();
  vi.stubGlobal("fetch", serve);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const keysOf = () => saves().map(({ headers }) => headers.get("Idempotency-Key"));
async function open() {
  const hook = renderHook(() => usePerio(912), { wrapper });
  await waitFor(() => expect(hook.result.current.now.entering).not.toBeNull());
  return hook;
}
const digit = (number: number) => ({ do: "number", key: { digit: number } }) as const;

test("the last exam shows; a number goes out at once, with the exam's version, a key and the screen", async () => {
  const { result } = await open();
  expect(result.current.now.exam?.PerioExamNum).toBe(2);
  act(() => result.current.act(digit(4)));
  await waitFor(() => expect(result.current.now.savedAt).not.toBeNull());
  const [save] = saves();
  expect(`${save?.method} ${save?.address}`).toBe("PUT /api/v1/perioexams/2/Measures");
  expect(save?.headers.get("If-Match")).toBe('"2.1"');
  expect(save?.headers.get("Idempotency-Key")).toBeTruthy();
  expect(save?.headers.get("Openpms-Screen")).toBe("getPerioChart?PatNum=912");
  act(() => result.current.act(digit(5)));
  await waitFor(() => expect(saves()).toHaveLength(2));
  await waitFor(() => expect(result.current.now.isSaving).toBe(false));
  expect(new Set(keysOf()).size).toBe(2);
  expect(result.current.now.isSavedAsNew).toBe(false);
  // The chart itself isn't asked for again: it came with the save.
  expect(asked.filter(({ address }) => address.endsWith("/PerioChart"))).toHaveLength(1);
});

const reads = () => asked.filter(({ address }) => address.endsWith("/PerioChart"));
const overTheWire: typeof serve = async (address, request) => {
  await new Promise((done) => setTimeout(done, 2));
  return await serve(address, request);
};
/** The stream, which tells a change before the save that made it is answered. */
function listen() {
  takePosition(memory, { Series: "s", EventNum: 0 });
  known.tell = (event) => takeChange(memory, event as never);
  vi.stubGlobal("fetch", overTheWire);
}

test("ten numbers typed fast are ten saves at most and no read, though each tells two changes first", async () => {
  const { result } = await open();
  listen();
  expect(reads()).toHaveLength(1);
  for (const number of [3, 4, 3, 5, 2, 4, 3, 3, 4, 5]) act(() => result.current.act(digit(number)));
  await waitFor(() => expect(result.current.keeper.isUnsaved).toBe(false));
  await waitFor(() => expect(result.current.now.isSaving).toBe(false));
  // One after the other, each after the last one's answer.
  for (const number of [3, 4, 3, 5, 2]) {
    act(() => result.current.act(digit(number)));
    await waitFor(() => expect(result.current.now.isSaving).toBe(false));
  }
  await act(() => new Promise((done) => setTimeout(done, 700)));
  expect(saves().length).toBeGreaterThan(5);
  expect(saves().length).toBeLessThanOrEqual(15);
  expect(reads()).toHaveLength(1);
});

test("what a colleague changes is read, also while one's own save is under way", async () => {
  const { result } = await open();
  listen();
  const colleague = () => {
    known.exams = known.exams.map((one) => (one.PerioExamNum === 1 ? { ...one, Note: "theirs", ETag: '"1.9"' } : one));
    known.eventNum += 1;
    known.tell?.({ EventNum: known.eventNum, Type: "perioexam.updated", PatNum: 912, ServerDateTime: "" });
  };
  await act(async () => colleague());
  await waitFor(() => expect(reads()).toHaveLength(2));
  // Told after the answer was made, but before it is here.
  const go: (() => void)[] = [];
  vi.stubGlobal("fetch", async (address: string, request: RequestInit) => {
    const answer = await overTheWire(address, request);
    if (request.method === "PUT") await new Promise<void>((done) => go.push(done));
    return answer;
  });
  act(() => result.current.act(digit(4)));
  await waitFor(() => expect(go).toHaveLength(1));
  await act(async () => colleague());
  expect(reads()).toHaveLength(2);
  await act(async () => go[0]?.());
  await waitFor(() => expect(reads()).toHaveLength(3));
});

test("a number that is still being saved elsewhere is in doubt: read, and saved again with the same key", async () => {
  const { result } = await open();
  known.instead.push(["PUT", "/perioexams/2/Measures", () => problem(409, "idempotency_in_progress")]);
  act(() => result.current.act(digit(4)));
  await waitFor(() => expect(result.current.now.trouble?.is).toBe("notSaved"));
  await act(async () => void (await result.current.keeper.save()));
  expect(saves()).toHaveLength(2);
  expect(new Set(keysOf()).size).toBe(1);
});

test("a picture whose answer was lost goes again as the same file with the same key", async () => {
  const { result } = await open();
  const picture = new Blob(["x"]);
  known.instead.push(["POST", "/documents/Files", () => Promise.reject(new TypeError("Failed to fetch"))]);
  await act(async () => void (await result.current.saveToImages(picture)));
  await act(async () => void (await result.current.saveToImages(picture)));
  const files = saves().filter(({ address }) => address.endsWith("/documents/Files"));
  expect(files).toHaveLength(2);
  expect(new Set(files.map(({ headers }) => headers.get("Idempotency-Key"))).size).toBe(1);
});

test("Add saves what was typed, then makes today's exam and shows it", async () => {
  const { result } = await open();
  act(() => result.current.act(digit(4)));
  await act(async () => void (await result.current.add("New")));
  expect(saves().map(({ address }) => address)).toEqual(["/api/v1/perioexams/2/Measures", "/api/v1/perioexams"]);
  expect(saves()[1]?.body).toEqual({ PatNum: 912, ExamDate: result.current.today, Kind: "New" });
  await waitFor(() => expect(result.current.now.exam?.PerioExamNum).toBe(99));
});

test("Add does nothing while what was typed can't be saved", async () => {
  const { result } = await open();
  known.instead.push(["PUT", "/perioexams/2/Measures", () => problem(403, "not_granted")]);
  known.instead.push(["PUT", "/perioexams/2/Measures", () => problem(403, "not_granted")]);
  act(() => result.current.act(digit(4)));
  await waitFor(() => expect(result.current.now.trouble?.is).toBe("refused"));
  let done: unknown;
  await act(async () => {
    done = await result.current.add("New");
  });
  expect(done).toMatchObject({ ok: false });
  expect(saves().some(({ method }) => method === "POST")).toBe(false);
});

test("a lost answer: the chart is read once, and nothing is sent again", async () => {
  const { result } = await open();
  known.instead.push(["PUT", "/perioexams/2/Measures", () => Promise.reject(new TypeError("Failed to fetch"))]);
  act(() => result.current.act(digit(4)));
  await waitFor(() => expect(result.current.now.trouble?.is).toBe("notSaved"));
  expect(saves()).toHaveLength(1);
  expect(asked.filter(({ address }) => address.endsWith("/PerioChart"))).toHaveLength(2);
  await act(async () => void (await result.current.keeper.save()));
  expect(result.current.now.trouble).toBeNull();
});

test("a note: only what changed is sent; what somebody else changed meanwhile is told apart", async () => {
  const { result } = await open();
  const before = { ExamDate: "2026-12-31", ProvNum: 7, Note: "" };
  let done: unknown;
  await act(async () => {
    done = await result.current.describe(2, before, before);
  });
  expect([done, saves().length]).toEqual([{ ok: true }, 0]);
  known.exams = known.exams.map((one) => (one.PerioExamNum === 2 ? { ...one, ProvNum: 8, ETag: '"2.9"' } : one));
  await act(async () => {
    done = await result.current.describe(2, before, { ...before, Note: "Made-up note" });
  });
  expect(done).toMatchObject({ ok: false, clash: [] });
  expect(saves()[0]?.body).toEqual({ Note: "Made-up note" });
  // A person presses Save again: beside the other's change.
  await act(async () => {
    done = await result.current.describe(2, before, { ...before, Note: "Made-up note" });
  });
  expect(done).toEqual({ ok: true });
  expect(result.current.now.exam).toMatchObject({ ProvNum: 8, Note: "Made-up note" });
});

test("skipping teeth, deleting, one's own choices, the picture and the line about printing", async () => {
  const { result } = await open();
  const now = () => result.current;
  await act(async () => void (await now().skipTeeth([1, 16])));
  expect(saves().at(-1)).toMatchObject({ address: "/api/v1/perioexams/2/SkippedTeeth", body: { ToothNums: [1, 16] } });
  expect(now().now.entering?.skipped).toEqual([1, 16]);
  await act(async () => void (await now().chooseSequence("FacialsFirst")));
  expect(now().now.entering?.options.sequence).toBe("FacialsFirst");
  await act(async () => void (await now().choosePrevious({ exams: true, probing: false })));
  expect(now().previous).toEqual({ exams: true, probing: false });
  await act(async () => void (await now().saveToImages(new Blob(["x"]))));
  expect(saves().at(-1)?.body).toMatchObject({ DocCategory: 131, ImgType: "Photo", Origin: "PerioChart" });
  await act(async () => void (await now().logPrinted(false)));
  expect(saves().at(-1)?.body).toEqual({ Kind: "PerioChart", PerioExamNum: 2, Action: "Printed" });
  await act(async () => void (await now().deleteExam()));
  expect(saves().at(-1)).toMatchObject({ method: "DELETE", address: "/api/v1/perioexams/2" });
  expect(now().now.exam?.PerioExamNum).toBe(1);
});

test("a limit goes up or down by one, with the value that was seen", async () => {
  const { result } = renderHook(() => useLimits(), { wrapper });
  await waitFor(() => expect(result.current.settings).toBeDefined());
  await act(async () => void (await result.current.changeLimit("Probing", true)));
  expect(saves().at(-1)?.body).toEqual({ Items: [{ PrefName: "PerioRedProb", ValueString: "5", ValueOld: "4" }] });
  await act(async () => void (await result.current.changeLimit("AttGing", true)));
  expect(saves().at(-1)?.body).toEqual({ Items: [{ PrefName: "PerioRedAttGing", ValueString: "0", ValueOld: null }] });
  await act(async () => void (await result.current.changeLimit("MGJ", false)));
  expect(saves()).toHaveLength(2);
});

test("without the permission, or for an exam that is too old for it, nothing can be typed", async () => {
  known.granted = [{ PermType: "PerioEdit", DateLimit: "2026-12-01" }];
  const { result } = await open();
  expect(result.current.now.entering?.canEdit).toBe(true);
  await act(async () => void (await result.current.keeper.show(1)));
  expect(result.current.now.entering?.canEdit).toBe(false);
});

// ---- What can be done ---------------------------------------------------------------------------------------------------------------

const lacking = (...names: string[]): Situation["rights"] => ({
  missing: (permission) => (names.includes(permission) ? { needs: permission } : {}),
});
const situation = (more: Partial<Situation> = {}): Situation => ({
  exam: "2026-12-31",
  exams: 2,
  teeth: 1,
  canUndo: true,
  hasNote: true,
  hasDefault: true,
  hasImageCategory: true,
  today: "2026-12-31",
  rights: lacking(),
  built: new Set(actionNames),
  ...more,
});
const whyNot = (name: string, more: Partial<Situation>) => {
  const { first, others, more: rest } = arrange(situation(more));
  const found = [first, ...others, ...rest].find((one) => one?.name === name);
  return found?.needs ?? found?.why;
};

test("nothing is missing in any state, and what can't be done stands under the rest with its reason", () => {
  for (const more of [
    {},
    { exam: null, exams: 0 },
    { built: new Set() as never },
    { rights: lacking("PerioEdit", "Setup") },
  ]) {
    const { first, others, more: rest } = arrange(situation(more));
    const shown = [...(first ? [first] : []), ...others];
    expect([...shown, ...rest].map((one) => one.name).toSorted()).toEqual(actionNames.toSorted());
    expect(shown.every((one) => !one.needs && !one.why)).toBe(true);
  }
  expect(arrange(situation()).first?.name).toBe("Add");
});

test("the old program's refusals, each in its words", () => {
  const none = { exam: null, exams: 0 };
  expect(whyNot("Copy", none)).toBe("Please use the Add button to create an initial exam.");
  expect(whyNot("Print", none)).toBe("Please select an exam first.");
  expect(whyNot("Add", none)).toBeUndefined();
  expect(whyNot("Default", { hasDefault: false })).toContain("You have not set up a default exam.");
  expect(whyNot("SkipTeeth", { teeth: 0 })).toBe("Please select teeth first.");
  expect(whyNot("Save to Images", { hasImageCategory: false })).toContain("No image category");
  expect(whyNot("Copy", { rights: lacking("PerioEditCopy") })).toBe("PerioEditCopy");
  expect(whyNot("Delete", { rights: lacking("PerioEdit") })).toBe("PerioEdit");
  expect(whyNot("Numbers in red", { rights: lacking("Setup") })).toBe("Setup");
});

test("the words on paper", () => {
  const chart = chartOf([reading("Probing", 3, 5), reading("GingMargin", 3, 2), reading("BleedSupPlaqCalc", 3, 1, 1)]);
  expect(patientLine("Ines Demo", "1979-03-14")).toBe("Ines Demo (DOB: 03/14/1979)");
  expect(patientLine("Ines Demo", null)).toBe("Ines Demo");
  expect(indexLines(chart, [])[2]?.text).toBe("Bleeding Index: 1 %");
  const limits = { Probing: 4, MGJ: 0, GingMargin: 2, CAL: 5, Furcation: 1, Mobility: 1, AttGing: null };
  const lines = redLines(chart, { limits, numbering: "universal", usesRecession: true });
  expect(lines).toHaveLength(6);
  expect(lines[0]).toBe("Teeth with Probing greater than or equal to 4 mm: 3");
  expect(lines[2]).toBe("Teeth with Recession greater than or equal to 2 mm: 3");
  expect(lines[4]).toBe("Teeth with Furcations greater than or equal to class 1: none");
});
