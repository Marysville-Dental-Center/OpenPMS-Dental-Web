// SPDX-License-Identifier: AGPL-3.0-or-later
// The section Auto Ortho with its two panels: what each sends, and what they refuse.
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../../api/client";
import { PracticeTime } from "../../../app/clock";
import { newMemory } from "../../../app/data";
import { NoticeProvider } from "../../../app/notice";
import { SidePanelProvider, useSidePanel } from "../../../app/panel";
import { AskProvider } from "../../../ui/Dialog";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { AutoOrtho } from "../AutoOrtho";
import { accountOf, listsOf } from "../testing";

giveSizes();
vi.setConfig({ testTimeout: 20_000 });
const session = {
  SessionId: "s1",
  CsrfToken: "secret",
  User: { UserNum: 1, UserName: "Fran Dummy" },
  EndsAt: "2027-01-12T22:00:00Z",
  IdleMinutes: 20,
  Workstation: { Name: "FRONT-1", IsShared: false, HasHelper: false },
  Version: "0",
};
let note: Record<string, unknown>;
let plan: Record<string, unknown>;
let done: { CodeNum: number }[];
let sent: { name: string; body: unknown; etag: string | null }[];

async function serve(address: string, { method = "GET", body, headers }: RequestInit = {}) {
  const say = (status: number, answer?: unknown) =>
    new Response(answer === undefined ? null : JSON.stringify(answer), {
      status,
      headers: { "Content-Type": "application/json", ETag: '"o1"' },
    });
  const path = new URL(address, "http://x").pathname.replace("/api/v1", "");
  if (path === "/app/session") return say(200, session);
  if (path === "/auth/me") return say(200, { User: { UserNum: 1 }, Permissions: [{ PermType: "AccountModule" }] });
  if (path === "/capabilities") return say(200, { TimeZone: "America/Los_Angeles" });
  if (path === "/procedurelogs") return say(200, { Items: done, Next: null });
  const row = path === "/patientnotes/1" ? note : path === "/patplans/7" ? plan : undefined;
  if (method === "GET") return row ? say(200, row) : say(204);
  const given = body ? JSON.parse(String(body)) : undefined;
  sent.push({ name: `${method} ${path}`, body: given, etag: new Headers(headers).get("If-Match") });
  return say(200, Object.assign(row ?? {}, given));
}
class Stream extends EventTarget {
  close() {}
}
beforeEach(() => {
  note = { PatNum: 1, OrthoMonthsTreatOverride: -1, DateOrthoPlacementOverride: null };
  plan = { PatPlanNum: 7, PatNum: 1, OrthoAutoFeeBilledOverride: -1, OrthoAutoNextClaimDate: null };
  done = [];
  sent = [];
  vi.stubGlobal("fetch", vi.fn(serve));
  vi.stubGlobal("EventSource", Stream);
  setSession(session as never);
});
afterEach(() => {
  cleanup();
  setSession(null);
  vi.unstubAllGlobals();
});

const insured = (PatPlanNum: number, OrthoType: string) => ({
  PatPlan: { PatPlanNum, OrthoAutoFeeBilledOverride: -1 },
  InsSub: { SubscriberID: "S-1" },
  InsPlan: { OrthoType, OrthoAutoProcFreq: "Monthly", OrthoAutoFeeBilled: 110 },
  Carrier: { CarrierName: "Example Dental" },
});
const answer = accountOf({
  Insurance: [{ PatNum: 1, Items: [insured(7, "InitialPlusPeriodic"), insured(8, "InitialClaimOnly")] }],
} as never);
const lists = listsOf({
  prefs: { OrthoEnabled: "1", OrthoDefaultMonthsTreat: "24", OrthoPlacementProcsList: "7" },
} as never);

function Page() {
  const { panel } = useSidePanel();
  return (
    <>
      <AutoOrtho answer={answer} lists={lists} />
      {panel}
    </>
  );
}
async function open() {
  const root = createRootRoute({
    component: () => (
      <PracticeTime>
        <AskProvider>
          <NoticeProvider>
            <SidePanelProvider>
              <Page />
            </SidePanelProvider>
          </NoticeProvider>
        </AskProvider>
      </PracticeTime>
    ),
  });
  const router = createRouter({ routeTree: root, history: createMemoryHistory() });
  render(
    <QueryClientProvider client={newMemory()}>
      <RouterProvider router={router as never} />
    </QueryClientProvider>,
  );
  await screen.findByRole("grid", { name: "Auto Ortho" });
}
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const choose = async (name: RegExp) => {
  press("More for Auto Ortho");
  fireEvent.click(await screen.findByRole("menuitem", { name }));
};
const type = (label: string, value: string) => {
  const field = screen.getByLabelText(label);
  fireEvent.change(field, { target: { value } });
  fireEvent.blur(field);
};

test("Override: only what was changed is sent, and the months are a number up to 255", async () => {
  await open();
  await choose(/^Patient Ortho Months Treat: Override/);
  await screen.findByLabelText("Patient Ortho Months Treat");
  expect(screen.getByText("Now the practice's: 24")).toBeTruthy();
  await expectNoAxeFaults();
  for (const wrong of ["256", "a year"]) {
    type("Patient Ortho Months Treat", wrong);
    press("Save");
    expect(await screen.findByText("Please enter a number between 0 and 255.")).toBeTruthy();
  }
  expect(sent).toEqual([]);
  type("Patient Ortho Months Treat", "18");
  press("Save");
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]).toEqual({ name: "PUT /patientnotes/1", body: { OrthoMonthsTreatOverride: 18 }, etag: '"o1"' });
});

test("Default: the date goes, and the practice's months are written as they are today", async () => {
  await open();
  await choose(/^Ortho Placement Date: Default/);
  await waitFor(() => expect(sent).toHaveLength(1));
  await choose(/^Patient Ortho Months Treat: Default/);
  await waitFor(() => expect(sent).toHaveLength(2));
  expect(sent.map(({ body }) => body)).toEqual([
    { DateOrthoPlacementOverride: null },
    { OrthoMonthsTreatOverride: 24 },
  ]);
});

test("a plan: its own fee and the next claim, which needs a placement that is done", async () => {
  await open();
  fireEvent.doubleClick(screen.getByText("InitialPlusPeriodic"));
  const isUsual = await screen.findByLabelText("Use Default Fee");
  expect((screen.getByLabelText("Fee") as HTMLInputElement).value).toBe("110.00");
  await expectNoAxeFaults();
  fireEvent.click(isUsual);
  type("Fee", "95");
  type("Next Claim Date", "2/17/2027");
  expect((screen.getByLabelText("Next Claim Date") as HTMLInputElement).value).toBe("02/01/2027");
  press("Save");
  expect(await screen.findByText(/^Cannot enter Next Claim Date until at least one Ortho Proc/)).toBeTruthy();
  expect(sent).toEqual([]);
  done = [{ CodeNum: 7 }];
  press("Save");
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]).toEqual({
    name: "PUT /patplans/7",
    body: { OrthoAutoFeeBilledOverride: 95, OrthoAutoNextClaimDate: "2027-02-01" },
    etag: '"o1"',
  });
});

test("a plan that doesn't pay in installments says why it has no setup", async () => {
  await open();
  fireEvent.doubleClick(screen.getByText("InitialClaimOnly"));
  expect(await screen.findByText(/the insurance plan must be set to have an Ortho Claim Type/)).toBeTruthy();
});
