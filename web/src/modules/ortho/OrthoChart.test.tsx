// SPDX-License-Identifier: AGPL-3.0-or-later
// The ortho chart as a page: typing and saving, two people at one chart, signatures, and the hardware.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { setSession } from "../../api/client";
import type { Schemas } from "../../api/types";
import { Frame } from "../../app/Frame";
import { tellHearers } from "../../app/hear";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import { copyQuestion } from "./hardware/Forms";
import { PatNum, prefs, rows, stored, today, UserNum } from "./testing";
import { times } from "./useLock";

giveSizes();

type Lock = Omit<Schemas["OrthoChartLock"], "PatNum">;
const mine: Lock = { Holder: "User", UserNum };
const theirs: Lock = { Holder: "User", UserNum: 2 };
const free: Lock = { Holder: "Free", UserNum: null };

let lock: Lock;
let chart: Schemas["OrthoChartRowWhole"][];
let hardware: Schemas["OrthoHardware"][];
let permissions: string[];
let refusal: object | null;
/** The server lists `LockFrom`. */
let knowsFrom: boolean;
let asked: { method: string; path: string; body: unknown; key: string | null }[];
/** Of each word about who has the chart: whether the browser sends it though the page is gone. */
let kept: boolean[];
/** Pages of the audit trail. */
let trail: object[];
/** Of saves, one after the other: done without an answer, or not done and without one. */
let losing: ("done" | "not done")[];
/** So long a save takes until its answer, in milliseconds. */
let slow: number;
/** What was done, by its key: the API does nothing twice. */
let made: Map<string, unknown>;
let usual: typeof times;
const own = { ...times };
let stream: EventTarget | undefined;
/** What went out with which version. */
let versions: string[] = [];
let hardwareVersion = "h1";

const session = {
  SessionId: "s1",
  CsrfToken: "secret",
  User: { UserNum, UserName: "fdummy" },
  EndsAt: "2027-01-12T22:00:00Z",
  IdleMinutes: 20,
  Workstation: { Name: "MADE-UP", IsShared: false, HasHelper: false },
  Version: "0",
};
const piece = (OrthoHardwareNum: number, kind: "Bracket" | "Wire", ToothRange: string, more: object = {}) => ({
  OrthoHardwareNum,
  PatNum,
  DateExam: "2026-12-10",
  OrthoHardwareType: kind,
  OrthoHardwareSpecNum: kind === "Bracket" ? 21 : 22,
  ToothRange,
  Note: "",
  IsHidden: false,
  ...more,
});
const person = { PatNum, LName: "Demo", FName: "Leo", MiddleI: "", Preferred: "" };

function answer(method: string, path: string, body: Record<string, unknown>): unknown {
  if (path === "/app/session") return session;
  if (path === "/auth/me")
    return { UserNum, UserName: "fdummy", Permissions: permissions.map((PermType) => ({ PermType })) };
  if (path === "/referencedata")
    return {
      Items: Object.entries({
        ...rows,
        Prefs: Object.entries(prefs).map(([PrefName, ValueString]) => ({ PrefName, ValueString })),
      }).map(([Name, Rows]) => ({ Name, Version: "1", Rows })),
    };
  if (path === "/capabilities")
    return {
      TimeZone: "America/Los_Angeles",
      Parts: knowsFrom ? [{ Resources: [{ Path: "/orthocharts", Features: ["LockFrom"] }] }] : [],
    };
  if (path.startsWith("/chartmodules/")) return { PatNum, ToothInitials: [], OrthoHardwares: hardware };
  if (path.endsWith("/OrthoChart"))
    return {
      PatNum,
      Patient: { ...person, PriProv: 7, PatStatus: "Patient", IsMerged: false },
      Lock: { PatNum, ...lock },
      Rows: chart,
      PatFields: [{ PatFieldNum: 1, PatNum, FieldName: "Retainer", FieldValue: "Lower" }],
      Ortho: { DateFirstProc: "2026-03-12", MonthsTotal: 24, MonthsInTreatment: 10 },
    };
  const from = body?.From as Partial<Lock> | undefined;
  const isStill = !from || (from.Holder === lock.Holder && (from.UserNum ?? null) === (lock.UserNum ?? null));
  if (path.endsWith("/SetOrthoLock") && isStill)
    lock = { Holder: body.Holder as Lock["Holder"], UserNum: body.Holder === "User" ? UserNum : null };
  if (path.endsWith("OrthoLock")) return { PatNum, ...lock };
  if (path === "/patfields/1" && method === "GET")
    return { PatFieldNum: 1, PatNum, FieldName: "Retainer", FieldValue: "Lower" };
  if (path === "/audit/trail/Record") return trail.shift() ?? { Items: [], Next: null };
  const number = Number(/^\/orthohardwares\/(\d+)$/.exec(path)?.[1]);
  if (number && method === "GET") return hardware.find(({ OrthoHardwareNum }) => OrthoHardwareNum === number);
  if (path === "/orthohardwares/Add") {
    const Items = (body.CopyFrom as number[]).map((one, at) => ({
      ...hardware.find(({ OrthoHardwareNum }) => OrthoHardwareNum === one),
      OrthoHardwareNum: 100 + at,
      DateExam: today,
    }));
    hardware = [...hardware, ...Items];
    return { Items };
  }
  return method === "GET" ? { Items: [], Next: null, HasMore: false, ServerDateTime: "" } : {};
}

