// SPDX-License-Identifier: AGPL-3.0-or-later
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test } from "vitest";
import { permissionName } from "../../../app/rights";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { codes, makeChart, PatNum } from "../testing";
import { closeChart, openChart, TestServer } from "../testServer";

giveSizes();

const batch = "POST /procedurelogs/Batch";
let server: TestServer;
beforeEach(() => {
  server = new TestServer();
  server.lists = {
    ProcButtons: [{ ProcButtonNum: 21, Description: "Build-up and crown", Category: 431, ItemOrder: 0 }],
  };
  server.chart = makeChart({
    ProcButtonQuicks: [
      { ProcButtonQuickNum: 31, Description: "Watch", CodeValue: "EX009", Surf: "", YPos: 0, ItemOrder: 0 },
      { ProcButtonQuickNum: 32, Description: "Findings", IsLabel: true, YPos: 1, ItemOrder: 0 },
    ],
  });
  server.answer(batch, { body: { Items: [{ ProcNum: 7001 }], Warnings: [] } });
});
afterEach(closeChart);

const press = (name: string | RegExp, place: HTMLElement = document.body) =>
  fireEvent.click(within(place).getByRole("button", { name }));
const pick = (name: string) => fireEvent.click(screen.getByRole("radio", { name }));
const start = async () => {
  await openChart(server);
  pick("Enter Treatment");
};
const line = () => screen.getByRole("textbox", { name: "Teeth and treatment" });
const type = (value: string) => fireEvent.change(line(), { target: { value } });
const enter = () => fireEvent.keyDown(line(), { key: "Enter" });
const sent = () => server.saves.map(({ body }) => body as Record<string, unknown>);

test("a typed line is entered with Enter, in one request with its key and the Chart as its screen", async () => {
  await start();
  type("11 b, 12, 13 mo filling");
  expect(line().getAttribute("aria-describedby")).toBeTruthy();
  expect(screen.getByText("Tooth 11, B; Tooth 12; Tooth 13, MO: Filling, TreatPlan")).toBeTruthy();
  enter();
  expect(await screen.findByText("Entered: 1 procedure.")).toBeTruthy();
  expect(sent()).toEqual([
    {
      PatNum,
      Source: "Chart",
      Picks: [
        { CodeNum: codes.filling, TeethSelected: ["11"], Surfaces: "B" },
        { CodeNum: codes.filling, TeethSelected: ["12"] },
        { CodeNum: codes.filling, TeethSelected: ["13"], Surfaces: "MO" },
      ],
      Common: { ProcStatus: "TP", Priority: null, Dx: null, Prognosis: null },
    },
  ]);
  const { headers } = server.saves[0] as (typeof server.saves)[0];
  expect(headers.get("Idempotency-Key")).toBeTruthy();
  expect(headers.get("Openpms-Screen")).toContain(`getChartModule?PatNum=${PatNum}`);
  expect((line() as HTMLInputElement).value).toBe("");
});

test("a line that isn't whole sends nothing", async () => {
  await start();
  type("12 do");
  enter();
  press("Enter");
  expect(server.saves).toEqual([]);
  expect(screen.getAllByText("Tooth 12, DO: what is done there?").length).toBeGreaterThan(0);
});

test("several that fit are offered; the arrow goes there, and the chosen one is taken", async () => {
  await start();
  type("3 treatment");
  const offered = screen.getByRole("group", { name: "What fits" });
  fireEvent.keyDown(line(), { key: "ArrowDown" });
  expect(offered.contains(document.activeElement)).toBe(true);
  press("Treatment 2, EX002", offered);
  expect(document.activeElement).toBe(line());
  enter();
  await waitFor(() => expect(sent()).toHaveLength(1));
  expect(sent()[0]?.Picks).toEqual([{ CodeNum: codes.crown, TeethSelected: ["3"] }]);
});

test("a button is sent as that button, with the status and the priority that are chosen", async () => {
  await start();
  pick("Referred");
  press("Dx, priority");
  fireEvent.change(screen.getByRole("combobox", { name: "Priority" }), { target: { value: "1" } });
  press("Watch");
  await waitFor(() => expect(sent()).toHaveLength(1));
  expect(sent()[0]).toMatchObject({
    Picks: [{ ProcButtonQuickNum: 31 }],
    Common: { ProcStatus: "R", Priority: 401 },
  });
});

