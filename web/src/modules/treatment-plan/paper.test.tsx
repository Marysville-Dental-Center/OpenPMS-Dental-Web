// SPDX-License-Identifier: AGPL-3.0-or-later
// The paper of a plan: what fills it, how it shows, and that a print is noted. The page offers it only when the server can.
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { newMemory } from "../../app/data";
import { AskProvider } from "../../ui/Dialog";
import { DrawnPaper } from "./DrawnPaper";
import { planAnswer } from "./invented";
import { paperBody } from "./paper";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const of = { PatNum: 912, AsOf: "2026-12-31", Patient: { ClinicNum: 5 } };
const today = "2026-12-31";
const body = paperBody(of, planAnswer(4, "Saved", "Crown"), { isLimited: false, byTooth: true, today });

test("a saved plan is as it was saved, another one as it shows", () => {
  expect(body).toEqual({ PatNum: 912, TreatPlanNum: 4, ClinicNum: 5, TreatPlanShow: { ShowToothChart: false } });
  const active = planAnswer(2, "Active", "Now");
  expect(paperBody(of, active, { isLimited: true, byTooth: false, today }).TreatPlanShow).toEqual({
    ShowToothChart: false,
    SortByTooth: false,
  });
  const later = paperBody({ ...of, AsOf: "2027-02-01" }, active, { isLimited: false, byTooth: true, today });
  expect(later.TreatPlanShow).toEqual({
    ...{ ShowToothChart: false, SortByTooth: true },
    ...{ WithoutMax: true, AsOf: "2027-02-01" },
  });
});

const saves: unknown[] = [];
const show = (answer: () => Response) => {
  saves.length = 0;
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:made-up", revokeObjectURL: () => {} }));
  vi.stubGlobal("fetch", async (address: string, { body }: { body?: string }) => {
    if (address === "/app/papers/Sheets") return answer();
    if (address.endsWith("/audit/trail/Printing")) saves.push(JSON.parse(body ?? ""));
    const permissions = JSON.stringify({ Permissions: [{ PermType: "TPModule" }] });
    return new Response(permissions, { headers: { "Content-Type": "application/json" } });
  });
  render(
    <QueryClientProvider client={newMemory()}>
      <AskProvider>
        <DrawnPaper body={body} otherwise={<p>The rows instead</p>} />
      </AskProvider>
    </QueryClientProvider>,
  );
};
const no = (status: number, code: string) =>
  new Response(JSON.stringify({ type: "", title: "No", status, code }), {
    status,
    headers: { "Content-Type": "application/problem+json" },
  });

test("it shows without its tooth chart and says so; each press on Print is noted", async () => {
  show(() => new Response("%PDF-1.4 made up", { headers: { "Content-Type": "application/pdf" } }));
  await screen.findByText(/has no tooth chart yet/);
  const print = await screen.findByRole("button", { name: "Print" });
  const frame = await waitFor(() => document.querySelector("iframe") as HTMLIFrameElement);
  const pressed = vi.fn();
  Object.defineProperty(frame, "contentWindow", { value: { print: pressed, focus: () => {} } });
  expect(saves).toEqual([]);
  await waitFor(() => {
    fireEvent.click(print);
    expect(saves).toContainEqual({ Kind: "TreatPlan", TreatPlanNum: 4, Action: "Printed" });
  });
});

test("an earlier API: what there was before stands in its place; any other trouble says what it is", async () => {
  show(() => no(422, "not_filled_here"));
  await screen.findByText("The rows instead");
  cleanup();
  show(() => no(404, "not_found"));
  await screen.findByRole("button", { name: "Retry" });
  expect(screen.queryByText("The rows instead")).toBeNull();
});
