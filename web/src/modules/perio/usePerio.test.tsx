// SPDX-License-Identifier: AGPL-3.0-or-later
// The requests of the perio chart, against made-up answers: what is sent, with which version, and what shows afterwards.
import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { newMemory } from "../../app/data";
import { actionNames, arrange, type Situation } from "./actions";
import { chartOf } from "./chart";
import type { Exam } from "./exams";
import { exam, reading } from "./invented";
import { indexLines, patientLine, redLines } from "./paper";
import { usePerio } from "./usePerio";

interface Asked {
  method: string;
  address: string;
  headers: Headers;
  body: unknown;
}
const asked: Asked[] = [];
let exams: Exam[];
let granted: { PermType: string; DateLimit?: string }[];
let prefs: Record<string, string>;
/** An answer that comes instead, once, by the beginning of its address. */
let instead: [method: string, begins: string, answer: () => Response | Promise<Response>][];

const json = (body: unknown, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });
const problem = (status: number, code: string) => json({ type: "", title: code, status, code }, status);
const perioChart = () => ({
  PatNum: 912,
  Exams: exams,
  MissingTeeth: [],
  ImplantTeeth: [],
  CrownTeeth: [],
  Covers: { PatNums: [912] },
});

const lists = (): Record<string, unknown[]> => ({
  Prefs: Object.entries(prefs).map(([PrefName, ValueString]) => ({ PrefName, ValueString })),
  Defs: [
    { DefNum: 130, Category: "ImageCats", ItemOrder: 0, ItemName: "Made-up", ItemValue: "", IsHidden: false },
    { DefNum: 131, Category: "ImageCats", ItemOrder: 1, ItemName: "Tooth charts", ItemValue: "XT", IsHidden: false },
  ],
  Providers: [{ ProvNum: 7, Abbr: "MUS", IsHidden: false }],
  ForkSettings: [],
  UserOdPrefs: [],
});

function serve({ method, address, headers, body }: Asked): Response | Promise<Response> {
  const other = instead.findIndex(([of, begins]) => of === method && address.startsWith(`/api/v1${begins}`));
  const [found] = other < 0 ? [] : instead.splice(other, 1);
  if (found) return found[2]();
  if (address.startsWith("/api/v1/auth/me")) return json({ Permissions: granted });
  if (address.startsWith("/api/v1/referencedata")) {
    const names = new URL(address, "http://x").searchParams.get("Lists")?.split(",") ?? [];
    const Items = names.map((Name) => ({ Name, Version: "1", Rows: lists()[Name] }));
    return json({ Items, ServerDateTime: "2026-12-31T18:00:00Z" });
  }
  if (address.endsWith("/PerioChart")) return json(perioChart(), 200, { ETag: '"chart"' });
  const num = Number(/perioexams\/(\d+)/.exec(address)?.[1]);
  const own = exams.find((one) => one.PerioExamNum === num);
  const stored = (change: Partial<Exam>) => {
    const next = { ...exam(num || 99, "2026-12-31"), ...own, ...change, ETag: `"${num || 99}.${asked.length}"` };
    exams = own ? exams.map((one) => (one === own ? next : one)) : [...exams, next];
    const Screen = { Operation: "getPerioChart", Result: "There", ETag: '"chart"', Body: perioChart() };
    return json({ ...next, Screen }, 200, { ETag: next.ETag });
  };
  if (num && headers.get("If-Match") !== own?.ETag) return problem(412, "precondition_failed");
  if (address.endsWith("/Measures")) return stored({ Measures: (body as { Measures: never }).Measures });
  if (address.endsWith("/SkippedTeeth")) return stored({ SkippedTeeth: (body as { ToothNums: never }).ToothNums });
  if (method === "PUT") return stored(body as Partial<Exam>);
  if (method === "DELETE") {
    exams = exams.filter((one) => one !== own);
    return new Response(null, { status: 204 });
  }
  if (address === "/api/v1/perioexams") return stored({ ...(body as Partial<Exam>) });
  if (address === "/api/v1/documents/Files") return json({ PatNum: 912, FileName: "perio.png", Sha256: "00" });
  return new Response(null, { status: 204 });
}