/** Saves as the API does: a row without a number is a new one. */
function store({ Rows, DeletedRows }: { Rows: Schemas["OrthoChartRowSave"][]; DeletedRows: number[] }) {
  chart = chart.filter(({ OrthoChartRowNum = 0 }) => !DeletedRows.includes(OrthoChartRowNum));
  for (const { OrthoChartRowNum, DateTimeService, Cells, Signature } of Rows) {
    const before = chart.find((one) => one.OrthoChartRowNum === OrthoChartRowNum);
    const values = Object.fromEntries([
      ...(before?.Cells ?? []).map((one) => [one.FieldName, one.FieldValue]),
      ...Cells.map((one) => [one.FieldName, one.FieldValue]),
    ]);
    const time = before?.DateTimeService ?? DateTimeService ?? "";
    // The server takes no time without its offset.
    if (!/T[\d:]+[+-]\d\d:\d\d$/.test(time)) throw new Error(`No time with an offset: ${time}`);
    const next = stored(OrthoChartRowNum ?? 60 + chart.length, time.slice(0, 10), values, {
      UserNum,
      Signature: Signature?.Strokes ? "0:new" : (before?.Signature ?? ""),
    });
    chart = [...chart.filter((one) => one !== before), next];
  }
  return { PatNum, Rows: chart };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${today}T18:00:00Z`) });
  usual = { ...own };
  times.save = 30;
  times.look = 40;
  lock = free;
  permissions = ["ChartModule", "OrthoChartEditFull"];
  chart = [
    stored(41, "2026-03-12", { "Upper Wire": "Brackets", "Record Note": "Photos" }, { Signature: "0:abc" }),
    stored(42, "2026-12-10", { "Upper Wire": "0.016", Hygiene: "Good" }),
  ];
  hardware = [piece(1, "Bracket", "3"), piece(2, "Bracket", "4"), piece(3, "Bracket", "5"), piece(4, "Wire", "3-14")];
  refusal = null;
  knowsFrom = false;
  asked = [];
  losing = [];
  kept = [];
  slow = 0;
  trail = [];
  versions = [];
  hardwareVersion = "h1";
  made = new Map();
  vi.stubGlobal("fetch", async (address: string, init: RequestInit = {}) => {
    const path = new URL(address, "http://localhost").pathname.replace("/api/v1", "");
    const method = init.method ?? "GET";
    const body = typeof init.body === "string" ? JSON.parse(init.body) : undefined;
    const key = new Headers(init.headers).get("Idempotency-Key");
    asked.push({ method, path, body, key });
    if (path.endsWith("/SetOrthoLock")) kept.push(init.keepalive === true);
    const json = { "Content-Type": "application/json" };
    if (path === "/orthocharts/Save" && refusal) {
      const problem = { type: "about:blank", title: "Refused", status: 409, ...refusal };
      return new Response(JSON.stringify(problem), { status: 409, headers: json });
    }
    if (path === "/orthocharts/Save" && key) {
      const how = losing.shift();
      if (how === "not done") throw new TypeError("no answer");
      if (!made.has(key)) {
        if (!body.TakenOver && lock.UserNum !== UserNum)
          return new Response(
            JSON.stringify({ type: "about:blank", title: "Refused", status: 409, code: "not_locked_by_you" }),
            { status: 409, headers: json },
          );
        made.set(key, store(body));
      }
      if (slow) await new Promise((done) => setTimeout(done, slow));
      if (how === "done") throw new TypeError("no answer");
      return new Response(JSON.stringify(made.get(key)), { headers: json });
    }
    versions.push(`${method} ${path} ${new Headers(init.headers).get("If-Match") ?? ""}`.trim());
    const ETag = `"${hardwareVersion}"`;
    return new Response(JSON.stringify(answer(method, path, body)), { headers: { ...json, ETag } });
  });
  vi.stubGlobal(
    "EventSource",
    class extends EventTarget {
      constructor() {
        super();
        stream = this;
      }
      close() {}
    },
  );
});
afterEach(() => {
  cleanup();
  setSession(null);
  Object.assign(times, usual);
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function open(query = "") {
  history.replaceState(null, "", `/patients/${PatNum}/ortho${query}`);
  const page = render(createElement(Frame));
  await screen.findByRole("heading", { name: "Ortho Chart", level: 1 }, { timeout: 4000 });
  return page;
}
const field = (name: string) => screen.findByRole("textbox", { name });
const type = (at: HTMLElement, value: string) => fireEvent.change(at, { target: { value } });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const savesOf = (path: string) =>
  asked.filter((one) => one.path === path).map(({ body }) => body as Record<string, unknown>);
const holders = () => savesOf(`/patientnotes/${PatNum}/SetOrthoLock`).map(({ Holder }) => Holder);
const row = (when: string) => screen.getByRole("row", { name: new RegExp(`^${when}`) });

describe("the visits", () => {
  test("whoever opens it has it; what is typed says that it isn't saved, and only that is saved", async () => {
    const { container } = await open();
    type(await field("Upper Wire, 12/31/2026"), "0.018");
    expect(holders()).toEqual(["User"]);
    expect(within(row("12/31/2026")).getByText("Unsaved")).toBeTruthy();
    expect(within(row("12/10/2026")).queryByText("Unsaved")).toBeNull();
    await expectNoAxeFaults(container);
    fireEvent.change(screen.getByRole("combobox", { name: "Hygiene, 12/10/2026" }), { target: { value: "Fair" } });
    press("Save");
    await screen.findByText("Ortho chart saved");
    expect(savesOf("/orthocharts/Save")).toEqual([
      {
        PatNum,
        Rows: [
          { OrthoChartRowNum: 42, Cells: [{ FieldName: "Hygiene", FieldValue: "Fair" }] },
          {
            DateTimeService: "2026-12-31T00:00:00-08:00",
            ProvNum: 7,
            Cells: [{ FieldName: "Upper Wire", FieldValue: "0.018" }],
          },
        ],
        DeletedRows: [],
      },
    ]);
  });

  test("what was typed stays from tab to tab; a field of the same heading elsewhere is another one", async () => {
    await open();
    type(await field("Note, 12/31/2026"), "First");
    fireEvent.click(screen.getByRole("radio", { name: "Records" }));
    expect(((await field("Note, 12/31/2026")) as HTMLTextAreaElement).value).toBe("");
    expect(screen.queryByRole("row", { name: /^12\/10/ })).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: "Visits" }));
    expect(((await field("Note, 12/31/2026")) as HTMLTextAreaElement).value).toBe("First");
  });

  test("the arrows go to the same field of the next row", async () => {
    await open();
    const last = await field("Upper Wire, 12/31/2026");
    act(() => last.focus());
    fireEvent.keyDown(last, { key: "ArrowUp" });
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Upper Wire, 12/10/2026");
  });

  test("Delete asks, can be undone, and goes with Save", async () => {
    await open();
    await field("Upper Wire, 12/31/2026");
    press("More for 12/10/2026");
    fireEvent.click(await screen.findByRole("menuitem", { name: "Delete" }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }));
    expect(await within(row("12/10/2026")).findByText("Deleted, not saved")).toBeTruthy();
    press("Save");
    await screen.findByText("Ortho chart saved");
    expect(savesOf("/orthocharts/Save")).toEqual([{ PatNum, Rows: [], DeletedRows: [42] }]);
  });

  test("Add Row makes one for a day and a provider", async () => {
    await open();
    await field("Upper Wire, 12/31/2026");
    press("Add Row");
    const form = await screen.findByRole("form", { name: "Add Row" });
    type(within(form).getByRole("textbox", { name: /: day$/ }), "12/15/2026");
    fireEvent.change(within(form).getByRole("combobox", { name: "Provider" }), { target: { value: "1" } });
    fireEvent.submit(form);
    type(await field("Note, 12/15/2026"), "Came in between");
    press("Save");
    await waitFor(() => expect(savesOf("/orthocharts/Save")).toHaveLength(1));
    expect(savesOf("/orthocharts/Save")[0]?.Rows).toEqual([
      expect.objectContaining({ DateTimeService: "2026-12-15T00:00:00-08:00", ProvNum: 7 }),
    ]);
  });

  test("Auto Note opens beside the page, asks nothing about what is typed, and goes in where one was", async () => {
    await open();
    const note = await field("Note, 12/31/2026");
    type(note, "Made up");
    act(() => note.focus());
    press("More for the ortho chart");
    fireEvent.click(await screen.findByRole("menuitem", { name: "Auto Note" }));
    expect(await screen.findByRole("heading", { name: "Compose Auto Note" })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect((note as HTMLTextAreaElement).value).toBe("Made up");
  });

  test("Insert Date puts the day into the field where one was", async () => {
    await open();
    const note = (await field("Note, 12/31/2026")) as HTMLTextAreaElement;
    type(note, "Seen ");
    act(() => note.focus());
    note.setSelectionRange(5, 5);
    press("More for the ortho chart");
    fireEvent.click(await screen.findByRole("menuitem", { name: /^Insert Date/ }));
    expect(note.value).toMatch(/^Seen \d\d\/\d\d\/\d{4}$/);
  });

  test("how long the treatment lasts, and the practice's own fields", async () => {
    await open();
    expect(await screen.findByText("9 months, 19 days")).toBeTruthy();
    expect(screen.getByText("Lower")).toBeTruthy();
    expect(screen.queryByText("Not here")).toBeNull();
  });

  test("a field of the patient is changed where it stands, by whoever has the chart", async () => {
    await open();
    await field("Upper Wire, 12/31/2026");
    fireEvent.click(screen.getByRole("button", { name: /Retainer/ }));
    const box = await screen.findByRole("textbox", { name: /Retainer/ });
    type(box, "Upper");
    fireEvent.keyDown(box, { key: "Enter" });
    // The version is looked up before the save.
    await waitFor(() => expect(savesOf("/patfields/1")).toEqual([undefined, { FieldValue: "Upper" }]));
    cleanup();
    lock = theirs;
    await open();
    await screen.findByText("Locked by: sample.");
    expect(screen.getByText("Lower")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Retainer/ })).toBeNull();
  });

  test("a window that is closed gives the chart back, without waiting for an answer", async () => {
    await open();
    await field("Upper Wire, 12/31/2026");
    act(() => void window.dispatchEvent(new Event("pagehide")));
    await waitFor(() => expect(holders()).toEqual(["User", "Free"]));
    expect(kept.at(-1)).toBe(true);
  });

  test("once somebody else has it, a closing window gives nothing back: that would take it from them", async () => {
    await open();
    await field("Upper Wire, 12/31/2026");
    lock = theirs;
    await screen.findByText("Locked by: sample.");
    act(() => void window.dispatchEvent(new Event("pagehide")));
    cleanup();
    await new Promise((done) => setTimeout(done, 50));
    expect(holders()).toEqual(["User"]);
  });

  test("nor while it was only told that it may have changed hands", async () => {
    times.look = 60_000;
    await open();
    await field("Upper Wire, 12/31/2026");
    lock = theirs;
    act(() => {
      tellHearers({ EventNum: 1, Type: "patientnote.updated", PatNum, ServerDateTime: "" });
      window.dispatchEvent(new Event("pagehide"));
    });
    await new Promise((done) => setTimeout(done, 50));
    expect(holders()).toEqual(["User"]);
  });

  test("who may only read takes nothing", async () => {
    permissions = ["ChartModule"];
    await open();
    expect(await screen.findByText(/You may read this ortho chart/)).toBeTruthy();
    expect(screen.queryByRole("textbox", { name: /Upper Wire/ })).toBeNull();
    expect(holders()).toEqual([]);
  });

  test("on leaving it is free again", async () => {
    const { unmount } = await open();
    await field("Upper Wire, 12/31/2026");
    unmount();
    await waitFor(() => expect(holders()).toEqual(["User", "Free"]));
  });
});

describe("two people at one chart", () => {
  test("somebody else has it: one reads, and Take Control waits for their save", async () => {
    lock = theirs;
    await open();
    expect(await screen.findByText("Locked by: sample.")).toBeTruthy();
    expect(screen.queryByRole("textbox", { name: /Upper Wire/ })).toBeNull();
    expect(holders()).toEqual([]);
    press("Take Control");
    expect(await screen.findByText(/Taking control/)).toBeTruthy();
    // What they have saved meanwhile.
    chart = [...chart, stored(43, "2026-12-20", { "Upper Wire": "0.017" })];
    expect(((await field("Upper Wire, 12/20/2026")) as HTMLTextAreaElement).value).toBe("0.017");
    expect(holders()).toEqual(["User"]);
  });

  test("one's own other window is told first", async () => {
    lock = mine;
    await open();
    await screen.findByText(/You have it open in another window/);
    press("Take Control");
    await field("Upper Wire, 12/31/2026");
    expect(holders()).toEqual(["SameUserTakeover", "User"]);
  });

  test("somebody takes it: what was typed is saved first", async () => {
    await open();
    type(await field("Upper Wire, 12/10/2026"), "0.018");
    lock = theirs;
    expect(await screen.findByText(/sample took control.*What you had entered was saved/)).toBeTruthy();
    expect(savesOf("/orthocharts/Save")).toEqual([expect.objectContaining({ TakenOver: true })]);
    expect(screen.queryByRole("textbox", { name: /Upper Wire/ })).toBeNull();
  });

  test("when that save is refused it still stands there, until one has control again", async () => {
    refusal = { code: "validation_failed" };
    await open();
    type(await field("Upper Wire, 12/10/2026"), "0.018");
    lock = theirs;
    await screen.findByText(/still stands here. Take control, then save it/);
    expect(within(row("12/10/2026")).getByText("0.018")).toBeTruthy();
    press("More for 12/10/2026");
    expect((await screen.findByRole("menuitem", { name: "Undo Changes" })).getAttribute("aria-disabled")).not.toBe(
      "true",
    );
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    refusal = null;
    press("Take Control");
    expect(((await field("Upper Wire, 12/10/2026")) as HTMLTextAreaElement).value).toBe("0.018");
    press("Save");
    await screen.findByText("Ortho chart saved");
    expect(savesOf("/orthocharts/Save").at(-1)).toEqual(
      expect.objectContaining({
        Rows: [{ OrthoChartRowNum: 42, Cells: [{ FieldName: "Upper Wire", FieldValue: "0.018" }] }],
      }),
    );
  });
});

describe("with a server that knows who had it", () => {
  const given = () => savesOf(`/patientnotes/${PatNum}/SetOrthoLock`);

  test("an earlier server is never sent the member", async () => {
    const page = await open();
    await field("Upper Wire, 12/10/2026");
    page.unmount();
    await waitFor(() => expect(given()).toEqual([{ Holder: "User" }, { Holder: "Free" }]));
  });

  test("leaving frees it only as one's own", async () => {
    knowsFrom = true;
    const page = await open();
    await field("Upper Wire, 12/10/2026");
    // Somebody took it a moment ago, and the page doesn't know yet.
    lock = theirs;
    page.unmount();
    await waitFor(() => expect(given().at(-1)).toEqual({ Holder: "Free", From: { Holder: "User", UserNum } }));
    expect(lock).toEqual(theirs);
  });

  test("a window that closes says so too", async () => {
    knowsFrom = true;
    await open();
    await field("Upper Wire, 12/10/2026");
    window.dispatchEvent(new Event("pagehide"));
    await waitFor(() => expect(given().at(-1)).toEqual({ Holder: "Free", From: { Holder: "User", UserNum } }));
    expect(kept.at(-1)).toBe(true);
  });

  test("it is taken from whom one saw, and from nobody else", async () => {
    knowsFrom = true;
    lock = theirs;
    await open();
    await screen.findByText("Locked by: sample.");
    press("Take Control");
    await field("Upper Wire, 12/31/2026");
    expect(given()).toEqual([{ Holder: "User", From: theirs }]);
  });
});

describe("a save without an answer", () => {
  const keys = () => asked.filter(({ path }) => path === "/orthocharts/Save").map(({ key }) => key);
  const ofToday = () => chart.filter(({ DateTimeService }) => DateTimeService?.startsWith(today));
  const noteOf = (one = ofToday()[0]) => one?.Cells.find(({ FieldName }) => FieldName === "Note")?.FieldValue;

  test("was done: the rows show it, and nothing is unsaved any more", async () => {
    await open();
    type(await field("Note, 12/31/2026"), "Made up");
    losing = ["done"];
    press("Save");
    await screen.findByText("The ortho chart was saved after all.");
    expect(screen.queryByText("Unsaved")).toBeNull();
    expect(screen.getAllByRole("row", { name: /^12\/31/ })).toHaveLength(1);
    expect(ofToday()).toHaveLength(1);
  });

  test("wasn't done: Save sends the same with the same key, and then what was typed since", async () => {
    await open();
    type(await field("Note, 12/31/2026"), "Made up");
    losing = ["not done"];
    press("Save");
    await screen.findByText(/It may have been saved/);
    type(await field("Note, 12/31/2026"), "Made up, and more");
    press("Save");
    await screen.findByText("Ortho chart saved");
    expect(keys()).toHaveLength(3);
    expect(keys()[1]).toBe(keys()[0]);
    expect(keys()[2]).not.toBe(keys()[0]);
    expect(ofToday()).toHaveLength(1);
    expect(noteOf()).toBe("Made up, and more");
  });

  test.each(["answered late", "done", "not done"] as const)(
    "%s, and meanwhile somebody takes control: no row is there twice",
    async (how) => {
      await open();
      type(await field("Note, 12/31/2026"), "Made up");
      losing = how === "answered late" ? [] : [how];
      slow = 150;
      press("Save");
      // While that save is still on its way.
      await waitFor(() => expect(keys()).toHaveLength(1));
      lock = theirs;
      await waitFor(() => expect(ofToday()).toHaveLength(1));
      await screen.findByText("Locked by: sample.");
      await waitFor(() => expect(screen.queryByText("Unsaved")).toBeNull());
      // Until nothing is on its way any more.
      await act(() => new Promise((done) => setTimeout(done, 3 * slow)));
      expect(ofToday()).toHaveLength(1);
      expect(noteOf()).toBe("Made up");
      expect(screen.queryByText("Unsaved")).toBeNull();
    },
  );

  test("one that is still running is no refusal", async () => {
    await open();
    type(await field("Note, 12/31/2026"), "Made up");
    refusal = { code: "idempotency_in_progress" };
    press("Save");
    await waitFor(() => expect(keys()).toHaveLength(1));
    await waitFor(() => expect(document.querySelector("[role=status]")).toBeTruthy());
    expect(screen.queryByText(/Nothing was saved/)).toBeNull();
    refusal = null;
    press("Save");
    await screen.findByText("Ortho chart saved");
    expect(keys()[1]).toBe(keys()[0]);
  });
});

describe("signatures", () => {
  const sign = () => {
    const box = screen.getByRole("img", { name: /Signer/ });
    for (const [kind, x] of [
      ["pointerDown", 10],
      ["pointerMove", 40],
      ["pointerUp", 40],
    ] as const)
      fireEvent[kind](box, { pointerId: 1, button: 0, clientX: x, clientY: 20 });
  };

  test("a row is signed as it is; what is typed afterwards takes it away", async () => {
    await open();
    const note = await field("Note, 12/31/2026");
    type(note, "Made up");
    sign();
    expect(await within(row("12/31/2026")).findByText("Signed, unsaved")).toBeTruthy();
    type(note, "Made up, and more");
    expect(await within(row("12/31/2026")).findByText("Unsaved")).toBeTruthy();
    sign();
    press("Save");
    await waitFor(() => expect(savesOf("/orthocharts/Save")).toHaveLength(1));
    expect(savesOf("/orthocharts/Save")[0]?.Rows).toEqual([
      expect.objectContaining({ Signature: expect.objectContaining({ Strokes: [expect.any(Array)] }) }),
    ]);
  });

  test("somebody else's signature isn't written over by chance", async () => {
    await open();
    await field("Upper Wire, 12/31/2026");
    press("03/12/2026");
    expect((await screen.findAllByText(/Signed by sample. With Change User/)).length).toBeGreaterThan(0);
  });
});

describe("whether a signature still fits", () => {
  const signedRow = (more: object) => {
    chart = [stored(41, today, { "Upper Wire": "Brackets" }, { UserNum, Signature: "0:abc", ...more })];
  };
  const cantTell = /this server doesn't say yet/;

  test("the server says so: signed, or changed since", async () => {
    signedRow({ IsSignatureValid: false });
    await open();
    await field("Upper Wire, 12/31/2026");
    expect(within(row("12/31/2026")).getByText("Signed, but changed since")).toBeTruthy();
    expect((await screen.findAllByText(/The row was changed after that/)).length).toBeGreaterThan(0);
    expect(screen.queryByText(cantTell)).toBeNull();
  });

  test("it fits", async () => {
    signedRow({ IsSignatureValid: true });
    await open();
    await field("Upper Wire, 12/31/2026");
    expect(within(row("12/31/2026")).getByText("Signed")).toBeTruthy();
    expect(screen.queryByText(cantTell)).toBeNull();
  });

  test("an earlier server doesn't say it, and the page says that", async () => {
    signedRow({});
    await open();
    await field("Upper Wire, 12/31/2026");
    expect(within(row("12/31/2026")).getByText("Signed")).toBeTruthy();
    expect(screen.getByText(cantTell)).toBeTruthy();
  });
});

describe("the audit trail", () => {
  const entry = (
    SecurityLogNum: number,
    DateService: string | null,
    LogText: string,
    PermType = "OrthoChartEditFull",
  ) => ({
    SecurityLogNum,
    LogDateTime: "2026-12-10T18:00:00Z",
    PermType,
    LogText,
    UserNum: 2,
    UserName: "sample",
    DateService,
  });

  test("the newest first, of all visits or of one; the patient's fields by themselves; older ones when asked for", async () => {
    trail = [
      { Items: [entry(9, "2026-12-10", "Wire changed"), entry(8, null, "Retainer", "PatientFieldEdit")], Next: "n1" },
      { Items: [entry(7, "2026-03-12", "Brackets entered")], Next: null },
    ];
    await open();
    await field("Upper Wire, 12/31/2026");
    press("More for the ortho chart");
    fireEvent.click(await screen.findByRole("menuitem", { name: "Audit Trail" }));
    const panel = await screen.findByRole("complementary", { name: "Ortho Audit" });
    const visits = await within(panel).findByRole("list", { name: "Audit Trail of the visits" });
    expect(visits.textContent).toContain("Wire changed");
    expect(visits.textContent).not.toContain("Retainer");
    expect(within(panel).getByRole("list", { name: "Audit Trail of the patient fields" }).textContent).toContain(
      "Retainer",
    );
    fireEvent.click(within(panel).getByRole("button", { name: "Show older entries" }));
    await within(panel).findByText("Brackets entered");
    expect(within(panel).queryByRole("button", { name: "Show older entries" })).toBeNull();
    fireEvent.click(within(panel).getByRole("button", { name: "03/12/2026 (1)" }));
    expect(within(panel).queryByText("Wire changed")).toBeNull();
    // Several at once, and one of them away again.
    fireEvent.click(within(panel).getByRole("button", { name: "12/10/2026 (1)" }));
    expect(within(panel).getByText("Wire changed")).toBeTruthy();
    expect(within(panel).getByText("Brackets entered")).toBeTruthy();
    fireEvent.click(within(panel).getByRole("button", { name: "12/10/2026 (1)" }));
    expect(within(panel).queryByText("Wire changed")).toBeNull();
    expect(within(panel).getByText("Retainer")).toBeTruthy();
    await expectNoAxeFaults(panel);
  });
});

describe("hardware", () => {
  test("Copy to Today asks with the number, and has words of its own for one", () => {
    const day = "2026-12-01";
    expect([
      copyQuestion(12, day, false),
      copyQuestion(3, day, true),
      copyQuestion(1, day, false),
      copyQuestion(1, day, true),
    ]).toEqual([
      "Copy the 12 items shown for 12/01/2026 to today?",
      "Copy the 3 selected items for 12/01/2026 to today?",
      "Copy the one item shown for 12/01/2026 to today?",
      "Copy the selected item for 12/01/2026 to today?",
    ]);
  });

  test("like brackets in one row, and Copy to Today says what it does", async () => {
    await open("?tab=0");
    const list = await screen.findByRole("grid", { name: "Hardware" }, { timeout: 4000 });
    expect(within(list).getByText("UR6-UR4")).toBeTruthy();
    expect(screen.getByText("Nothing for today yet")).toBeTruthy();
    press("Copy to Today");
    const dialog = await screen.findByRole("dialog");
    expect(dialog.textContent).toContain("Copy the 4 items shown for 12/10/2026 to today?");
    expect(dialog.textContent).toContain("12/10/2026 stays as it is.");
    fireEvent.click(within(dialog).getByRole("button", { name: "Copy to Today" }));
    await waitFor(() => expect(savesOf("/orthohardwares/Add")).toEqual([{ PatNum, CopyFrom: [1, 2, 3, 4] }]));
    expect(await screen.findByRole("heading", { name: "Hardware on 12/31/2026" })).toBeTruthy();
    expect(screen.queryByText("Nothing for today yet")).toBeNull();
  });

  test("a colleague changes a piece while one types: only one's own goes, by the version one began with", async () => {
    await open("?tab=0");
    const list = await screen.findByRole("grid", { name: "Hardware" }, { timeout: 4000 });
    fireEvent.doubleClick(within(list).getByText("UR6-UL6"));
    type(await screen.findByRole("textbox", { name: "Note" }), "Mine");
    hardware = hardware.map((one) => (one.OrthoHardwareNum === 4 ? { ...one, IsHidden: true } : one));
    hardwareVersion = "h2";
    const before = versions.length;
    const change = { EventNum: 7, Type: "orthohardware.updated", PatNum, ServerDateTime: `${today}T18:00:00Z` };
    act(() => void stream?.dispatchEvent(new MessageEvent("change", { data: JSON.stringify(change) })));
    await waitFor(() => expect(versions.slice(before)).toContain("GET /orthohardwares/4"));
    press("Save");
    await waitFor(() => expect(savesOf("/orthohardwares/4").filter(Boolean)).toEqual([{ Note: "Mine" }]));
    expect(versions).toContain('PUT /orthohardwares/4 "h1"');
  });

  test("a row of like brackets is hidden and shown again as a whole; a wire is deleted after a question", async () => {
    await open("?tab=0");
    const list = await screen.findByRole("grid", { name: "Hardware" }, { timeout: 4000 });
    const inMenu = async (row: string, name: string) => {
      fireEvent.contextMenu(within(list).getByText(row));
      fireEvent.click(await screen.findByRole("menuitem", { name }));
    };
    await inMenu("UR6-UR4", "Hide");
    await screen.findByText("3 pieces hidden");
    press("Undo");
    await screen.findByText("3 pieces shown again");
    await inMenu("UR6-UL6", "Delete");
    const dialog = await screen.findByRole("dialog", { name: "Delete selected?" });
    expect(dialog.textContent).toContain("1 piece of 12/10/2026");
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
    await screen.findByText("1 piece deleted");
    const saves = asked.filter(({ method, path }) => method !== "GET" && path.startsWith("/orthohardwares"));
    expect(saves.map(({ body }) => body)).toEqual([
      { OrthoHardwareNums: [1, 2, 3], IsHidden: true },
      { OrthoHardwareNums: [1, 2, 3], IsHidden: false },
      { OrthoHardwareNums: [4] },
    ]);
  });

  test("before adding it asks when today was not copied yet", async () => {
    await open("?tab=0");
    await screen.findByRole("grid", { name: "Hardware" }, { timeout: 4000 });
    press("Add");
    fireEvent.click(await screen.findByRole("menuitem", { name: "Prescriptions" }));
    fireEvent.click(await screen.findByRole("checkbox", { name: "Upper brackets" }));
    expect(screen.getByText("Bracket, Sample bracket, UR5,UR4,UR3")).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: "Add" }).at(-1) as HTMLElement);
    const dialog = await screen.findByRole("dialog");
    expect(dialog.textContent).toContain("make a copy of a previous exam date");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(savesOf("/orthohardwares/Add")).toEqual([]);
  });
});
