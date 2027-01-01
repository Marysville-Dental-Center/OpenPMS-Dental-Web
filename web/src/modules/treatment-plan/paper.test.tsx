// SPDX-License-Identifier: AGPL-3.0-or-later
// The paper of a plan: what fills it, how it shows, and that a print is noted. The page offers it only when the server can.
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { newMemory } from "../../app/data";
import { NoticeProvider } from "../../app/notice";
import { AskProvider } from "../../ui/Dialog";
import { planAnswer } from "./invented";
import { isBoxOn, paperBody, toggled, type Usual } from "./paper";
import { PlanPaper } from "./planPaper";

const pictureOf = vi.hoisted(() => vi.fn());
vi.mock("../../ui/tooth-chart/picture", async (original) => ({ ...(await original<object>()), pictureOf }));

beforeEach(() => {
  chart = { Procedures: [], ToothInitials: [], OrthoHardwares: [] };
  pictureOf.mockReset().mockImplementation(async () => new Blob(["made up"], { type: "image/png" }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const of = { PatNum: 912, AsOf: "2026-12-31", Patient: { ClinicNum: 5 } };
const today = "2026-12-31";
const body = paperBody(of, planAnswer(4, "Saved", "Crown"), { isLimited: false, byTooth: true, today });

test("a saved plan is as it was saved, another one as it shows", () => {
  expect(body).toEqual({ PatNum: 912, TreatPlanNum: 4, ClinicNum: 5, TreatPlanShow: {} });
  const active = planAnswer(2, "Active", "Now");
  expect(paperBody(of, active, { isLimited: true, byTooth: false, today }).TreatPlanShow).toEqual({
    SortByTooth: false,
  });
  const later = paperBody({ ...of, AsOf: "2027-02-01" }, active, { isLimited: false, byTooth: true, today });
  expect(later.TreatPlanShow).toEqual({
    ...{ SortByTooth: true, WithoutMax: true, AsOf: "2027-02-01" },
  });
});

test("the boxes for the paper: untouched they are the server's, and Fees takes the others along", () => {
  const usual: Usual = {
    ShowFees: true,
    ShowIns: true,
    ShowDiscount: false,
    ShowSubtotals: true,
    ShowTotals: true,
    ShowCompleted: true,
    hidden: new Set(),
  };
  const noFees = toggled({ ShowTotals: false, ShowCompleted: false }, usual, "ShowFees");
  expect(noFees).toEqual({ ShowFees: false, ShowCompleted: false });
  const on = (["ShowFees", "ShowIns", "ShowTotals", "ShowCompleted"] as const).map((box) =>
    isBoxOn(noFees, usual, box),
  );
  expect(on).toEqual([false, false, false, false]);
  expect(isBoxOn({ ShowFees: false }, usual, "ShowCompleted")).toBe(true);
  const withIns = toggled(noFees, usual, "ShowIns");
  expect(withIns).toMatchObject({ ShowFees: false, ShowIns: true });
  expect(toggled({}, usual, "ShowDiscount")).toEqual({ ShowDiscount: true });
  // Also for a saved plan, whose amounts and order stay as they were saved.
  const saved = paperBody(of, planAnswer(4, "Saved", "Crown"), { isLimited: false, byTooth: true, today }, withIns);
  expect(saved.TreatPlanShow).toEqual({ ShowFees: false, ShowCompleted: false, ShowIns: true });
});

const saves: unknown[] = [];
const asked: string[] = [];
/** What the server gets for the paper, and what it says that the chart is drawn from: nothing, where the layout has no place for one. */
const papers: Record<string, unknown>[] = [];
let chart: object | undefined;
const show = (answer: () => Response) => {
  saves.length = 0;
  asked.length = 0;
  papers.length = 0;
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:made-up", revokeObjectURL: () => {} }));
  vi.stubGlobal("fetch", async (address: string, { body }: { body?: string }) => {
    asked.push(address);
    if (address === "/app/papers/Sheets") {
      papers.push(JSON.parse(body ?? ""));
      return answer();
    }
    const json = (answer: unknown) =>
      new Response(JSON.stringify(answer), { headers: { "Content-Type": "application/json" } });
    if (address.endsWith("/sheets/Fill"))
      return json({ Sheet: {}, Fields: [], Grids: [], ...(chart && { ToothChart: chart }) });
    if (address.includes("/referencedata")) {
      const names = new URL(address, "http://localhost").searchParams.get("Lists")?.split(",") ?? [];
      return json({ Items: names.map((Name) => ({ Name, Version: "1", Rows: [] })), ServerDateTime: "" });
    }
    if (address.startsWith("/api/v1/documents/88/File")) return pdf();
    if (address.endsWith("/audit/trail/Printing")) saves.push(JSON.parse(body ?? ""));
    const permissions = JSON.stringify({ Permissions: [{ PermType: "TPModule" }] });
    return new Response(permissions, { headers: { "Content-Type": "application/json" } });
  });
  render(
    <QueryClientProvider client={newMemory()}>
      <AskProvider>
        <NoticeProvider>
          <PlanPaper body={body} sheet={<p>The rows instead</p>} />
        </NoticeProvider>
      </AskProvider>
    </QueryClientProvider>,
  );
};
const no = (status: number, code: string, more = {}) =>
  new Response(JSON.stringify({ type: "", title: "No", status, code, ...more }), {
    status,
    headers: { "Content-Type": "application/problem+json" },
  });

const pdf = () => new Response("%PDF-1.4 made up", { headers: { "Content-Type": "application/pdf" } });

test("the tooth chart is drawn once and goes with the request; the audit trail has the paper once, and each print", async () => {
  show(pdf);
  const print = await screen.findByRole("button", { name: "Print" });
  await waitFor(() => expect(document.querySelector("iframe")).toBeTruthy());
  const frame = document.querySelector("iframe") as HTMLIFrameElement;
  const pressed = vi.fn();
  Object.defineProperty(frame, "contentWindow", { value: { print: pressed, focus: () => {} } });
  const entry = { Kind: "TreatPlan", TreatPlanNum: 4 };
  await waitFor(() => expect(saves).toEqual([{ ...entry, Action: "Previewed" }]));
  await waitFor(() => {
    fireEvent.click(print);
    expect(saves).toContainEqual({ ...entry, Action: "Printed" });
  });
});

test("the picture goes as a PNG in Base64, and nothing is said of a chart that is there", async () => {
  show(pdf);
  await screen.findByRole("button", { name: "Print" });
  expect(papers).toEqual([{ ...body, ToothChartPicture: btoa("made up") }]);
  expect(pictureOf).toHaveBeenCalledTimes(1);
  expect(screen.queryByText(/without its tooth chart/)).toBeNull();
});

test.each([
  ["the browser can't draw it", () => Promise.reject(new Error("no graphics card")), "It couldn't be drawn."],
  ["it is too large", async () => ({ size: 1_000_001 }) as Blob, "Its picture is too large."],
])("when %s, the paper comes without it and says so", async (_, draw, why) => {
  pictureOf.mockImplementation(draw);
  show(pdf);
  await screen.findByText(`This paper is without its tooth chart. ${why}`);
  expect(papers).toEqual([{ ...body, TreatPlanShow: { ShowToothChart: false } }]);
});

test("a layout without a place for it: nothing is drawn, and nothing said", async () => {
  chart = undefined;
  show(pdf);
  await screen.findByRole("button", { name: "Print" });
  expect(pictureOf).not.toHaveBeenCalled();
  expect(papers).toEqual([{ ...body, TreatPlanShow: { ShowToothChart: false } }]);
  expect(screen.queryByText(/without its tooth chart/)).toBeNull();
});

test("an earlier API: what there was before stands in its place; any other trouble says what it is", async () => {
  show(() => no(422, "not_filled_here"));
  await screen.findByText("The rows instead");
  cleanup();
  show(() => no(404, "not_found"));
  await screen.findByRole("button", { name: "Retry" });
  expect(screen.queryByText("The rows instead")).toBeNull();
});

test("a plan that somebody has signed meanwhile isn't drawn: its kept copy shows, or why there is none", async () => {
  show(() => no(409, "treat_plan_signed", { DocNum: 88 }));
  await waitFor(() => expect(document.querySelector("iframe")).toBeTruthy());
  expect(asked.some((address) => address.startsWith("/api/v1/documents/88/File"))).toBe(true);
  cleanup();
  show(() => no(409, "treat_plan_signed"));
  await screen.findByText(/^This plan is signed\. The signed paper isn't kept as a document/);
  expect(asked.some((address) => address.includes("/documents/"))).toBe(false);
});