let memory: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={memory}>{children}</QueryClientProvider>
);
beforeEach(() => {
  asked.length = 0;
  instead = [];
  exams = [exam(1, "2026-06-15"), exam(2, "2026-12-31", [reading("Probing", 3, 3, 2, 3)])];
  granted = [{ PermType: "PerioEdit" }, { PermType: "PerioEditCopy" }, { PermType: "Setup" }];
  prefs = { PerioRedProb: "4" };
  memory = newMemory();
  vi.stubGlobal("fetch", async (address: string, { method = "GET", headers, body }: RequestInit) => {
    const one = {
      method,
      address,
      headers: headers as Headers,
      body: typeof body === "string" ? JSON.parse(body) : body,
    };
    asked.push(one);
    return serve(one);
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const saves = () => asked.filter(({ method }) => method !== "GET");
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
  instead.push(["PUT", "/perioexams/2/Measures", () => problem(403, "not_granted")]);
  instead.push(["PUT", "/perioexams/2/Measures", () => problem(403, "not_granted")]);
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
  instead.push(["PUT", "/perioexams/2/Measures", () => Promise.reject(new TypeError("Failed to fetch"))]);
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
    done = await result.current.describe(before, before);
  });
  expect([done, saves().length]).toEqual([{ ok: true }, 0]);
  exams = exams.map((one) => (one.PerioExamNum === 2 ? { ...one, ProvNum: 8, ETag: '"2.9"' } : one));
  await act(async () => {
    done = await result.current.describe(before, { ...before, Note: "Made-up note" });
  });
  expect(done).toMatchObject({ ok: false, clash: [] });
  expect(saves()[0]?.body).toEqual({ Note: "Made-up note" });
  // A person presses Save again: beside the other's change.
  await act(async () => {
    done = await result.current.describe(before, { ...before, Note: "Made-up note" });
  });
  expect(done).toEqual({ ok: true });
  expect(result.current.now.exam).toMatchObject({ ProvNum: 8, Note: "Made-up note" });
});

test("skipping teeth, deleting, limits, one's own choices, the picture and the line about printing", async () => {
  const { result } = await open();
  const now = () => result.current;
  await act(async () => void (await now().skipTeeth([1, 16])));
  expect(saves().at(-1)).toMatchObject({ address: "/api/v1/perioexams/2/SkippedTeeth", body: { ToothNums: [1, 16] } });
  expect(now().now.entering?.skipped).toEqual([1, 16]);
  await act(async () => void (await now().changeLimit("Probing", true)));
  expect(saves().at(-1)?.body).toEqual({ Items: [{ PrefName: "PerioRedProb", ValueString: "5", ValueOld: "4" }] });
  await act(async () => void (await now().changeLimit("AttGing", true)));
  expect(saves().at(-1)?.body).toEqual({ Items: [{ PrefName: "PerioRedAttGing", ValueString: "0", ValueOld: null }] });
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

test("without the permission, or for an exam that is too old for it, nothing can be typed", async () => {
  granted = [{ PermType: "PerioEdit", DateLimit: "2026-12-01" }];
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
  expect(patientLine("Ines Demo", "1979-03-14")).toBe("Ines Demo (DOB: 3/14/1979)");
  expect(patientLine("Ines Demo", null)).toBe("Ines Demo");
  expect(indexLines(chart, [])[2]?.text).toBe("Bleeding Index: 1 %");
  const limits = { Probing: 4, MGJ: 0, GingMargin: 2, CAL: 5, Furcation: 1, Mobility: 1, AttGing: null };
  const lines = redLines(chart, { limits, numbering: "universal", usesRecession: true });
  expect(lines).toHaveLength(6);
  expect(lines[0]).toBe("Teeth with Probing greater than or equal to 4 mm: 3");
  expect(lines[2]).toBe("Teeth with Recession greater than or equal to 2 mm: 3");
  expect(lines[4]).toBe("Teeth with Furcations greater than or equal to class 1: none");
});
