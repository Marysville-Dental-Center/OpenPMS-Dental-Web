// SPDX-License-Identifier: AGPL-3.0-or-later
// The panel of an installment plan: a new one, a change, a colleague in between, and Delete.
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../../api/client";
import { PracticeTime } from "../../../app/clock";
import { newMemory } from "../../../app/data";
import { NoticeProvider } from "../../../app/notice";
import { SidePanelProvider } from "../../../app/panel";
import { AskProvider } from "../../../ui/Dialog";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { NewInstallment, StoredInstallment } from "./InstallmentPlan";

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
const plan = {
  InstallmentPlanNum: 4,
  PatNum: 912,
  DateAgreement: "2026-11-02",
  DateFirstPayment: "2026-12-01",
  MonthlyPayment: 45,
  APR: 0,
  Note: "",
};
let family: (typeof plan)[];
let stored: typeof plan;
let version: string;
let sent: { name: string; body: unknown; etag: string | null; key: string | null }[];

async function serve(address: string, { method = "GET", body, headers }: RequestInit = {}) {
  const say = (status: number, answer?: unknown) =>
    new Response(answer === undefined ? null : JSON.stringify(answer), {
      status,
      headers: { "Content-Type": "application/json", ETag: version },
    });
  const path = new URL(address, "http://x").pathname.replace("/api/v1", "");
  if (path === "/app/session") return say(200, session);
  if (path === "/auth/me") return say(200, { User: { UserNum: 1 }, Permissions: [{ PermType: "AccountModule" }] });
  if (path === "/capabilities") return say(200, { TimeZone: "America/Los_Angeles" });
  if (path === "/installmentplans" && method === "GET")
    return say(200, { Items: family, Next: null, ServerDateTime: "2027-01-12T10:00:00" });
  if (path === "/installmentplans/4" && method === "GET") return say(200, stored);
  if (method === "GET") return say(204);
  const given = new Headers(headers);
  sent.push({
    name: `${method} ${path}`,
    body: body ? JSON.parse(String(body)) : undefined,
    etag: given.get("If-Match"),
    key: given.get("Idempotency-Key"),
  });
  if (given.get("If-Match") && given.get("If-Match") !== version)
    return say(412, { type: "about:blank", title: "No", status: 412, code: "changed" });
  return method === "DELETE" ? say(204) : say(200, stored);
}
class Stream extends EventTarget {
  close() {}
}
const onClose = vi.fn();
beforeEach(async () => {
  sent = [];
  stored = plan;
  family = [];
  version = '"i1"';
  onClose.mockClear();
  vi.stubGlobal("fetch", vi.fn(serve));
  vi.stubGlobal("EventSource", Stream);
  setSession(session as never);
});
afterEach(() => {
  cleanup();
  setSession(null);
  vi.unstubAllGlobals();
});
const given = { PatNum: 912, who: "Demo, Ines", screens: () => [], onClose };
async function open(isNew = false) {
  const root = createRootRoute({
    component: () => (
      <PracticeTime>
        <AskProvider>
          <NoticeProvider>
            <SidePanelProvider>
              {isNew ? <NewInstallment {...given} /> : <StoredInstallment {...given} InstallmentPlanNum={4} />}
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
}
const amount = async () => (await screen.findByLabelText("Monthly Payment")) as HTMLInputElement;
const type = (label: RegExp | string, value: string) => {
  const field = screen.getByLabelText(label);
  fireEvent.change(field, { target: { value } });
  fireEvent.blur(field);
};
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

test("a new plan is the guarantor's, from today", async () => {
  await open(true);
  await amount();
  await expectNoAxeFaults();
  type("Monthly Payment", "50");
  press("Save");
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(sent).toMatchObject([
    { name: "POST /installmentplans", body: { PatNum: 912, MonthlyPayment: 50, APR: 0, Note: "" }, etag: null },
  ]);
  const { DateAgreement, DateFirstPayment } = (sent[0]?.body ?? {}) as typeof plan;
  expect(DateAgreement).toMatch(/^\d{4}-\d\d-\d\d$/);
  expect(DateFirstPayment).toBe(DateAgreement);
});

test("a family that has one already is told so before one types, and the plan can be opened", async () => {
  family = [plan];
  await open(true);
  await screen.findByText("Family already has an installment plan.");
  expect(screen.queryByLabelText("Monthly Payment")).toBeNull();
  await expectNoAxeFaults();
  press("Open it");
  expect((await amount()).value).toBe("45.00");
  expect(screen.getByRole("button", { name: "Delete" })).toBeTruthy();
});

test("only what was changed is sent, and a rate that is none is said", async () => {
  await open();
  await amount();
  type(/^APR/, "much");
  press("Save");
  await screen.findByText("Please enter a valid annual percentage rate (APR).");
  expect(sent).toEqual([]);
  type(/^APR/, "12.5");
  press("Save");
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(sent).toMatchObject([{ name: "PUT /installmentplans/4", body: { APR: 12.5 }, etag: '"i1"' }]);
  expect(Object.keys(sent[0]?.body as object)).toEqual(["APR"]);
});

test("a colleague has changed it meanwhile: theirs comes in beside one's own, and the next save goes", async () => {
  await open();
  await amount();
  type("Monthly Payment", "60");
  stored = { ...plan, Note: "From a colleague" };
  version = '"i2"';
  press("Save");
  await screen.findByText(/^Someone else changed this just now/);
  expect((screen.getByLabelText("Note") as HTMLTextAreaElement).value).toBe("From a colleague");
  expect((screen.getByLabelText("Monthly Payment") as HTMLInputElement).value).toBe("60.00");
  press("Save");
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(sent[1]).toMatchObject({ body: { MonthlyPayment: 60 }, etag: '"i2"' });
});

test("Delete asks first", async () => {
  await open();
  await amount();
  press("Delete");
  const dialog = await screen.findByRole("dialog", { name: /Delete the installment/ });
  fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(sent).toMatchObject([{ name: "DELETE /installmentplans/4", etag: '"i1"' }]);
});
