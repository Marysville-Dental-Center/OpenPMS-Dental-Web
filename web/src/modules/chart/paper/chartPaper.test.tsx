// SPDX-License-Identifier: AGPL-3.0-or-later
// The progress notes and the day report on paper: what the web server is sent, and what the page does when it refuses.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test } from "vitest";
import { giveSizes } from "../../../ui/testing";
import { everything } from "../filters";
import { codes, linesOf, makeChart, makeLists, other, procedure, today } from "../testing";
import { closeChart, openChart, PatNum, TestServer } from "../testServer";
import { bodyOf, type Printable } from "./body";
import { chartPaper } from "./ChartPaper";

const note = (Note: string, ProcNoteNum: number, EntryDateTime = "2026-12-11T10:00:00") => ({
  ProcNoteNum,
  EntryDateTime,
  Note,
  UserNum: 1,
});
const done = procedure(
  codes.crown,
  "C",
  { ToothNum: "14", ProcFee: 500, Notes: [note("Older", 1, "2026-12-11T09:00:00"), note("Two tablets", 2)] },
  { ObjectNum: 12, Date: "2026-12-11" },
);
const planned = procedure(codes.crown, "TP", { ToothNum: "3" }, { ObjectNum: 13, Date: "2026-12-11" });
const call = other("Commlog", { ObjectNum: 12, Date: "2026-12-12", Time: "09:10:00", Note: "Asked", Commlog: {} });
const mail = other("Email", {
  ObjectNum: 20,
  Date: "2026-12-13",
  Note: "Long",
  IsNoteCut: true,
  Email: { Subject: "Made up", SentOrReceived: "Sent" },
} as never);

const printable = (more: Partial<Printable> = {}): Printable => {
  const lists = more.lists ?? makeLists();
  const rows = [done, planned, call, mail];
  return {
    chart: makeChart({ ProgressNotes: rows }),
    rows,
    shown: linesOf([done, call, mail], lists),
    lists,
    today,
    view: undefined,
    isCustom: false,
    filter: { boxes: everything(), dates: { from: null, to: null }, teeth: [] },
    words: "",
    olderFrom: null,
    ...more,
  };
};

test("each row goes with its record's kind and number, and with what it was made from", () => {
  const body = bodyOf(printable(), { kind: "ProgressNotes" });
  expect(body).toMatchObject({ PatNum, Kind: "ProgressNotes", Known: 4, OlderFrom: null });
  expect(body.Columns.map(({ Name }) => Name).slice(0, 5)).toEqual(["Date", "Th", "Surf", "Dx", "Description"]);
  const [one, two, three] = body.Rows;
  expect(one).toMatchObject({
    ObjectType: "Procedure",
    ObjectNum: 12,
    Seen: { Date: "2026-12-11", CodeNum: codes.crown, ProcStatus: "C", ToothNum: "14", ProcFee: 500, ProcNoteNum: 2 },
    Note: "Two tablets",
  });
  expect(one?.Seen.Note).toBe("Two tablets");
  expect(one?.Cells.slice(0, 2)).toEqual(["12/11/2026", "14"]);
  expect(two).toMatchObject({ ObjectType: "Commlog", ObjectNum: 12, Seen: { Time: "09:10:00", Note: "Asked" } });
  // The paper must say that there is more of it.
  expect(three?.Note).toBe("Long\nThis e-mail goes on. Only its beginning is here.");
  expect(three?.Seen).toMatchObject({ Subject: "Made up", Note: "Long" });
});

test("what the list was showing goes along; a period by its words", () => {
  const filter = {
    boxes: { ...everything(), notes: false, commlog: false },
    dates: { from: "2026-01-01", to: "2026-12-31" },
    teeth: [],
  };
  const { Filter, Rows } = bodyOf(printable({ filter, words: " crown ", isCustom: true }), { kind: "ProgressNotes" });
  expect(Filter).toMatchObject({
    Period: "Last year",
    From: "2026-01-01",
    To: "2026-12-31",
    Search: "crown",
    IsChanged: true,
    ShowsNotes: false,
    SuperFamily: false,
  });
  expect((Filter as { Boxes: string[] }).Boxes).not.toContain("Commlog");
  expect(Rows.every(({ Note }) => Note === "")).toBe(true);
  expect(bodyOf(printable(), { kind: "ProgressNotes" }).Filter).not.toHaveProperty("Period");
});

