// SPDX-License-Identifier: AGPL-3.0-or-later
// The panel of a repeating charge: what it sends, and that Manual asks before it charges anything.
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../../api/client";
import { PracticeTime } from "../../../app/clock";
import { newMemory } from "../../../app/data";
import { NoticeProvider } from "../../../app/notice";
import { SidePanelProvider, useSidePanel } from "../../../app/panel";
import { AskProvider } from "../../../ui/Dialog";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { listsOf } from "../testing";
import { StoredRepeat } from "./EditRepeat";

vi.mock("../../../app/SelectPatient", () => ({
  SelectPatient: ({ onSelect }: { onSelect: (PatNum: number) => void }) => (
    <button type="button" onClick={() => onSelect(2)}>
      Ben Sample
    </button>
  ),
}));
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
const charge = {
  RepeatChargeNum: 5,
  PatNum: 1,
  ProcCode: "EX007",
  ChargeAmt: 15,
  DateStart: "2026-11-15",
  IsEnabled: true,
};
let sent: { name: string; body: unknown; etag: string | null; key: string | null }[];
let granted: string[];
let more: object;

async function serve(address: string, { method = "GET", body, headers }: RequestInit = {}) {
  const say = (status: number, answer?: unknown) =>
    new Response(answer === undefined ? null : JSON.stringify(answer), {
      status,
      headers: { "Content-Type": "application/json", ETag: '"r1"' },
    });
  const path = new URL(address, "http://x").pathname.replace("/api/v1", "");
  if (path === "/app/session") return say(200, session);
  if (path === "/auth/me")
    return say(200, { User: { UserNum: 1 }, Permissions: granted.map((PermType) => ({ PermType })) });
  if (path === "/capabilities") return say(200, { TimeZone: "America/Los_Angeles" });
  if (path === "/repeatcharges/5" && method === "GET") return say(200, { ...charge, ...more });
  if (path === "/patients/2") return say(200, { PatNum: 2, LName: "Sample", FName: "Ben", BillingCycleDay: 9 });
  if (method === "GET") return say(204);
  const given = new Headers(headers);
  sent.push({
    name: `${method} ${path}`,
    body: body ? JSON.parse(String(body)) : undefined,
    etag: given.get("If-Match"),
    key: given.get("Idempotency-Key"),
  });
  return method === "DELETE" ? say(204) : say(200, charge);
}
class Stream extends EventTarget {
  close() {}
}
const onClose = vi.fn();
beforeEach(async () => {
  sent = [];
  more = {};
  granted = ["AccountModule", "ProcComplCreate"];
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
const Panel = () => useSidePanel().panel;
async function open({
  billingDay = null,
  prefs = {},
}: {
  billingDay?: number | null;
  prefs?: Record<string, string>;
} = {}) {
  const ProcedureCodes = [{ CodeNum: 7, ProcCode: "EX007", Descript: "Made-up refill" }];
  const lists = listsOf({ ProcedureCodes, prefs } as never);
  const root = createRootRoute({
    component: () => (
      <PracticeTime>
        <AskProvider>
          <NoticeProvider>
            <SidePanelProvider>
              <StoredRepeat
                PatNum={1}
                who="Sample, Anna"
                billingDay={billingDay}
                lists={lists}
                RepeatChargeNum={5}
                onClose={onClose}
              />
              <Panel />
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
  return (await screen.findByLabelText("Charge Amount")) as HTMLInputElement;
}
const press = async (name: string) => {
  await waitFor(() => expect(screen.getByRole("button", { name }).getAttribute("aria-disabled")).not.toBe("true"));
  fireEvent.click(screen.getByRole("button", { name }));
};

test("a change is saved with the version, and nothing else is sent", async () => {
  const field = await open();
  await expectNoAxeFaults();
  fireEvent.change(field, { target: { value: "20.50" } });
  fireEvent.blur(field);
  await press("Save");
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(sent).toMatchObject([
    { name: "POST /repeatcharges/Save", etag: '"r1"', body: { PatNum: 1, RepeatChargeNum: 5, ChargeAmt: 20.5 } },
  ]);
  expect(Object.keys(sent[0]?.body as object).sort()).toEqual(["Answers", "ChargeAmt", "PatNum", "RepeatChargeNum"]);
});

const prefs = { DistributorKey: "1" };
const erx = { ProcCode: "Z100", Npi: "1234567893", ErxAccountId: "DS;12-AbC45", ProviderName: "Dr. Example" };

test("a practice sees nothing of the distributor's fields, also with such a code", async () => {
  more = erx;
  await open();
  for (const name of ["NPI", "ErxAccountId", "ProviderName", "PatNum"])
    expect(screen.queryByLabelText(name)).toBe(null);
  expect(screen.queryByRole("button", { name: "Move To" })).toBe(null);
});

test("Move To: a distributor's eRx charge goes to another patient with Save, by that patient's billing day", async () => {
  more = erx;
  await open({ billingDay: 4, prefs });
  expect((screen.getByLabelText("NPI") as HTMLInputElement).readOnly).toBe(true);
  expect(screen.getByRole("switch", { name: /^Enabled/ }).getAttribute("aria-disabled")).toBe("true");
  await expectNoAxeFaults();
  await press("Move To");
  fireEvent.click(await screen.findByRole("button", { name: "Ben Sample" }));
  await waitFor(() => expect((screen.getByLabelText(/^PatNum/) as HTMLInputElement).value).toBe("2"));
  expect((screen.getByLabelText(/^Billing Cycle Day/) as HTMLInputElement).value).toBe("9");
  expect(screen.getByRole("button", { name: "Manual" }).getAttribute("aria-disabled")).toBe("true");
  expect(sent).toEqual([]);
  await press("Save");
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]).toMatchObject({ name: "POST /repeatcharges/Save", etag: '"r1"' });
  expect(sent[0]?.body).toEqual({ PatNum: 2, RepeatChargeNum: 5, Answers: {} });
});

test("without a valid account number an eRx charge can't be moved, and the missing one can be typed", async () => {
  more = { ...erx, ErxAccountId: "" };
  await open({ prefs });
  expect(screen.getByRole("button", { name: "Move To" }).getAttribute("aria-disabled")).toBe("true");
  fireEvent.change(screen.getByLabelText("ErxAccountId"), { target: { value: "12-AbC45" } });
  await press("Save");
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]?.body).toEqual({ PatNum: 1, RepeatChargeNum: 5, ErxAccountId: "12-AbC45", Answers: {} });
});

test("Manual asks, then charges what the fields say", async () => {
  await open();
  await press("Manual");
  const dialog = await screen.findByRole("dialog");
  expect(dialog.textContent).toContain(
    "A completed procedure of $15.00, EX007, goes on the account of Sample, Anna today.",
  );
  expect(sent).toEqual([]);
  fireEvent.click(within(dialog).getByRole("button", { name: "Add" }));
  await screen.findByText("Procedure added.");
  expect(sent).toMatchObject([{ name: "POST /repeatcharges/5/AddNow", body: { ChargeAmt: 15 } }]);
  expect(sent[0]?.key).toBeTruthy();
});

test("Delete asks", async () => {
  await open();
  await press("Delete");
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }));
  await waitFor(() => expect(sent).toMatchObject([{ name: "DELETE /repeatcharges/5", etag: '"r1"' }]));
  await waitFor(() => expect(onClose).toHaveBeenCalled());
});
