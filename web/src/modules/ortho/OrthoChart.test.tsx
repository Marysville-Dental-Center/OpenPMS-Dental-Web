// SPDX-License-Identifier: AGPL-3.0-or-later
// The ortho chart as a page: typing and saving, two people at one chart, signatures, and the hardware.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { setSession } from "../../api/client";
import type { Schemas } from "../../api/types";
import { Frame } from "../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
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
let asked: { method: string; path: string; body: unknown }[];
let usual: typeof times;
const own = { ...times };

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
  if (path === "/capabilities") return { TimeZone: "America/Los_Angeles", Parts: [] };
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
  if (path.endsWith("/SetOrthoLock"))
    lock = { Holder: body.Holder as Lock["Holder"], UserNum: body.Holder === "User" ? UserNum : null };
  if (path.endsWith("OrthoLock")) return { PatNum, ...lock };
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
  asked = [];
  vi.stubGlobal("fetch", async (address: string, init: RequestInit = {}) => {
    const path = new URL(address, "http://localhost").pathname.replace("/api/v1", "");
    const method = init.method ?? "GET";
    const body = typeof init.body === "string" ? JSON.parse(init.body) : undefined;
    asked.push({ method, path, body });
    const json = { "Content-Type": "application/json" };
    if (path === "/orthocharts/Save" && refusal) {
      const problem = { type: "about:blank", title: "Refused", status: 409, ...refusal };
      return new Response(JSON.stringify(problem), { status: 409, headers: json });
    }
    return new Response(JSON.stringify(answer(method, path, body)), { headers: json });
  });
  vi.stubGlobal(
    "EventSource",
    class extends EventTarget {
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
            DateTimeService: "2026-12-31T00:00:00",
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
      expect.objectContaining({ DateTimeService: "2026-12-15T00:00:00", ProvNum: 7 }),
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

  test("how long the treatment lasts, and the practice's own fields", async () => {
    await open();
    expect(await screen.findByText("9 months, 19 days")).toBeTruthy();
    expect(screen.getByText("Lower")).toBeTruthy();
    expect(screen.queryByText("Not here")).toBeNull();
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

describe("hardware", () => {
  test("like brackets in one row, and Copy to Today says what it does", async () => {
    await open("?tab=0");
    const list = await screen.findByRole("grid", { name: "Hardware" }, { timeout: 4000 });
    expect(within(list).getByText("UR6-UR4")).toBeTruthy();
    expect(screen.getByText("Nothing for today yet")).toBeTruthy();
    press("Copy to Today");
    const dialog = await screen.findByRole("dialog");
    expect(dialog.textContent).toContain(
      "4 pieces of 12/10/2026 are entered again with today's date. 12/10/2026 stays",
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Copy to Today" }));
    await waitFor(() => expect(savesOf("/orthohardwares/Add")).toEqual([{ PatNum, CopyFrom: [1, 2, 3, 4] }]));
    expect(await screen.findByRole("heading", { name: "Hardware on 12/31/2026" })).toBeTruthy();
    expect(screen.queryByText("Nothing for today yet")).toBeNull();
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
