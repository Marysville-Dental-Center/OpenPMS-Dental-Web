// SPDX-License-Identifier: AGPL-3.0-or-later
// Report of the recall list and of Confirmations: the columns first, then the rows of just those records.
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../api/client";
import { PracticeTime } from "../../app/clock";
import { newMemory } from "../../app/data";
import { NoticeProvider } from "../../app/notice";
import { SidePanelProvider } from "../../app/panel";
import { AskProvider } from "../../ui/Dialog";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import { definitionList, run } from "./made-up/runs.mjs";
import Report from "./panels/report";
import { type Answers, type Asked, serve } from "./testing";

giveSizes();
let asked: Asked[];
let granted: string[];
beforeEach(() => {
  granted = ["UserQuery"];
  const answers: Answers = { "GET /reports": definitionList };
  for (const name of ["RecallsRaw", "ConfirmationsRaw"])
    answers[`POST /reports/${name}/Run`] = (body) => run(name, body, "2027-01-12");
  asked = serve(
    () => granted.map((PermType) => ({ PermType })),
    () => answers,
    { Prefs: [{ PrefName: "PracticeTitle", ValueString: "Example Dental" }] },
  );
  setSession({
    SessionId: "s1",
    CsrfToken: "c",
    User: { UserNum: 1, UserName: "Fran Dummy" },
    EndsAt: "2030-01-01T00:00:00Z",
    IdleMinutes: 20,
    Workstation: { Name: "FRONT-1", IsShared: false, HasHelper: false },
    Version: "0",
  } as never);
});
afterEach(() => {
  cleanup();
  setSession(null);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
const runs = () => asked.filter(({ name }) => name.endsWith("/Run")).map(({ body }) => body?.Options);
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

function open(inputs: Parameters<typeof Report>[0]["inputs"]) {
  const root = createRootRoute({
    component: () => (
      <PracticeTime>
        <AskProvider>
          <NoticeProvider>
            <SidePanelProvider>
              <Report inputs={inputs} onClose={() => {}} />
            </SidePanelProvider>
          </NoticeProvider>
        </AskProvider>
      </PracticeTime>
    ),
  });
  const router = createRouter({ routeTree: root, history: createMemoryHistory({ initialEntries: ["/"] }) });
  render(
    <QueryClientProvider client={newMemory()}>
      <RouterProvider router={router as never} />
    </QueryClientProvider>,
  );
}

test("the columns are chosen first, those that one may not see aren't there, and the paper has each row", async () => {
  open({ RecallNums: [71, 72] });
  const box = (name: string) => screen.getByLabelText(name) as HTMLInputElement;
  await screen.findByLabelText("Last Name");
  expect([box("Last Name").checked, box("City").checked]).toEqual([true, false]);
  expect(screen.queryByLabelText("SSN")).toBeNull();
  await expectNoAxeFaults();
  press("None");
  press("OK");
  await screen.findByText("At least one field must be selected.");
  expect(runs()).toEqual([]);
  fireEvent.click(box("Last Name"));
  fireEvent.click(box("City"));
  press("OK");
  const grid = await screen.findByRole("grid", { name: "Recall Report" });
  expect(runs()).toEqual([{ RecallNums: [71, 72], Fields: ["LName", "City"] }]);
  expect(within(grid).getAllByText("Sampletown")).toHaveLength(2);
  let paper: string | null | undefined;
  vi.stubGlobal("print", () => {
    paper = document.querySelector("[data-paper]")?.textContent;
  });
  press("Print");
  await waitFor(() => expect(paper).toContain("Example Dental"));
  expect(asked.at(-1)?.body).toEqual({ Kind: "Report", Report: "RecallsRaw", Action: "Previewed" });
  press("Columns");
  expect((await screen.findByLabelText<HTMLInputElement>("City")).checked).toBe(true);
});

test("more records than the server takes at once come as one list", async () => {
  open({ AptNums: Array.from({ length: 1_200 }, (_, at) => at + 1) });
  await screen.findByLabelText("Last Name");
  press("OK");
  const grid = await screen.findByRole("grid", { name: "Confirmation Report" });
  expect(runs().map((one) => (one as { AptNums: number[] }).AptNums.length)).toEqual([1_000, 200]);
  expect(grid.getAttribute("aria-rowcount")).toBe("1201");
});

test("without the permission it says which one is missing, and asks for nothing", async () => {
  granted = ["Reports"];
  open({ RecallNums: [71] });
  await screen.findByText(/User Query/);
  expect(asked.some(({ name }) => name === "GET /reports")).toBe(false);
});