test("the day report has what was completed on that day, whatever the boxes say, always with the notes", () => {
  const invalid = procedure(codes.crown, "D", { IsLocked: true }, { ObjectNum: 14, Date: "2026-12-11" });
  const deleted = procedure(codes.crown, "D", {}, { ObjectNum: 15, Date: "2026-12-11" });
  const boxes = { ...everything(true), completed: false, notes: false };
  const body = bodyOf(
    printable({
      rows: [done, planned, invalid, deleted, call],
      filter: { boxes, dates: { from: null, to: null }, teeth: [] },
    }),
    { kind: "HospitalDayReport", day: "2026-12-11", isWithoutPicture: true },
  );
  expect(body.Rows.map(({ ObjectNum }) => ObjectNum)).toEqual([12, 14]);
  expect(body.Rows[0]?.Note).toBe("Two tablets");
  expect(body).toMatchObject({ Day: "2026-12-11", WithoutPicture: true });
  expect(body).not.toHaveProperty("Filter");
});

// ---- Through the page ------------------------------------------------------------------------------------------------------------------

let server: TestServer;
const paper = "POST /app/papers/Chart";
beforeEach(() => {
  giveSizes();
  server = new TestServer();
  server.chart = makeChart({ ProgressNotes: [done, call] });
  chartPaper.isDrawn = true;
});
afterEach(() => {
  chartPaper.isDrawn = false;
  closeChart();
});
const papers = () => server.asked.filter(({ path }) => path === "/app/papers/Chart");
const entry = (name: RegExp) => within(screen.getByRole("menu")).getByRole("menuitem", { name });
const openMenu = () => fireEvent.click(screen.getByRole("button", { name: "More for the progress notes" }));
const panel = (name: string) => screen.findByRole("complementary", { name });

test("as long as no server draws it, the entry says that it comes later", async () => {
  chartPaper.isDrawn = false;
  await openChart(server);
  openMenu();
  expect(entry(/Print Progress Notes/).getAttribute("aria-disabled")).toBe("true");
});

test("the server enters that it was shown; the page doesn't do that a second time", async () => {
  await openChart(server);
  openMenu();
  fireEvent.click(entry(/Print Progress Notes/));
  await panel("Progress notes");
  await waitFor(() => expect(papers()).toHaveLength(1));
  expect(papers()[0]?.body).toMatchObject({ PatNum, Kind: "ProgressNotes", Known: 2 });
  expect(server.asked.filter(({ path }) => path === "/audit/trail/Printing")).toEqual([]);
});

test("when something has changed, it says what, and prints only what stands there now", async () => {
  server.answer(
    paper,
    server.refuse("chart_changed", {
      Changed: [{ ObjectType: "Procedure", ObjectNum: 12, What: ["Amount", "Note"] }],
      Gone: [{ ObjectType: "Commlog", ObjectNum: 12 }],
      New: 2,
    }),
    server.refuse("paper_layout", {}, 422),
  );
  await openChart(server);
  openMenu();
  fireEvent.click(entry(/Print Progress Notes/));
  const place = await panel("Progress notes");
  const changed = await within(place).findByText(/^Changed: 12\/11\/2026 .*\(amount, note\)$/);
  expect(changed).toBeTruthy();
  expect(within(place).getByText(/^No longer there: 12\/12\/2026 Comm/)).toBeTruthy();
  expect(within(place).getByText("2 new entries")).toBeTruthy();
  const again = within(place).getByRole("button", { name: "Print as it is now" });
  await waitFor(() => expect(again.getAttribute("aria-disabled")).not.toBe("true"));
  await waitFor(() => expect(again.getAttribute("aria-busy")).not.toBe("true"));
  fireEvent.click(again);
  await waitFor(() => expect(papers()).toHaveLength(2));
});

test("the day report goes without the picture that can't be drawn, when somebody wants that", async () => {
  server.answer(paper, server.refuse("paper_picture", {}, 422));
  server.lists = { prefs: { EasyHideHospitals: "0" } };
  await openChart(server);
  const list = screen.getByRole("treegrid", { name: "Progress Notes" });
  fireEvent.contextMenu(await within(list).findByText(/Two tablets/));
  fireEvent.click(entry(/Print Day for Hospital/));
  const place = await panel("Day report for hospital");
  fireEvent.click(await within(place).findByRole("button", { name: "Without the picture" }));
  await waitFor(() => expect(papers()).toHaveLength(2));
  expect(papers()[0]?.body).not.toHaveProperty("WithoutPicture");
  expect(papers()[1]?.body).toMatchObject({ WithoutPicture: true, Day: "2026-12-11" });
  // Once more refused, it isn't offered again.
  await waitFor(() => expect(within(place).queryByRole("button", { name: "Without the picture" })).toBeNull());
});

test("the commlogs of the super family are asked for where the practice has such families", async () => {
  const asks = () =>
    server.asked.find(({ path }) => path === `/chartmodules/${PatNum}`)?.query.get("SuperFamilyCommlogs") ?? null;
  await openChart(server);
  expect(asks()).toBeNull();
  closeChart();
  server = new TestServer();
  server.lists = { prefs: { ShowFeatureSuperfamilies: "1" } };
  await openChart(server);
  expect(asks()).toBe("true");
});