test("what the carrier wants a preauthorization for is asked about once, without what is decided already", async () => {
  server.permissions = [{ PermType: "ChartModule" }, { PermType: "TPModule" }];
  const planned = (ProcNum: number, ToothNum: string) => ({
    ProcNum,
    CodeNum: codes.crown,
    ToothNum,
    ProcStatus: "TP",
  });
  server.answer("POST /procedurelogs/Batch", { body: { Items: [planned(61, "3"), planned(62, "5")], Warnings: [] } });
  const need = (ProcNum: number) => ({ ProcNum, PreAuthNeed: "Carrier" });
  server.answer(`GET /treatplanmodules/${PatNum}`, { body: { TreatPlans: [{ Rows: [need(61), need(62)] }] } });
  server.answer("GET /workflow/predeterminations", { body: { Items: [{ ProcNum: 62, State: "Declined" }] } });
  await start();
  type("3 mo filling");
  enter();
  const dialog = await screen.findByRole("dialog", { name: "Preauthorization" });
  expect(dialog.textContent).toContain("The patient's insurance carrier wants a preauthorization for: #3 Treatment 2.");
  press("Later", dialog);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

test("the status Complete says what is missing for it, and takes nothing", async () => {
  await start();
  pick("Complete");
  type("3 mo filling");
  enter();
  press("Enter");
  expect(server.saves).toEqual([]);
  closeChart();
  server.lists = { ...server.lists, prefs: { AllowSettingProcsComplete: "1" } };
  await start();
  pick("Complete");
  type("3 mo filling");
  const needed = `You need the permission "${permissionName("ProcComplCreate")}".`;
  await waitFor(() => expect(screen.getAllByText(needed).length).toBeGreaterThan(0));
  enter();
  expect(server.saves).toEqual([]);
});

test("a server that can't enter it yet is said in the line at once, and field, statuses and buttons are closed", async () => {
  server.features = [];
  await start();
  // Before anybody has typed or pointed at anything. The closed buttons say the same to who points at them.
  const said = await screen.findAllByText(/^Entering treatment here comes with the next version of the server/);
  expect(said.filter((one) => one.getAttribute("role") === "status")).toHaveLength(1);
  const place = screen.getByRole("region", { name: "Enter and plan" });
  expect((within(place).getByLabelText("Teeth and treatment") as HTMLInputElement).readOnly).toBe(true);
  expect((within(place).getByRole("group", { name: "Entry Status" }) as HTMLFieldSetElement).disabled).toBe(true);
  // What is no part of entering stays open.
  expect((within(place).getByRole("group", { name: "Parts of the Chart" }) as HTMLFieldSetElement).disabled).toBe(
    false,
  );
  type("3 mo filling");
  enter();
  expect(server.saves).toEqual([]);
});

test("what lacks is asked in one panel, then the better code; the same picks go back with the entries", async () => {
  const entry = { CodeNum: codes.filling, ToothNum: "12", ProcStatus: "TP", Pick: 0 };
  const question = { code: "auto_code", text: "Change procedure code and fee?", choices: [] };
  server.answer(
    batch,
    server.refuse("entries_incomplete", {
      Entries: [entry],
      Lacking: [
        { Entry: 0, Member: "Surf", Kind: "Surfaces", Choices: ["M", "O", "D", "B", "V", "L"], Suggested: null },
      ],
    }),
    server.refuse("question", { question, Entry: 0, CodeNum: codes.crown, Entries: [{ ...entry, Surf: "MO" }] }),
    { body: { Items: [{ ProcNum: 7001 }], Warnings: ["The fee is 0."] } },
  );
  await start();
  type("12 filling");
  enter();
  const panel = await screen.findByRole("complementary", { name: "1 question before entering" });
  await expectNoAxeFaults(panel);
  press("Enter 1 Procedure", panel);
  expect(server.saves).toHaveLength(1);
  press("M", panel);
  press("O", panel);
  press("Enter 1 Procedure", panel);
  await within(panel).findByText("Change procedure code and fee?");
  expect(sent()[1]).toMatchObject({
    Picks: sent()[0]?.Picks,
    Entries: [
      { CodeNum: codes.filling, ToothNum: "12", ProcStatus: "TP", Pick: 0, Surf: "MO", IsLingualClassV: false },
    ],
  });
  press(/^Yes/, panel);
  press("Enter 1 Procedure", panel);
  expect(await screen.findByText("Entered: 1 procedure. The fee is 0.")).toBeTruthy();
  expect(sent()[2]).toMatchObject({ Entries: [{ AutoCode: "Yes", Surf: "MO" }] });
  expect(screen.queryByText("Change procedure code and fee?")).toBeNull();
  // Each is a save of its own.
  expect(new Set(server.saves.map(({ headers }) => headers.get("Idempotency-Key"))).size).toBe(3);
});

test("a plain refusal is said, and what was typed stays", async () => {
  server.answer(batch, server.refuse("patient_missing", { detail: "The patient is gone." }));
  await start();
  type("12 do filling");
  enter();
  expect(await screen.findByText(/Enter Treatment: nothing was saved\. Refused\. The patient is gone\./)).toBeTruthy();
  expect((line() as HTMLInputElement).value).toBe("12 do filling");
});

test("without an answer the page is closed; the same goes again when somebody presses, with its own key", async () => {
  server.answer(batch, "lost", { body: { Items: [{ ProcNum: 7001 }], Warnings: [] } });
  await start();
  type("12 do filling");
  enter();
  const dialog = await screen.findByRole("dialog", { name: "Save again?" });
  within(dialog).getByText(/^No answer came, so the treatment may be saved already\./);
  expect(server.saves).toHaveLength(1);
  press("Save again", dialog);
  await screen.findByText("Entered: 1 procedure.");
  const keys = server.saves.map(({ headers }) => headers.get("Idempotency-Key"));
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBe(keys[1]);
});

test("several codes of the list go in one save, in the order in which they were chosen", async () => {
  await start();
  press("Procedure List");
  const panel = await screen.findByRole("complementary", { name: "Procedure List" });
  const grid = within(panel).getByRole("grid");
  fireEvent.change(within(panel).getByRole("searchbox"), { target: { value: "treatment 5" } });
  await waitFor(() => expect(within(grid).getAllByRole("row")).toHaveLength(2));
  const mark = (code: string, more = {}) =>
    fireEvent.pointerDown(within(grid).getByRole("gridcell", { name: code }), {
      pointerType: "mouse",
      button: 0,
      ...more,
    });
  mark("EX005");
  fireEvent.change(within(panel).getByRole("searchbox"), { target: { value: "" } });
  await within(grid).findByRole("gridcell", { name: "EX002" });
  mark("EX002", { ctrlKey: true });
  within(panel).getByText("Chosen (2): EX005, EX002");
  press("Clear", panel);
  expect(within(panel).queryByText(/^Chosen/)).toBeNull();
  mark("EX005");
  mark("EX002", { ctrlKey: true });
  // What was chosen stays, also while the search shows others.
  fireEvent.change(within(panel).getByRole("searchbox"), { target: { value: "treatment 5" } });
  await waitFor(() => expect(within(grid).getAllByRole("row")).toHaveLength(2));
  within(panel).getByText("Chosen (2): EX005, EX002");
  press("Enter 2 codes", panel);
  await waitFor(() => expect(sent()).toHaveLength(1));
  expect(sent()[0]?.Picks).toEqual([{ CodeNum: codes.cleaning }, { CodeNum: codes.crown }]);
});

test("treatment isn't entered with today's date while the one that was typed can't be read", async () => {
  await start();
  const day = screen.getByLabelText("Date");
  fireEvent.change(day, { target: { value: "13/45/2026" } });
  type("11 b filling");
  enter();
  await screen.findByText(/nothing was saved\. Please fix data entry errors first\. Date: /);
  expect(sent()).toEqual([]);
  expect(document.activeElement).toBe(day);
});
