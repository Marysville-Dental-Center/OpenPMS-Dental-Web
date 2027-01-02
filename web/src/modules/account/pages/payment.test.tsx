// SPDX-License-Identifier: AGPL-3.0-or-later
// The page of a payment: what an amount pays, what each step changes on the screen, and what Save sends. Nothing here reaches a card.
import { QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
  useParams,
} from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { PracticeTime } from "../../../app/clock";
import { newMemory } from "../../../app/data";
import { DoubtProvider } from "../../../app/doubt";
import { NoticeProvider } from "../../../app/notice";
import { SidePanelProvider, useSidePanel } from "../../../app/panel";
import { AskProvider } from "../../../ui/Dialog";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import type { Making } from "../claims/making";
import { keepMaking } from "../claims/saves";
import { keepChosen } from "../payments/saves";
import { ofPlan, windowOf, work } from "../payments/testing";
import { accountOf, rowsOf } from "../testing";
import Payment from "./payment";

giveSizes();
vi.setConfig({ testTimeout: 20_000 });

const works = vi.hoisted(() => ({ here: 0 as number | undefined }));
vi.mock("../../../app/clinicHere", () => ({ useClinicHere: () => works.here }));
const session = {
  SessionId: "s1",
  CsrfToken: "secret",
  User: { UserNum: 1, UserName: "Fran Dummy" },
  EndsAt: "2027-01-12T22:00:00Z",
  IdleMinutes: 20,
  Workstation: { Name: "FRONT-1", IsShared: false, HasHelper: false },
  Version: "0",
};
const all = ["AccountModule", "PaymentCreate", "PaymentEdit", "SplitCreatePastLockDate"];
type Window = Schemas["PaymentEditWindow"];
let granted: string[];
/** PaymentEdit reaches only to what is newer. */
let limit: string | null;
let prefs: Record<string, string>;
let programs: object[];
let previews: { Splits: object[] }[];
/** What the server says of the plans, where it works them out. */
let planStandings: object[] | undefined;
/** Lists of the practice that only some tests need. */
let extra: Record<string, object[]>;
let window: Window;
/** Only the e-mail asks for more of the patient than the window has. */
let patient: object | null;
let sent: { name: string; body: Record<string, unknown> | undefined; etag: string | null; key: string | null }[];
/** What a save answers instead, by its path, one after the other: "lost" is no answer. */
let refusals: Record<string, ("lost" | { status: number; code: string; [more: string]: unknown })[]>;
let asked: string[];
let payPlans: object[];

/** The practice's day, as the page has it. */
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date());

const stored = (more: Partial<Window> = {}): Window =>
  windowOf({
    WholeETag: '"w1"',
    Payment: { PayNum: 7, PatNum: 1, PayAmt: 50, PayType: 21, PayDate: today, CheckNum: "77", DateEntry: today },
    Splits: [
      { SplitNum: 70, SplitAmt: 38.8, PatNum: 1, ProvNum: 91, ProcNum: 11 },
      { SplitNum: 71, SplitAmt: 11.2, PatNum: 1, UnearnedType: 41 },
    ],
    ...more,
  });

const cardTransaction = {
  CardTransactionNum: 5,
  Kind: "Sale",
  Source: "PayConnect",
  State: "Prepared",
  AccountState: "Nothing",
  RunBy: "Server",
  Amount: 10,
  ClinicNum: 0,
};

const approved = { State: "Approved", AccountState: "Written", AmountApproved: 10, PayNum: 7 };
/** What was begun for the patient before, by its state; `null`: it can't be read. */
let begunBefore: object[] | null;
/** What is on record from one look to the next; the last one stays. */
let looks: object[];

async function serve(address: string, { method = "GET", body, headers }: RequestInit = {}) {
  const say = (status: number, answer?: unknown) =>
    new Response(answer === undefined ? null : JSON.stringify(answer), {
      status,
      headers: { "Content-Type": "application/json", ETag: '"x1"' },
    });
  const url = new URL(address, "http://x");
  const path = url.pathname.replace("/api/v1", "");
  if (path === "/app/session") return say(200, session);
  if (path === "/auth/me")
    return say(200, {
      User: { UserNum: 1 },
      Permissions: granted.map((PermType) => ({
        PermType,
        ...(PermType === "PaymentEdit" && limit && { DateLimit: limit }),
      })),
    });
  if (path === "/capabilities") {
    const Features = ["CardCallsByServer", "CardCallsByServer.PayConnect", "CardWaitsByServer"];
    const Resources = [{ Path: "/cardtransactions", Since: "1.0", Features }];
    const Own = planStandings && [{ Path: "/payplans", Since: "1.0", Features: ["PayPlanReckoning"] }];
    return say(200, {
      TimeZone: "America/Los_Angeles",
      Parts: [{ Name: "x", Resources: [...Resources, ...(Own ?? [])] }],
    });
  }
  if (path === "/payterminals")
    return say(200, { Items: [{ PayTerminalNum: 1, TerminalID: "T1", CCIntegration: "PayConnect" }] });
  const isCard = path.startsWith("/cardtransactions/");
  if (path === "/cardtransactions" && method === "GET") {
    const wanted = (one: object, name: string, of: string) =>
      (url.searchParams.get(name) ?? (one as Record<string, unknown>)[of]) === (one as Record<string, unknown>)[of];
    if (!begunBefore) return say(500);
    return say(200, {
      Items: begunBefore.filter((one) => wanted(one, "State", "State") && wanted(one, "Sources", "Source")),
    });
  }
  if (path === "/cardtransactions/OpenApprovals") return say(200, { Items: [] });
  if (isCard && method === "GET") {
    return say(200, { ...cardTransaction, ...((looks.length > 1 ? looks.shift() : looks[0]) ?? {}) });
  }
  if (path === "/referencedata") {
    const rows = { ...rowsOf({ prefs }), Programs: programs, ...extra } as unknown as Record<string, unknown[]>;
    return say(200, {
      Items: (url.searchParams.get("Lists") ?? "")
        .split(",")
        .map((Name) => ({ Name, Version: "1", Rows: rows[Name] ?? [] })),
      ServerDateTime: new Date().toISOString(),
    });
  }
  if (path === "/accountmodules/1")
    return granted.includes("AccountModule")
      ? say(200, accountOf())
      : say(403, { title: "No", status: 403, code: "not_granted", Permissions: ["AccountModule"] });
  if (path === "/payments/NewEdit" || path === "/payments/7/Edit") {
    asked.push(`${path}${url.search}`);
    return say(200, window);
  }
  if (path === "/payplans") return say(200, { Items: payPlans, Next: null });
  if (path === "/adjustments/NewEdit") return say(200, { IsGuarantorInCollections: true });
  if (path === "/patients/1" && patient) return say(200, patient);
  if (method === "GET") return say(204);
  const name = `${method} ${path}${url.search}`;
  const head = new Headers(headers);
  const [etag, key] = [head.get("If-Match"), head.get("Idempotency-Key")];
  const given = body instanceof FormData ? body : body && JSON.parse(String(body));
  if (given?.PreviewOnly) {
    previews.push(given);
    return say(200, { Payment: { PayNum: 0 }, Splits: [], LedgerSaveNum: 0, PayPlans: planStandings });
  }
  sent.push({ name, body: given || undefined, etag, key });
  const refusal = refusals[name]?.shift();
  if (refusal === "lost") throw new TypeError("no answer");
  if (refusal) return say(refusal.status, { type: "about:blank", title: "Refused", ...refusal });
  if (method === "DELETE") return say(204);
  if (path === "/emailattaches/Files") return say(201, { ActualFileName: "b/78" });
  if (path === "/cardtransactions/Start") return say(201, { CardTransaction: cardTransaction });
  if (isCard) return say(200, { ...cardTransaction, State: "Sent" });
  if (path === "/paysimple/achpayments/7/Check")
    return say(200, {
      PayNum: 7,
      Checked: true,
      PaymentStatusBefore: "PaySimpleAchPosted",
      PaymentStatus: "PaySimpleAchSettled",
    });
  return say(200, { Payment: { PayNum: 7 }, Splits: [], LedgerSaveNum: 1 });
}

class Stream extends EventTarget {
  close() {}
}

beforeEach(() => {
  payPlans = [];
  granted = all;
  limit = null;
  works.here = 0;
  planStandings = undefined;
  previews = [];
  prefs = {
    RigorousAccounting: "0",
    PrepaymentUnearnedType: "41",
    TpUnearnedType: "42",
    PayPlansVersion: "2",
    PrePayAllowedForTpProcs: "1",
  };
  programs = [];
  extra = {};
  patient = null;
  window = windowOf();
  sent = [];
  asked = [];
  refusals = {};
  looks = [approved];
  begunBefore = [];
  vi.stubGlobal("fetch", vi.fn(serve));
  vi.stubGlobal("EventSource", Stream);
  setSession(session as never);
});
afterEach(() => {
  cleanup();
  setSession(null);
  vi.unstubAllGlobals();
});

function Shown() {
  const { panel } = useSidePanel();
  const { which } = useParams({ strict: false }) as { which: string };
  const number = /^\d+$/.test(which) ? Number(which) : undefined;
  return (
    <>
      <Payment number={number} page={number ? undefined : which} />
      {panel}
    </>
  );
}

function open(address = "/payments/new?patient=1", first: readonly string[] = [], making?: Making) {
  const memory = newMemory();
  if (making) keepMaking(memory, making);
  keepChosen(memory, 1, new Set(first));
  const root = createRootRoute();
  const page = createRoute({
    getParentRoute: () => root,
    path: "/payments/$which",
    component: () => (
      <PracticeTime>
        <AskProvider>
          <SidePanelProvider>
            <DoubtProvider>
              <Shown />
            </DoubtProvider>
          </SidePanelProvider>
        </AskProvider>
      </PracticeTime>
    ),
  });
  const account = createRoute({
    getParentRoute: () => root,
    path: "/patients/1/account",
    component: () => <p>Account of 1</p>,
  });
  const history = createMemoryHistory({ initialEntries: [address] });
  const router = createRouter({ routeTree: root.addChildren([page, account]), history });
  render(
    <QueryClientProvider client={memory}>
      {/* Around all pages, as in the app: a word stays when one goes on. */}
      <NoticeProvider>
        <RouterProvider router={router as never} />
      </NoticeProvider>
    </QueryClientProvider>,
  );
  return history;
}
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const type = (field: HTMLElement, value: string) => {
  fireEvent.change(field, { target: { value } });
  fireEvent.blur(field);
};
const choose = async (button: string | RegExp, name: string | RegExp) => {
  press(button);
  fireEvent.click(await screen.findByRole("menuitem", { name }));
};
const amount = () => screen.findByLabelText("Amount") as Promise<HTMLInputElement>;
const list = () => screen.findByRole("table", { name: "Outstanding charges" });
const part = (name: RegExp) => screen.getByLabelText(name) as HTMLInputElement;
const filling = /^This payment, EX001 tooth 19 09\/15\/2026/;
const adjustment = /^This payment, Adjust 11\/05\/2026/;
const splitsOf = (at = 0) =>
  (
    ((sent[at]?.body ?? {}) as { Splits?: unknown }).Splits as {
      ProcNum: number | null;
      AdjNum: number | null;
      UnearnedType: number | null;
      SplitAmt: number;
    }[]
  ).map((one) => [one.ProcNum ?? one.AdjNum ?? `unearned ${one.UnearnedType}`, one.SplitAmt]);

test("an amount pays the oldest first, and Save sends the payment with its splits", async () => {
  const history = open();
  await waitFor(async () => expect(document.activeElement).toBe(await amount()));
  type(await amount(), "60");
  await waitFor(() => expect(part(filling).value).toBe("38.80"));
  expect(part(adjustment).value).toBe("14.35");
  type(screen.getByLabelText("Check #"), "1077");
  await expectNoAxeFaults(document.body);
  window = stored();
  press("Save");
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]).toMatchObject({ name: "POST /payments/Save", etag: null });
  expect(sent[0]?.body).toMatchObject({ PatNum: 1, PayAmt: 60, PayType: 21, PayDate: today, CheckNum: "1077" });
  expect(splitsOf()).toEqual([
    [11, 38.8],
    [12, 14.35],
    [13, 6.85],
  ]);
  await waitFor(() => expect(history.location.pathname).toBe("/payments/7"));
  expect(await screen.findByText("Saved")).toBeTruthy();
});

test("no answer, and then something is changed: the first payment goes again, and the change is an edit of the stored one", async () => {
  refusals["POST /payments/Save"] = ["lost"];
  const history = open();
  type(await amount(), "50");
  await waitFor(() => expect(part(filling).value).toBe("38.80"));
  type(screen.getByLabelText("Check #"), "77");
  window = stored();
  press("Save");
  await screen.findByText(
    /^No answer came, so the payment may be saved already\. Press Save again: it is saved only once\./,
  );
  type(screen.getByLabelText("Check #"), "78");
  press("Save again");
  await waitFor(() => expect(history.location.pathname).toBe("/payments/7"));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(sent).toHaveLength(2);
  expect(sent[1]).toEqual(sent[0]);
  await waitFor(() => expect((screen.getByLabelText("Check #") as HTMLInputElement).value).toBe("77"));
  type(screen.getByLabelText("Check #"), "78");
  press("Save");
  await waitFor(() => expect(sent).toHaveLength(3));
  expect(sent[2]).toMatchObject({ etag: '"w1"', body: { PayNum: 7, CheckNum: "78" } });
  expect(sent[2]?.key).not.toBe(sent[0]?.key);
});

test("what was selected in the account is paid first", async () => {
  open(undefined, ["adjustment 12"]);
  type(await amount(), "10");
  await waitFor(() => expect(part(adjustment).value).toBe("10.00"));
  expect(part(filling).value).toBe("");
});

test("after somebody changed a split nothing is proposed, and the rest becomes Unearned", async () => {
  open();
  type(await amount(), "20");
  await waitFor(() => expect(part(filling).value).toBe("20.00"));
  type(part(filling), "5");
  expect(document.body.textContent).toContain("Left to split 15.00, the rest would become Unearned (Prepayment)");
  type(await amount(), "30");
  expect(part(filling).value).toBe("5.00");
  press("Save");
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(splitsOf()).toEqual([
    [11, 5],
    ["unearned 41", 25],
  ]);
});

test("the check mark pays a charge as far as the money goes, and takes it off again", async () => {
  open();
  type(await amount(), "20");
  const box = () => screen.getByRole("checkbox", { name: /^Pay EX001 tooth 19 09/ }) as HTMLInputElement;
  await waitFor(() => expect(box().checked).toBe(true));
  fireEvent.click(box());
  expect(part(filling).value).toBe("");
  const other = screen.getByRole("checkbox", { name: /^Pay Adjust/ });
  fireEvent.click(other);
  expect(part(adjustment).value).toBe("14.35");
  fireEvent.click(box());
  expect(part(filling).value).toBe("5.65");
  fireEvent.click(screen.getByRole("checkbox", { name: /^Pay EX001 tooth 19 12/ }));
  expect(await screen.findByText(/^Nothing is left to split/)).toBeTruthy();
});

test("the list: Treat Plan, groups, and a filter", async () => {
  open();
  const table = await list();
  expect(within(table).getAllByRole("row")).toHaveLength(5);
  press(/^Group By/);
  fireEvent.click(await screen.findByRole("menuitemradio", { name: "Provider" }));
  expect(within(table).getByRole("rowheader", { name: "GRAY \u00b7 Sample, Ben" })).toBeTruthy();
  press("Filter");
  type(screen.getByLabelText("Code"), "adj");
  await waitFor(() => expect(within(table).queryByText("Procedure")).toBe(null));
  expect(screen.getByRole("button", { name: "Filter (1)" })).toBeTruthy();
  press("Clear");
  fireEvent.click(screen.getByRole("radio", { name: "Treat Plan" }));
  const planned = await screen.findByRole("table", { name: "Treatment planned procedures" });
  expect(within(planned).getAllByText("200.00").length).toBeGreaterThan(0);
});

test("an amount for a whole group goes over its charges, and the marked ones have a sum of their own", async () => {
  open();
  const table = await list();
  expect(within(table).queryByRole("rowheader", { name: /^Marked/ })).toBe(null);
  press(/^Group By/);
  fireEvent.click(await screen.findByRole("menuitemradio", { name: "Provider" }));
  const [group] = within(table).getAllByRole("textbox", { name: /^This payment, .* \u00b7 / }) as HTMLInputElement[];
  if (!group) throw new Error("no group");
  const own = group.closest("tbody") as HTMLElement;
  type(group, "40");
  const given = () =>
    (within(own).getAllByRole("textbox", { name: /^This payment, / }) as HTMLInputElement[]).map(({ value }) => value);
  await waitFor(() => expect(given()[0]).toBe("40.00"));
  const parts = given().filter((_, at) => at > 0);
  expect(parts.reduce((all, one) => all + Number(one), 0)).toBe(40);
  const marked = within(table)
    .getByRole("rowheader", { name: /^Marked \(\d\)$/ })
    .closest("tr") as HTMLElement;
  expect(marked.textContent).toContain("40.00");
  type(group, "");
  await waitFor(() => expect(within(table).queryByRole("rowheader", { name: /^Marked/ })).toBe(null));
});

/** Three charges of one provider, all paid, in their group. `isOwn`: only what the payment is on shows. */
const paidGroup = async ({ isOwn = true } = {}) => {
  const charges = [work(11, 50), work(12, 30), work(13, 20)];
  const AccountCharges = { ...windowOf().AccountCharges, Charges: charges };
  const of = (ProcNum: number, SplitAmt: number, ProvNum = 91) => ({
    SplitNum: 60 + ProcNum,
    ProcNum,
    SplitAmt,
    PatNum: 1,
    ProvNum,
  });
  const { Payment } = stored();
  // The provider of the last one was changed in Edit Payment Split.
  window = stored({
    Payment: { ...Payment, PayAmt: 90 } as typeof Payment,
    Splits: [of(11, 50), of(12, 30), of(13, 20, 92)] as Window["Splits"],
    AccountCharges,
  });
  open("/payments/7");
  const table = await list();
  press(/^Group By/);
  fireEvent.click(await screen.findByRole("menuitemradio", { name: "Provider" }));
  if (isOwn) {
    press("Filter");
    fireEvent.click(screen.getByLabelText("Only what this payment is on"));
  }
  const fields = () =>
    within(table).getAllByRole("textbox", { name: /^This payment, / }) as [HTMLInputElement, ...HTMLInputElement[]];
  const key = (value: string, field = fields()[0]) => fireEvent.change(field, { target: { value } });
  fields()[0].focus();
  return { fields, key, values: () => fields().map(({ value }) => value) };
};
const sentSplits = () =>
  ((sent[0]?.body ?? {}) as { Splits: { SplitNum?: number; SplitAmt: number; ProvNum: number }[] }).Splits.map(
    (one) => [one.SplitNum, one.SplitAmt, one.ProvNum],
  );
const kept = [
  [71, 50, 91],
  [72, 30, 91],
  [73, 10, 92],
];

test.each(["Ctrl+S", "the button", "Enter"])(
  "an amount for a group is laid when it is typed, and not at each key; saved by %s it keeps the stored splits",
  async (way) => {
    const { fields, key, values } = await paidGroup();
    expect(screen.queryByRole("button", { name: "Save" })).toBe(null);
    key("9");
    expect(values()).toEqual(["9", "50.00", "30.00", "20.00"]);
    // It isn't laid yet, and counts as unsaved already.
    expect(screen.getByRole("button", { name: "Save" })).toBeTruthy();
    key("");
    expect(values()).toHaveLength(4);
    key("90");
    if (way === "Enter") {
      fireEvent.keyDown(fields()[0], { key: "Enter" });
      await waitFor(() => expect(values()).toEqual(["90.00", "50.00", "30.00", "10.00"]));
    }
    if (way === "the button") press("Save");
    else fireEvent.keyDown(fields()[0], { key: "s", ctrlKey: true });
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sentSplits()).toEqual(kept);
  },
);

test("leaving the field of a group lays its amount once", async () => {
  const { fields, key, values } = await paidGroup();
  key("9");
  key("90");
  fireEvent.blur(fields()[0]);
  await waitFor(() => expect(values()).toEqual(["90.00", "50.00", "30.00", "10.00"]));
  fireEvent.blur(fields()[0]);
  press("Save");
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sentSplits()).toEqual(kept);
});

test.each([
  { isOwn: true, way: "Ctrl+S" },
  { isOwn: false, way: "Ctrl+S" },
  { isOwn: true, way: "blur" },
  { isOwn: false, way: "Enter" },
])("the amount of a charge that is emptied and typed anew keeps its stored split and provider: %o", async (how) => {
  const { fields, key, values } = await paidGroup(how);
  const field = fields()[3] as HTMLInputElement;
  field.focus();
  key("", field);
  expect(values()).toHaveLength(4);
  key("1", field);
  key("10", field);
  expect(screen.getByRole("button", { name: "Save" })).toBeTruthy();
  if (how.way === "blur") fireEvent.blur(field);
  if (how.way === "Enter") fireEvent.keyDown(field, { key: "Enter" });
  if (how.way === "Ctrl+S") fireEvent.keyDown(field, { key: "s", ctrlKey: true });
  else {
    await waitFor(() => expect(values()).toEqual(["90.00", "50.00", "30.00", "10.00"]));
    press("Save");
  }
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sentSplits()).toEqual(kept);
});

test("a check mark or the group while an amount is typed beside a charge: one of them counts, never both", async () => {
  const { fields, key, values } = await paidGroup();
  const field = (at: number) => fields()[at] as HTMLInputElement;
  const [, , , box] = screen.getAllByRole("checkbox", { name: /^Pay / });
  key("7", field(3));
  // The check mark takes the charge off, whatever was typed.
  fireEvent.click(box as HTMLElement);
  await waitFor(() => expect(values()).toEqual(["80.00", "50.00", "30.00"]));
  // The mark of another charge: what was typed beside this one is laid first.
  key("25", field(2));
  fireEvent.click(screen.getAllByRole("checkbox", { name: /^Pay / })[1] as HTMLElement);
  await waitFor(() => expect(values()).toEqual(["25.00", "25"]));
  // The group's amount is over what is laid.
  key("12", field(1));
  key("18", field(0));
  fireEvent.blur(field(0));
  await waitFor(() => expect(values()).toEqual(["18.00", "18.00"]));
});

test("an amount that is emptied and left takes the splits of the charge away", async () => {
  const { fields, key, values } = await paidGroup();
  key("", fields()[3]);
  fireEvent.blur(fields()[3] as HTMLInputElement);
  await waitFor(() => expect(values()).toEqual(["80.00", "50.00", "30.00"]));
  key("0", fields()[2]);
  fireEvent.blur(fields()[2] as HTMLInputElement);
  await waitFor(() => expect(values()).toEqual(["50.00", "50.00"]));
});

test.each([
  { at: "the group", by: "an amount beside a charge" },
  { at: "the group", by: "the mark of a charge" },
  { at: "the group", by: "the mark of the group" },
  { at: "a charge", by: "the mark of a charge" },
  { at: "a charge", by: "the mark of the group" },
])("a fault in $at goes when $by takes its place, and no other does", async ({ at, by }) => {
  const { fields, key, values } = await paidGroup({ isOwn: false });
  const field = (which: number) => fields()[which] as HTMLInputElement;
  const mark = (which: number) =>
    fireEvent.click(screen.getAllByRole("checkbox", { name: /^Pay / })[which] as HTMLElement);
  // The last charge has nothing yet.
  mark(3);
  await waitFor(() => expect(values()).toEqual(["80.00", "50.00", "30.00", ""]));
  const wrong = at === "the group" ? 0 : 3;
  field(wrong).focus();
  key("4x", field(wrong));
  fireEvent.blur(field(wrong));
  expect(field(wrong).value).toBe("4x");
  if (at === "a charge") {
    // An amount beside another charge changes nothing of it.
    key("30", field(2));
    fireEvent.blur(field(2));
    expect(field(3).value).toBe("4x");
  }
  if (by === "an amount beside a charge") {
    key("10", field(3));
    fireEvent.blur(field(3));
  } else mark(by === "the mark of the group" ? 0 : 3);
  await waitFor(() => expect(values()).toEqual(["90.00", "50.00", "30.00", "10.00"]));
  press("Save");
  await waitFor(() => expect(sent).toHaveLength(1));
});

test("a fault beside a charge goes with its text when the amount of the payment pays the charge, and stays else", async () => {
  open();
  const sum = await amount();
  fireEvent.change(part(filling), { target: { value: "4x" } });
  fireEvent.change(part(adjustment), { target: { value: "5x" } });
  type(sum, "20");
  await waitFor(() => expect(part(filling).value).toBe("20.00"));
  expect(part(adjustment).value).toBe("5x");
  press("Save");
  await screen.findByText(/^Please fix data entry errors first/);
  type(sum, "53.15");
  await waitFor(() => expect(part(adjustment).value).toBe("14.35"));
  press("Save");
  await waitFor(() => expect(sent).toHaveLength(1));
});

test("what is typed wrong goes with its field, and a good amount for the group takes the place of a wrong one in it", async () => {
  const first = await paidGroup();
  first.key("4x");
  fireEvent.keyDown(first.fields()[0], { key: "s", ctrlKey: true });
  await screen.findByText(/^Please fix data entry errors first/);
  expect(sent).toEqual([]);
  press(/^Group By/);
  fireEvent.click(await screen.findByRole("menuitemradio", { name: "None" }));
  expect(first.values()).toEqual(["50.00", "30.00", "20.00"]);
  press(/^Group By/);
  fireEvent.click(await screen.findByRole("menuitemradio", { name: "Provider" }));
  first.key("4x", first.fields()[2]);
  fireEvent.blur(first.fields()[2] as HTMLInputElement);
  first.fields()[0].focus();
  first.key("90");
  fireEvent.keyDown(first.fields()[0], { key: "s", ctrlKey: true });
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sentSplits()).toEqual(kept);
});

test("Edit Payment Split: what is left on the procedure, another amount, and off the procedure", async () => {
  open();
  type(await amount(), "38.80");
  await waitFor(() => expect(part(filling).value).toBe("38.80"));
  await choose(/^More: EX001 tooth 19 09/, "Edit Split");
  const panel = await screen.findByRole("region", { name: "Edit Payment Split" });
  expect(panel.textContent).toContain("Remaining$0.00");
  type(within(panel).getByLabelText("Amount"), "30");
  expect(panel.textContent).toContain("Remaining$8.80");
  fireEvent.click(within(panel).getByRole("button", { name: "Remainder $38.80" }));
  expect(panel.textContent).toContain("Remaining$0.00");
  type(within(panel).getByLabelText("Amount"), "30");
  await expectNoAxeFaults(panel);
  fireEvent.click(within(panel).getByRole("button", { name: "Detach" }));
  fireEvent.click(within(panel).getByRole("button", { name: "Save" }));
  expect(await within(panel).findByText(/^You must attach a procedure/)).toBeTruthy();
  fireEvent.click(within(panel).getByRole("button", { name: "Attach" }));
  fireEvent.click(await within(panel).findByRole("button", { name: /Adjust/ }));
  fireEvent.click(within(panel).getByRole("button", { name: "Save" }));
  await waitFor(() => expect(part(adjustment).value).toBe("30.00"));
  expect(part(filling).value).toBe("");
});

test("a split goes on one of several payment plans", async () => {
  const plan = { Type: "Patient" as const, PatNum: 1, IsClosed: false, TotalCost: 840, Balance: 140, Due: 0 };
  window = windowOf({
    PayPlans: [
      { ...plan, PayPlanNum: 15, Date: "2026-02-10" },
      { ...plan, PayPlanNum: 16, Date: "2026-12-31" },
    ],
  });
  const of = { PatNum: 1, Guarantor: 1 };
  payPlans = [
    { ...of, PayPlanNum: 15, PayPlanDate: "2026-02-10" },
    { ...of, PayPlanNum: 16, PayPlanDate: "2026-12-31" },
    // An insurance's is never offered.
    { ...of, PayPlanNum: 17, PayPlanDate: "2026-12-31", PlanNum: 61 },
  ];
  open();
  type(await amount(), "10");
  await waitFor(() => expect(part(filling).value).toBe("10.00"));
  press("Delete All");
  press("Add Split");
  const panel = await screen.findByRole("region", { name: "Edit Payment Split" });
  fireEvent.click(within(panel).getByRole("checkbox", { name: "Attached to Payment Plan" }));
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(within(dialog).getByRole("radio", { name: "12/31/2026" }));
  fireEvent.click(within(dialog).getByRole("button", { name: "OK" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBe(null));
  const check = within(panel).getByRole("checkbox", { name: "Attached to Payment Plan" }) as HTMLInputElement;
  await waitFor(() => expect(check.checked).toBe(true));
  fireEvent.click(within(panel).getByRole("button", { name: "Save" }));
  press("Save");
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]?.body?.["Splits"]).toMatchObject([{ SplitAmt: 10, PayPlanNum: 16, UnearnedType: 41 }]);
});

test("the API's questions are asked in its words, and the plan's answer goes where it belongs", async () => {
  const question = (code: string, text: string, choices: object[]) => ({
    status: 409,
    code: "question",
    question: { code, text, choices },
  });
  refusals["POST /payments/Save"] = [
    question("plan_overpaid", "Made-up question about a plan.", [
      { value: "Principal", label: "Pay on principal" },
      { value: "Prepayment", label: "Make a prepayment" },
    ]),
  ];
  open();
  type(await amount(), "10");
  await waitFor(() => expect(part(filling).value).toBe("10.00"));
  press("Save");
  fireEvent.click(await screen.findByRole("button", { name: "Make a prepayment" }));
  await waitFor(() => expect(sent).toHaveLength(2));
  expect(sent[1]?.body).toMatchObject({ PlanOverpayment: "Prepayment", Answers: {} });
});

test("a family that is with the collection agency: one says whom the money is from", async () => {
  programs = [{ ProgramNum: 9, ProgName: "Transworld", Enabled: true }];
  open();
  type(await amount(), "10");
  await screen.findByRole("group", { name: /has been sent to TSI/ });
  press("Save");
  expect(await screen.findByText("Please choose whom the payment is from.")).toBeTruthy();
  fireEvent.click(screen.getByRole("radio", { name: /^No - this payment is from TSI/ }));
  press("Save");
  await waitFor(() => expect(sent[0]?.body).toMatchObject({ IsFromCollections: true }));
});

test("a stored payment: Save sends its number, its version and all its splits", async () => {
  window = stored();
  open("/payments/7");
  expect((await amount()).value).toBe("50.00");
  expect(within(await list()).getByText("Unearned (Prepayment)")).toBeTruthy();
  press(/^Back to Account/);
  cleanup();
  open("/payments/7");
  type(await amount(), "60");
  press("Save");
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]).toMatchObject({ etag: '"w1"', body: { PayNum: 7, PayAmt: 60, CheckNum: "77" } });
  expect(splitsOf()).toEqual([
    [11, 38.8],
    ["unearned 41", 11.2],
    ["unearned 41", 10],
  ]);
});

test("Surcharge Fee: shown where there is one, and no number is refused", async () => {
  window = stored();
  window = { ...window, Payment: { ...window.Payment, MerchantFee: 1.5 } } as typeof window;
  open("/payments/7");
  const fee = (await screen.findByLabelText("Surcharge Fee")) as HTMLInputElement;
  expect(fee.value).toBe("1.50");
  type(fee, "a lot");
  press("Save");
  expect(await screen.findByText("Please enter a valid amount for 'Surcharge Fee'.")).toBeTruthy();
  expect(sent).toHaveLength(0);
  type(fee, "2");
  press("Save");
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]?.body).toMatchObject({ PayNum: 7, MerchantFee: 2 });
});

test("changed by somebody else meanwhile: what was typed stays, and one sees it", async () => {
  window = stored();
  open("/payments/7");
  type(await amount(), "60");
  refusals["POST /payments/Save"] = [{ status: 412, code: "precondition_failed" }];
  press("Save");
  expect(await screen.findByText(/^Someone else changed this payment meanwhile/)).toBeTruthy();
  expect((await amount()).value).toBe("60.00");
});

test("Delete asks, and leads back to the account", async () => {
  window = stored();
  const history = open("/payments/7");
  await amount();
  await choose("More actions", "Delete");
  const question = await screen.findByRole("dialog");
  expect(question.textContent).toContain("This will delete the entire payment and all splits.");
  fireEvent.click(within(question).getByRole("button", { name: "Delete" }));
  await waitFor(() => expect(sent).toMatchObject([{ name: "DELETE /payments/7", body: undefined, etag: '"w1"' }]));
  await waitFor(() => expect(history.location.pathname).toBe("/patients/1/account"));
});

test("Refund gives back a part, as a payment of its own", async () => {
  window = stored();
  const history = open("/payments/7?refund=1");
  const panel = await screen.findByRole("region", { name: "Refund" });
  type(within(panel).getByLabelText(/^Amount to refund/), "20");
  fireEvent.click(within(panel).getByRole("button", { name: "Save" }));
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]).toMatchObject({
    name: "POST /payments/7/Refund",
    etag: '"w1"',
    body: { PayAmt: 20, PayType: 21, PayDate: today },
  });
  await waitFor(() => expect(history.location.pathname).toBe("/patients/1/account"));
});

test("a payment by card: its amount stays, and nothing here gives it back", async () => {
  window = stored({ CardTransactions: [{ CardTransactionNum: 1 } as Window["CardTransactions"][number]] });
  open("/payments/7?refund=1");
  expect((await amount()).readOnly).toBe(true);
  expect(screen.queryByRole("region", { name: "Refund" })).toBe(null);
  expect(screen.getByText("Refund: A payment by card goes back with Return or Void.")).toBeTruthy();
  press("More actions");
  const [refund] = await screen.findAllByRole("menuitem", { name: /^Refund/ });
  expect(refund?.getAttribute("aria-disabled")).toBe("true");
  expect(sent).toEqual([]);
});

/** 25.00 is paid ahead, and more than that is owed. */
const paidAhead = () => {
  const given = windowOf();
  window = {
    ...given,
    AccountCharges: {
      ...given.AccountCharges,
      IsTransfer: true,
      Charges: [
        { ...work(0, -25), Type: "PaySplit", SplitNum: 5, UnearnedType: 41, Left: null },
        ...given.AccountCharges.Charges.map((one) => ({ ...one, Left: null })),
      ],
      Unearned: [{ UnearnedType: 41, IsHidden: false, Amount: 25 }],
    },
  };
};
test("Allocate Unearned: what one checks gets the money that was paid ahead, on a payment of nothing", async () => {
  paidAhead();
  const history = open("/payments/new?patient=1&allocate=1", ["adjustment 12"]);
  await waitFor(() => expect(part(adjustment).value).toBe("14.35"));
  expect(asked[0]).toContain("IsTransfer=true");
  fireEvent.click(screen.getByRole("checkbox", { name: /^Pay EX001 tooth 19 09/ }));
  await waitFor(() => expect(document.body.textContent).toContain("allocated 25.00"));
  press("Save");
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]?.body).toMatchObject({ PayAmt: 0, PayType: null });
  expect(splitsOf().map(([on, one]) => [on, one])).toEqual([
    ["unearned 41", -25],
    [11, 25],
  ]);
  await waitFor(() => expect(history.location.pathname).toBe("/patients/1/account"));
});

test.each(["blur", "Enter", "Ctrl+S"])(
  "Allocate Unearned: an amount above what was paid ahead shows as what it gets, after %s",
  async (way) => {
    paidAhead();
    open("/payments/new?patient=1&allocate=1");
    const field = await screen.findByLabelText<HTMLInputElement>(filling);
    type(field, "60");
    await waitFor(() => expect(field.value).toBe("25.00"));
    // Once more, when it has all of it already.
    field.focus();
    fireEvent.change(field, { target: { value: "60" } });
    expect(field.value).toBe("60");
    // Nothing is sent, so the page stays.
    if (way === "Ctrl+S") refusals["POST /payments/Save"] = [{ status: 409, code: "refused" }];
    if (way === "blur") fireEvent.blur(field);
    else fireEvent.keyDown(field, way === "Enter" ? { key: "Enter" } : { key: "s", ctrlKey: true });
    await waitFor(() => expect(document.body.textContent).toContain("allocated 25.00"));
    await waitFor(() => expect(part(filling).value).toBe("25.00"));
    // The keyboard stays where it is.
    expect(document.activeElement).toBe(part(filling));
    // Nothing is left for another charge.
    if (way === "blur") {
      type(part(adjustment), "10");
      await waitFor(() => expect(part(adjustment).value).toBe(""));
    }
    if (way !== "Ctrl+S") press("Save");
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(splitsOf()).toEqual([
      ["unearned 41", -25],
      [11, 25],
    ]);
  },
);

test("Allocate Unearned: an amount above what was paid ahead for a group shows as what it gets", async () => {
  paidAhead();
  open("/payments/new?patient=1&allocate=1");
  await screen.findByLabelText(filling);
  press(/^Group By/);
  fireEvent.click(await screen.findByRole("menuitemradio", { name: "Provider" }));
  const [group] = screen.getAllByRole("textbox", { name: /^This payment, .* \u00b7 / }) as [HTMLInputElement];
  group.focus();
  // Each key stands as it is typed, also a 0 before a point.
  for (const text of ["4", "0", "0.", "0.5", "60"]) {
    fireEvent.change(group, { target: { value: text } });
    expect(group.value).toBe(text);
  }
  fireEvent.blur(group);
  await waitFor(() => expect([group.value, part(filling).value]).toEqual(["25.00", "25.00"]));
  type(group, "70");
  await waitFor(() => expect([group.value, part(filling).value]).toEqual(["25.00", "25.00"]));
});

test("after a new claim: the claims of the other plans are made when one leaves, also without allocating", async () => {
  const making: Making = {
    first: { PatNum: 1, ProcNums: [11], ClaimType: "P", Step: "Lead", Source: "Account" },
    waiting: [],
    lead: 14,
    isUnearnedDone: true,
    hasOthers: true,
  };
  const history = open("/payments/new?patient=1&allocate=1", [], making);
  await list();
  press("Cancel");
  await waitFor(() => expect(history.location.pathname).toBe("/patients/1/account"));
  expect(sent).toMatchObject([{ name: "POST /claims/FromProcedures", body: { Step: "Others", LeadClaimNum: 14 } }]);
});

test("without the permission it names it, and nothing is asked for", async () => {
  granted = ["AccountModule"];
  open();
  expect(await screen.findByText(/You need the permission/)).toBeTruthy();
  expect(asked).toEqual([]);
});

test("with PaymentEdit missing a stored one is only read, but splits may be added", async () => {
  granted = all.filter((one) => one !== "PaymentEdit");
  window = stored();
  open("/payments/7");
  expect((await amount()).readOnly).toBe(true);
  expect(part(filling).readOnly).toBe(true);
  expect(screen.getByRole("button", { name: "Add Split" }).getAttribute("aria-disabled")).not.toBe("true");
  expect(screen.getByRole("button", { name: "Delete All" }).getAttribute("aria-disabled")).toBe("true");
});

test("a payment that is too old for one's PaymentEdit says so before one types, and everything of it is closed", async () => {
  granted = all.filter((one) => one !== "SplitCreatePastLockDate");
  limit = today;
  window = stored();
  open("/payments/7");
  expect((await amount()).readOnly).toBe(true);
  for (const name of ["Check #", "Bank-Branch", "Note"])
    expect((screen.getByLabelText(name) as HTMLInputElement).readOnly).toBe(true);
  screen.getByText(/^The permission "Payment Edit" reaches only to what is dated after .*\.$/, {
    selector: "main *, div",
  });
  expect(screen.queryByText(/Splits can be added/)).toBeNull();
  for (const name of ["Add Split", "Delete All"])
    expect(screen.getByRole("button", { name }).getAttribute("aria-disabled")).toBe("true");
  cleanup();
  // Who may add splits to an old one may do that, and it is said.
  granted = all;
  open("/payments/7");
  await screen.findByText(/Splits can be added all the same\.$/);
  expect((await amount()).readOnly).toBe(true);
  expect(screen.getByRole("button", { name: "Add Split" }).getAttribute("aria-disabled")).not.toBe("true");
});

test("a card that is charged: the payment goes with it, the server writes it, and Save sends nothing more", async () => {
  const history = open();
  await screen.findByLabelText("Amount");
  type(screen.getByLabelText("Amount"), "10");
  press("Charge card...");
  const charge = await screen.findByRole("button", { name: "Charge $10.00" });
  await waitFor(() => expect(charge.getAttribute("aria-disabled")).not.toBe("true"));
  fireEvent.click(charge);
  await screen.findByText("Waiting for the card");
  expect(screen.getByRole("button", { name: "Save" }).getAttribute("aria-disabled")).toBe("true");
  expect(sent[0]?.body).toMatchObject({ Kind: "Sale", Amount: 10, Payment: { PatNum: 1, Splits: [{ SplitAmt: 10 }] } });
  await screen.findByText("Approved", {}, { timeout: 8000 });
  press("Done");
  await waitFor(() => expect(history.location.pathname).toBe("/payments/7"));
  expect(sent.map(({ name }) => name)).toEqual(["POST /cardtransactions/Start", "POST /cardtransactions/5/Run"]);
});

/** The page's type, 21, has two accounts; the charge gets the type that PayConnect's setup says. */
const withAccounts = (ofPayConnect: string) => {
  programs = [{ ProgramNum: 2, ProgName: "PayConnect", Enabled: true }];
  const { Defs } = rowsOf({ prefs }) as unknown as { Defs: { DefNum: number }[] };
  const check = Defs.find(({ DefNum }) => DefNum === 21);
  extra = {
    Defs: [...Defs, { ...check, DefNum: 22, ItemName: "Card", ItemOrder: 1 }],
    AccountingAutoPays: [{ AccountingAutoPayNum: 1, PayType: 21, PickList: "12,15" }],
    Accounts: [
      { AccountNum: 12, Description: "Made-up bank" },
      { AccountNum: 15, Description: "Second bank" },
    ],
    ProgramProperties: [
      { ProgramNum: 2, PropertyDesc: "PaymentType", PropertyValue: ofPayConnect, ClinicNum: null } as never,
    ],
  };
};
const chargeIntoSecondBank = async () => {
  type(await amount(), "10");
  fireEvent.change(await screen.findByLabelText("Pay into Account"), { target: { value: "1" } });
  press("Charge card...");
  const charge = await screen.findByRole("button", { name: "Charge $10.00" });
  await waitFor(() => expect(charge.getAttribute("aria-disabled")).not.toBe("true"));
  fireEvent.click(charge);
  await waitFor(() => expect(sent).not.toEqual([]));
};

test("Pay into Account goes with a charge whose card company has the same payment type, and stays behind with another", async () => {
  withAccounts("21");
  open();
  await chargeIntoSecondBank();
  expect(sent[0]?.body).toMatchObject({ Kind: "Sale", Payment: { DepositAccountNum: 15 } });
  cleanup();
  sent = [];
  withAccounts("22");
  open();
  await chargeIntoSecondBank();
  expect(sent[0]).toMatchObject({ name: "POST /cardtransactions/Start", body: { Kind: "Sale" } });
  expect(sent[0]?.body).not.toHaveProperty("Payment.DepositAccountNum");
});

test("an account that the server refuses for a charge: the page says so, nothing is charged, and the form stays as it is", async () => {
  withAccounts("21");
  refusals["POST /cardtransactions/Start"] = [
    { status: 422, code: "account_not_offered", title: "The account is not one of the payment type's." },
  ];
  open();
  await chargeIntoSecondBank();
  expect(await screen.findByText(/The account is not one of the payment type's/)).toBeTruthy();
  expect(sent.map(({ name }) => name)).toEqual(["POST /cardtransactions/Start"]);
  expect((await amount()).value).toBe("10.00");
  expect((screen.getByLabelText("Pay into Account") as HTMLSelectElement).value).toBe("1");
  expect(screen.getByRole("button", { name: "Charge $10.00" }).getAttribute("aria-disabled")).not.toBe("true");
});

const careCreditSays = (PropertyDesc: string, PropertyValue: string, ClinicNum: number | null = null) => ({
  ...{ ProgramNum: 1, PropertyDesc, PropertyValue, ClinicNum },
});
const PageUrl = "https://pages.example.com/start";
/** The practice has CareCredit, whose page opens in the tab that this gives. */
const withCareCredit = () => {
  programs = [{ ProgramNum: 1, ProgName: "CareCredit", Enabled: true }];
  extra = { ...extra, ProgramProperties: [careCreditSays("CareCreditPaymentType", "21")] };
  const tab = { opener: {}, location: { replace: vi.fn() }, close: vi.fn() };
  vi.spyOn(globalThis, "open").mockReturnValue(tab as never);
  vi.stubGlobal("fetch", async (address: string, how: RequestInit = {}) => {
    const was = await serve(address, how);
    if (address.includes("/carecredit/pages"))
      return Response.json({ CareCreditWebResponseNum: 9, PageUrl }, { status: 201 });
    if (!address.includes("/carecredit/responses/9/Pullback")) return was;
    return Response.json({ ProcessingStatus: "Completed", TransType: "Purchase", Amount: 10, PayNum: 7 });
  });
  return tab;
};

test("CareCredit gets the payment as it stands, the server writes it, and nobody saves it here as well", async () => {
  const tab = withCareCredit();
  const history = open();
  await screen.findByLabelText("Amount");
  type(screen.getByLabelText("Amount"), "10");
  press("CareCredit");
  await waitFor(() => expect(tab.location.replace).toHaveBeenCalledWith(PageUrl));
  const result = await screen.findByRole("button", { name: "Get the result" });
  expect(screen.getByRole("button", { name: "Save" }).getAttribute("aria-disabled")).toBe("true");
  expect(sent[0]?.body).toMatchObject({
    ...{ LandingPage: "PR", PatNum: 1, PurchaseAmount: 10 },
    Payment: { PatNum: 1, Splits: [{ SplitAmt: 10 }] },
  });
  // The type is that of CareCredit's setup.
  expect(sent[0]?.body?.Payment).not.toHaveProperty("PayType");
  fireEvent.click(result);
  await waitFor(() => expect(history.location.pathname).toBe("/payments/7"));
  expect(sent).toHaveLength(2);
});

test("who closes the panel of a purchase that isn't finished is told not to enter it by hand, also when the form is gone", async () => {
  withCareCredit();
  const before = fetch;
  vi.stubGlobal("fetch", async (address: string, how: RequestInit = {}) => {
    const was = await before(address, how);
    if (!address.includes("/Pullback")) return was;
    return Response.json({ ProcessingStatus: "Pending", TransType: "Purchase", PayNum: 0, Amount: 10 });
  });
  const history = open();
  type(await amount(), "10");
  press("CareCredit");
  const panel = await screen.findByRole("complementary", { name: "CareCredit, purchase" });
  fireEvent.click(within(panel).getByRole("button", { name: "Close" }));
  await screen.findByText(/^CareCredit has not finished this purchase\..* do not enter it by hand\.$/);
  await waitFor(() => expect(history.location.pathname).not.toMatch(/^\/payments/));
  expect(screen.getByText(/do not enter it by hand/)).toBeTruthy();
  expect(sent.map(({ name }) => name)).toEqual(["POST /carecredit/pages", "POST /carecredit/responses/9/Pullback"]);
});

const isOff = (name: string) => screen.getByRole("button", { name }).getAttribute("aria-disabled") === "true";
const chargeTen = async () => {
  const history = open();
  await screen.findByLabelText("Amount");
  type(screen.getByLabelText("Amount"), "10");
  press("Charge card...");
  const charge = await screen.findByRole("button", { name: "Charge $10.00" });
  await waitFor(() => expect(charge.getAttribute("aria-disabled")).not.toBe("true"));
  fireEvent.click(charge);
  await screen.findByText("Waiting for the card");
  return history;
};
const notKnown = /nobody knows yet whether it was charged/;

test("what was bought with CareCredit goes back on its own page; it can't be voided", async () => {
  const tab = withCareCredit();
  const online = { Processor: "CareCredit", Number: 31, TransType: "Purchase", Amount: 45, DateTimeEntry: null };
  const given = stored();
  window = { ...given, OnlineTransaction: { ...online, IsFromPortal: false, ClinicNum: 4 } } as never;
  open("/payments/7");
  await screen.findByRole("button", { name: "More actions" });
  press("More actions");
  expect((await screen.findByRole("menuitem", { name: /^Void/ })).getAttribute("aria-disabled")).toBe("true");
  fireEvent.click(screen.getByRole("menuitem", { name: /^Return/ }));
  await screen.findByRole("dialog");
  press("Return");
  await screen.findByRole("button", { name: "Get the result" });
  expect(purchase()).toMatchObject({ LandingPage: "RF", ClinicNum: 4, RefundOfCareCreditWebResponseNum: 31 });
  expect(tab.location.replace).toHaveBeenCalledTimes(1);
});

/** Each provider has a merchant number, and the payment is for work of two. */
const byProvider = () => {
  prefs = { ...prefs, EasyNoClinics: "0" };
  extra.ProgramProperties?.push(careCreditSays("CareCreditIsMerchantNumberByProv", "1"));
  const given = windowOf();
  const Charges = given.AccountCharges.Charges.map((one, at) => ({ ...one, ProvNum: at === 0 ? 92 : 91 }));
  window = { ...given, AccountCharges: { ...given.AccountCharges, Charges } };
};
const purchase = () => sent.find(({ name }) => name === "POST /carecredit/pages")?.body;

test("without numbers by provider none is sent; the fee is that of the whole amount", async () => {
  withCareCredit();
  open();
  type(await amount(), "10");
  press("CareCredit");
  await screen.findByRole("button", { name: "Get the result" });
  expect(purchase()).toMatchObject({ ProvNum: 0, PurchaseAmount: 10, EstimatedFeeAmount: 10 });
});

test("where providers have merchant numbers, it is the one of the splits, and not the patient's", async () => {
  withCareCredit();
  byProvider();
  open();
  type(await amount(), "10");
  press("CareCredit");
  await screen.findByRole("button", { name: "Get the result" });
  expect(purchase()).toMatchObject({ ProvNum: 92 });
});

test("with several providers one is asked, the patient's first; who chooses none begins nothing", async () => {
  const tab = withCareCredit();
  byProvider();
  open();
  type(await amount(), "45");
  press("CareCredit");
  const dialog = within(await screen.findByRole("dialog", { name: "Select Provider" }));
  expect(dialog.getByRole("combobox").textContent).toBe("GRAY");
  await expectNoAxeFaults();
  fireEvent.click(dialog.getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(isOff("CareCredit")).toBe(false));
  expect([sent, tab.location.replace.mock.calls]).toEqual([[], []]);
  press("CareCredit");
  const again = within(await screen.findByRole("dialog", { name: "Select Provider" }));
  fireEvent.click(again.getByRole("combobox"));
  fireEvent.click(screen.getAllByRole("option").find((one) => one.textContent !== "GRAY") as HTMLElement);
  fireEvent.click(again.getByRole("button", { name: "OK" }));
  await screen.findByRole("button", { name: "Get the result" });
  expect(purchase()).toMatchObject({ ProvNum: 92 });
});

test("where no provider works at the payment's clinic that is said, and nothing begins", async () => {
  const tab = withCareCredit();
  byProvider();
  const Charges = window.AccountCharges.Charges.map((one) => ({ ...one, ProvNum: 0 }));
  window = { ...window, AccountCharges: { ...window.AccountCharges, Charges } };
  extra.ProviderClinicLinks = [91, 92, 93].map((ProvNum) => ({ ProvNum, ClinicNum: 99 }));
  open();
  type(await amount(), "10");
  press("CareCredit");
  await screen.findByText("No providers found.");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect([sent, tab.location.replace.mock.calls]).toEqual([[], []]);
});

test("CareCredit without a payment type in its setup for the clinic opens nothing", async () => {
  withCareCredit();
  extra = {};
  open();
  type(await amount(), "10");
  press("CareCredit");
  await screen.findByText("CareCredit's setup does not have a payment type.");
  expect(sent).toEqual([]);
});

test("more than a plan's charges owe: what becomes of the rest goes along with the payment", async () => {
  withCareCredit();
  const choices = [
    { value: "Principal", label: "To the principal" },
    { value: "Prepayment", label: "Ahead" },
  ];
  refusals = {
    "POST /carecredit/pages": [
      { status: 409, code: "question", question: { code: "plan_overpaid", text: "More than is due.", choices } },
    ],
  };
  const fetched = globalThis.fetch;
  let count = 0;
  vi.stubGlobal("fetch", async (address: string, how: RequestInit = {}) => {
    if (!address.includes("/carecredit/pages") || count++ > 0) return fetched(address, how);
    return serve(address, how);
  });
  open();
  type(await amount(), "10");
  press("CareCredit");
  fireEvent.click(await screen.findByRole("button", { name: "To the principal" }));
  await screen.findByRole("button", { name: "Get the result" });
  const last = sent.filter(({ name }) => name === "POST /carecredit/pages").at(-1)?.body;
  expect(last).toMatchObject({ Payment: { PatNum: 1, PlanOverpayment: "Principal" } });
  expect(last?.Answers ?? {}).toEqual({});
});

test("while CareCredit's page is open for it, no card is charged for the payment, and nothing of it changes", async () => {
  withCareCredit();
  open();
  type(await amount(), "10");
  await waitFor(() => expect(isOff("Charge card...")).toBe(false));
  press("CareCredit");
  await screen.findByRole("button", { name: "Get the result" });
  expect([isOff("Charge card..."), isOff("Save"), isOff("Add Split"), isOff("Prepay")]).toEqual([
    true,
    true,
    true,
    true,
  ]);
  press("Charge card...");
  fireEvent.keyDown(document.body, { key: "s", ctrlKey: true });
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(screen.queryByRole("button", { name: /^Charge \$/ })).toBe(null);
  expect((await amount()).readOnly).toBe(true);
  expect(screen.getByRole("combobox", { name: /^Paid By/ }).getAttribute("aria-readonly")).toBe("true");
  expect(sent.map(({ name }) => name)).toEqual(["POST /carecredit/pages"]);
});

test("while the card's panel is there, CareCredit can't be opened; it can when that is closed", async () => {
  const tab = withCareCredit();
  open();
  type(await amount(), "10");
  press("Charge card...");
  await screen.findByRole("button", { name: "Charge $10.00" });
  expect(isOff("CareCredit")).toBe(true);
  press("CareCredit");
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(tab.location.replace).not.toHaveBeenCalled();
  expect(sent).toEqual([]);
  const panel = within(screen.getByRole("complementary", { name: "Card" }));
  fireEvent.click(panel.getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(isOff("CareCredit")).toBe(false));
});

const begun = { ...cardTransaction, CardTransactionNum: 8, State: "Sent", DateTimeStarted: "2027-01-02T01:30:00.000Z" };
test("a CareCredit purchase that was begun on another page: a card is charged only when somebody wants both", async () => {
  withCareCredit();
  begunBefore = [{ ...begun, Source: "CareCredit" }];
  open();
  type(await amount(), "10");
  press("Charge card...");
  const charge = await screen.findByRole("button", { name: "Charge $10.00" });
  await waitFor(() => expect(charge.getAttribute("aria-disabled")).not.toBe("true"));
  fireEvent.click(charge);
  const dialog = within(await screen.findByRole("dialog"));
  expect(dialog.getByText(/CareCredit: \$10\.00, begun on 01\/01\/2027/)).toBeTruthy();
  fireEvent.click(dialog.getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBe(null));
  expect(sent).toEqual([]);
  fireEvent.click(await screen.findByRole("button", { name: "Charge $10.00" }));
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Charge" }));
  await waitFor(() => expect(sent[0]?.name).toBe("POST /cardtransactions/Start"));
});

test.each([
  ["a card whose end nobody knows", [{ ...begun, State: "InDoubt" }], /PayConnect: \$10\.00/],
  ["CareCredit's page on another computer", [{ ...begun, Source: "CareCredit" }], /CareCredit: \$10\.00/],
])("%s: CareCredit's page is opened only when somebody wants both", async (_, before, words) => {
  const tab = withCareCredit();
  begunBefore = before;
  open();
  type(await amount(), "10");
  press("CareCredit");
  const dialog = within(await screen.findByRole("dialog"));
  expect(dialog.getByText(words)).toBeTruthy();
  fireEvent.click(dialog.getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(isOff("CareCredit")).toBe(false));
  expect(tab.location.replace).not.toHaveBeenCalled();
  expect(sent).toEqual([]);
});

test.each([
  ["had CareCredit: a purchase begun before it was switched off is asked about", "0000000000000001", true],
  ["never had it: nothing is asked", "", false],
])("a practice that %s", async (_, number, isAsked) => {
  withCareCredit();
  programs = [{ ProgramNum: 1, ProgName: "CareCredit", Enabled: false }];
  extra.ProgramProperties?.push(careCreditSays("CareCreditMerchantNumber", number));
  begunBefore = [{ ...begun, Source: "CareCredit" }];
  const asked = vi.spyOn(globalThis, "fetch");
  open();
  type(await amount(), "10");
  press("Charge card...");
  const charge = await screen.findByRole("button", { name: "Charge $10.00" });
  await waitFor(() => expect(charge.getAttribute("aria-disabled")).not.toBe("true"));
  fireEvent.click(charge);
  if (isAsked) within(await screen.findByRole("dialog")).getByText(/CareCredit: \$10\.00/);
  else await waitFor(() => expect(sent[0]?.name).toBe("POST /cardtransactions/Start"));
  expect(asked.mock.calls.some(([address]) => String(address).includes("Sources=CareCredit"))).toBe(isAsked);
});

test("who may not see the account is told so in the place of what the family owes after the payment", async () => {
  open();
  const card = (await screen.findByRole("heading", { name: "After this payment" })).closest("section") as HTMLElement;
  within(card).getByText("=Est Bal");
  cleanup();
  granted = all.filter((one) => one !== "AccountModule");
  open();
  const closed = (await screen.findByRole("heading", { name: "After this payment" })).closest("section") as HTMLElement;
  within(closed).getByText(/You need the permission "Account Module"/);
  expect(within(closed).queryByText("=Est Bal")).toBeNull();
});

test("with CareCredit switched off no card is charged before it is known whether the practice had it", async () => {
  withCareCredit();
  programs = [{ ProgramNum: 1, ProgName: "CareCredit", Enabled: false }];
  extra.ProgramProperties?.push(careCreditSays("CareCreditMerchantNumber", "0000000000000001"));
  begunBefore = [{ ...begun, Source: "CareCredit" }];
  const answer = globalThis.fetch;
  let setup: "waits" | "fails" | "is there" = "waits";
  let goOn = () => {};
  const waited = new Promise<void>((done) => {
    goOn = done;
  });
  vi.stubGlobal("fetch", async (address: string, how: RequestInit = {}) => {
    if (!new URL(address, "http://localhost").searchParams.get("Lists")?.includes("ProgramProperties"))
      return answer(address, how);
    if (setup === "waits") await waited;
    return setup === "fails"
      ? Response.json({ title: "Made-up fault", status: 403 }, { status: 403 })
      : answer(address, how);
  });
  open();
  type(await amount(), "10");
  press("Charge card...");
  const charge = await screen.findByRole("button", { name: "Charge $10.00" });
  await waitFor(() => expect(charge.getAttribute("aria-disabled")).not.toBe("true"));
  const again = async () => fireEvent.click(await screen.findByRole("button", { name: "Charge $10.00" }));
  await again();
  await screen.findByText("One moment: CareCredit's setup is looked at.");
  setup = "fails";
  goOn();
  await new Promise((done) => setTimeout(done, 50));
  setup = "is there";
  await again();
  await screen.findByText(/^Nothing was charged, as it isn't known whether another charge/);
  expect([sent, screen.queryByRole("dialog")]).toEqual([[], null]);
  // That press has asked for it again, so the next one finds it, and is asked as ever.
  await new Promise((done) => setTimeout(done, 50));
  await again();
  within(await screen.findByRole("dialog")).getByText(/CareCredit: \$10\.00/);
  expect(sent).toEqual([]);
});

test("where nobody can tell whether something is open, neither a card nor CareCredit is begun", async () => {
  const tab = withCareCredit();
  begunBefore = null;
  open();
  type(await amount(), "10");
  press("CareCredit");
  await screen.findByText(/^Nothing was charged, as it isn't known/);
  expect(tab.location.replace).not.toHaveBeenCalled();
  press("Charge card...");
  const charge = await screen.findByRole("button", { name: "Charge $10.00" });
  await waitFor(() => expect(charge.getAttribute("aria-disabled")).not.toBe("true"));
  fireEvent.click(charge);
  await within(screen.getByRole("complementary", { name: "Card" })).findByText(/^Nothing was charged, as it isn't/);
  expect(sent).toEqual([]);
});

test("nobody waits any more: neither saved nor charged, also with another amount, until its end is known", async () => {
  looks = [{ State: "Sent" }];
  const history = await chargeTen();
  press("Stop waiting");
  await screen.findByText("Its end isn't known yet");
  press("Done");
  await screen.findByText(notKnown);
  await expectNoAxeFaults();
  type(screen.getByLabelText("Amount"), "20");
  expect([isOff("Save"), isOff("Charge card...")]).toEqual([true, true]);
  press("Look again");
  await screen.findByText("It isn't known yet.");
  expect(isOff("Save")).toBe(true);
  // The server has entered it meanwhile.
  looks = [approved];
  press("Look again");
  await waitFor(() => expect(history.location.pathname).toBe("/payments/7"));
  expect(sent.map(({ name }) => name)).toEqual([
    "POST /cardtransactions/Start",
    "POST /cardtransactions/5/Run",
    "POST /cardtransactions/5/Leave",
  ]);
});

test("it was declined after all: the payment can be saved, or a card charged again", async () => {
  looks = [{ State: "Sent" }];
  await chargeTen();
  press("Stop waiting");
  await screen.findByText("Its end isn't known yet");
  press("Done");
  await screen.findByText(notKnown);
  looks = [{ State: "Declined", ResultCode: "Declined" }];
  press("Look again");
  await screen.findByText("Declined. The card was declined.");
  expect([isOff("Save"), isOff("Charge card...")]).toEqual([false, false]);
});

test.each([
  ["nobody knows whether the card was charged", { State: "InDoubt" }, /Nobody knows whether the card was charged/],
  [
    "approved, and its payment waits for somebody",
    { State: "Approved", AccountState: "NeedsPerson" },
    /somebody has to/,
  ],
])("%s: no card is charged again, and the payment can be entered by hand", async (_, last, words) => {
  looks = [last];
  await chargeTen();
  await screen.findByText(words, {}, { timeout: 8000 });
  press("Done");
  await screen.findByText(/Somebody has to settle it/);
  expect([isOff("Save"), isOff("Charge card...")]).toEqual([false, true]);
});

test("Print Receipt shows what the card company gave for the payment; without one it says so", async () => {
  URL.createObjectURL = () => "blob:made-up";
  URL.revokeObjectURL = () => {};
  window = stored();
  open("/payments/7");
  const button = await screen.findByRole("button", { name: "Print Receipt" });
  expect(button.getAttribute("aria-disabled")).toBe("true");
  cleanup();
  const { Payment } = window;
  window = stored({ Payment: { ...Payment, Receipt: "Made-up receipt\r\nTotal 50.00" } as typeof Payment });
  open("/payments/7");
  fireEvent.click(await screen.findByRole("button", { name: "Print Receipt" }));
  const panel = await screen.findByRole("complementary", { name: "Receipt" });
  expect(await within(panel).findByTitle("Receipt")).toBeTruthy();
});

test("E-Mail Receipt gives the same paper to the API, where the practice allows it", async () => {
  prefs = { ...prefs, AllowEmailCCReceipt: "1" };
  granted = [...all, "EmailSend"];
  window = stored();
  const { Payment } = window;
  window = stored({ Payment: { ...Payment, Receipt: "Made-up receipt" } as typeof Payment });
  open("/payments/7");
  await screen.findByRole("button", { name: "Print Receipt" });
  press("More actions");
  fireEvent.click(await screen.findByRole("menuitem", { name: "E-Mail Receipt" }));
  await waitFor(() => expect(sent.map(({ name }) => name)).toEqual(["POST /emailattaches/Files"]));
  const form = sent[0]?.body as unknown as FormData;
  expect((form.get("File") as File).name).toBe("Receipt.pdf");
});

test.each([
  ["the patient's clinic", 4, "south@example.com"],
  ["the practice, when the patient has no clinic", null, "office@example.com"],
])("E-Mail Receipt goes out from %s, not from one's own address", async (_, ClinicNum, expected) => {
  const address = (EmailAddressNum: number, EmailUsername: string, UserNum: number | null) => ({
    ...{ EmailAddressNum, EmailUsername, UserNum },
    ...{ SenderAddress: "", CredentialState: "Stored" },
  });
  prefs = { ...prefs, AllowEmailCCReceipt: "1", EmailDefaultAddressNum: "1" };
  extra = {
    Clinics: [{ ClinicNum: 4, Abbr: "South", Description: "South", EmailAddressNum: 2, EmailAliasOverride: "" }],
    EmailAddresses: [
      address(1, "office@example.com", null),
      address(2, "south@example.com", null),
      address(3, "desk@example.com", 1),
    ],
  };
  patient = { PatNum: 1, FName: "Ines", LName: "Demo", Email: "ines@example.com", ClinicNum };
  granted = [...all, "EmailSend"];
  const { Payment } = stored();
  window = stored({ Payment: { ...Payment, Receipt: "Made-up receipt" } as typeof Payment });
  open("/payments/7");
  await screen.findByRole("button", { name: "Print Receipt" });
  press("More actions");
  fireEvent.click(await screen.findByRole("menuitem", { name: "E-Mail Receipt" }));
  const from = await screen.findByLabelText<HTMLSelectElement>(/^From/);
  expect(from.selectedOptions[0]?.text).toBe(expected);
});

test("Refund of work that was not performed: what the payment was on comes off the account in the same save", async () => {
  prefs = { ...prefs, RefundAdjustmentType: "31" };
  window = stored();
  open("/payments/7");
  await screen.findByRole("button", { name: "Print Receipt" });
  press("More actions");
  fireEvent.click(await screen.findByRole("menuitem", { name: "Refund (work not performed)" }));
  const panel = within(await screen.findByRole("region", { name: "Refund (work not performed)" }));
  // What was paid ahead is no work.
  expect(panel.getAllByRole("button", { name: /^Leave out/ })).toHaveLength(1);
  fireEvent.click(panel.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]).toMatchObject({
    name: "POST /payments/7/Refund",
    etag: '"w1"',
    body: { PayAmt: 50, Adjustments: [{ AdjType: 31, AdjAmt: -38.8, ProcNum: 11, PatNum: 1, AdjDate: today }] },
  });
});

test("Apply to Recurring Charge: the day of the charge becomes the payment's, and Pay into Account goes with it", async () => {
  prefs = { ...prefs, RecurringChargesUseTransDate: "0" };
  extra = {
    AccountingAutoPays: [{ AccountingAutoPayNum: 1, PayType: 21, PickList: "12,15" }],
    Accounts: [
      { AccountNum: 12, Description: "Made-up bank" },
      { AccountNum: 15, Description: "Second bank" },
    ],
  };
  const day = Number(today.slice(8, 10));
  const CreditCards = [
    { CreditCardNum: 8, PatNum: 1, ChargeAmt: 40, DateStart: "2025-01-01", ChargeFrequency: { DaysOfMonth: [day] } },
    // Without a recurring charge, so it isn't offered.
    { CreditCardNum: 9, PatNum: 1 },
  ];
  window = windowOf({ CreditCards: CreditCards as never });
  open();
  const recurring = await screen.findByLabelText("Apply to Recurring Charge");
  fireEvent.change(await screen.findByLabelText("Pay into Account"), { target: { value: "1" } });
  fireEvent.click(recurring);
  const offered = (await screen.findAllByRole("option")).filter((one) => one.tagName !== "OPTION");
  expect(offered.map((one) => one.textContent).filter((text) => text !== "No")).toHaveLength(1);
  fireEvent.click(screen.getByRole("option", { name: /40\.00/ }));
  const days = within(await screen.findByLabelText("Recurring charge date")).getAllByRole("option");
  expect(days).toHaveLength(2);
  type(await amount(), "40");
  press("Save");
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]?.body).toMatchObject({
    PayDate: today,
    DepositAccountNum: 15,
    IsRecurringCharge: true,
    CreditCardNum: 8,
    RecurringChargeDate: today,
  });
});

test("Edit Anyway: what it is attached to says whose it is and for whom, until somebody with Setup changes it all the same", async () => {
  open();
  type(await amount(), "38.80");
  await waitFor(() => expect(part(filling).value).toBe("38.80"));
  await choose(/^More: EX001 tooth 19 09/, "Edit Split");
  const panel = within(await screen.findByRole("region", { name: "Edit Payment Split" }));
  const provider = () => panel.getByRole("combobox", { name: /^Provider/ }) as HTMLInputElement;
  expect(provider().disabled || provider().readOnly || provider().getAttribute("aria-readonly") === "true").toBe(true);
  const anyway = panel.getByRole("button", { name: "Edit Anyway" });
  expect(anyway.getAttribute("aria-disabled") === "true" || (anyway as HTMLButtonElement).disabled).toBe(true);
  cleanup();
  granted = [...all, "Setup"];
  open();
  type(await amount(), "38.80");
  await waitFor(() => expect(part(filling).value).toBe("38.80"));
  await choose(/^More: EX001 tooth 19 09/, "Edit Split");
  const again = within(await screen.findByRole("region", { name: "Edit Payment Split" }));
  fireEvent.click(again.getByRole("button", { name: "Edit Anyway" }));
  expect(again.queryByRole("button", { name: "Edit Anyway" })).toBe(null);
  fireEvent.click(again.getByRole("button", { name: "Save" }));
  press("Save");
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]?.body?.["Splits"]).toMatchObject([{ ProcNum: 11, IsEditAnyway: true }]);
});

test("Prepay: one split for the whole amount, after a question, and it is saved", async () => {
  open();
  await amount();
  press("Prepay");
  expect(await screen.findByText("Amount cannot be zero.")).toBeTruthy();
  type(await amount(), "60");
  await waitFor(() => expect(part(filling).value).toBe("38.80"));
  press("Prepay");
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Continue" }));
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]?.body?.["Splits"]).toMatchObject([{ SplitAmt: 60, UnearnedType: 41, ProvNum: null, ProcNum: null }]);
});

test("Hide Splits, by the practice's preference from the beginning; no Treat Plan where it isn't allowed", async () => {
  prefs = { ...prefs, PaymentWindowDefaultHideSplits: "1", PrePayAllowedForTpProcs: "2" };
  open();
  await amount();
  expect(screen.queryByRole("table", { name: "Outstanding charges" })).toBe(null);
  press("Show Splits");
  await list();
  expect(screen.queryByText("Treat Plan")).toBe(null);
  press("Hide Splits");
  expect(screen.queryByRole("table", { name: "Outstanding charges" })).toBe(null);
});

test("None (Income Transfer): a payment of nothing, whose splits take money from one and give it to another", async () => {
  open();
  type(await amount(), "60");
  await waitFor(() => expect(part(filling).value).toBe("38.80"));
  const pick = (name: string) => {
    fireEvent.click(screen.getByRole("combobox", { name: /^Payment Type/ }));
    fireEvent.click(screen.getByRole("option", { name }));
  };
  pick("None (Income Transfer)");
  expect((await amount()).readOnly).toBe(true);
  await waitFor(() => expect(part(filling).value).toBe(""));
  expect(screen.getByRole("link", { name: "Income Transfer" }).getAttribute("href")).toBe(
    "/patients/1/income-transfer",
  );
  type(part(filling), "10");
  press("Save");
  expect(await screen.findByText("Split totals must equal payment amount.")).toBeTruthy();
  press("Add Split");
  const panel = within(await screen.findByRole("region", { name: "Edit Payment Split" }));
  type(panel.getByLabelText("Amount"), "-10");
  fireEvent.click(panel.getByRole("button", { name: "Save" }));
  press("Save");
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]?.body).toMatchObject({ PayAmt: 0, PayType: null });
  expect(splitsOf()).toEqual([
    [11, 10],
    ["unearned 41", -10],
  ]);
});

const ofClinics = (Anna: number | null, Ben: number | null): Window => {
  const all = windowOf();
  return { ...all, Patients: all.Patients.map((one) => ({ ...one, ClinicNum: one.PatNum === 1 ? Anna : Ben })) };
};
// PaymentClinicSetting, whether there are clinics, the clinic one works in, the patient's; then the one that is sent.
test.each([
  ["0", true, 4, 3, 4],
  ["0", true, 0, 3, 0],
  ["1", true, 4, 3, 3],
  ["1", true, 0, 3, 3],
  ["1", true, 4, null, 0],
  ["1", true, undefined, 3, 3],
  ["2", true, 4, 3, 4],
  ["2", true, 0, 3, 3],
  ["0", false, 0, 3, 0],
  ["1", false, 0, 3, 0],
  ["2", false, 0, 3, 0],
])(
  "setting %s, clinics %s, working in %s, a patient of %s: a new payment goes to clinic %i",
  async (setting, hasClinics, here, own, booked) => {
    prefs = { ...prefs, PaymentClinicSetting: setting, EasyNoClinics: hasClinics ? "0" : "1" };
    works.here = here;
    window = ofClinics(own, 9);
    open();
    type(await amount(), "38.80");
    await waitFor(() => expect(part(filling).value).toBe("38.80"));
    press("Save");
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]?.body).toMatchObject({ ClinicNum: booked });
  },
);

test("Allocate Unearned goes to the same clinic as any payment", async () => {
  prefs = { ...prefs, PaymentClinicSetting: "0", EasyNoClinics: "0" };
  works.here = 4;
  const given = ofClinics(3, 9);
  const Charges = [
    { ...work(0, -25), Type: "PaySplit" as const, SplitNum: 5, UnearnedType: 41, Left: null },
    ...given.AccountCharges.Charges.map((one) => ({ ...one, Left: null })),
  ];
  const Unearned = [{ UnearnedType: 41, IsHidden: false, Amount: 25 }];
  window = { ...given, AccountCharges: { ...given.AccountCharges, IsTransfer: true, Charges, Unearned } };
  open("/payments/new?patient=1&allocate=1", ["adjustment 12"]);
  await waitFor(() => expect(part(adjustment).value).toBe("14.35"));
  press("Save");
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]?.body).toMatchObject({ PayAmt: 0, PayType: null, ClinicNum: 4 });
});

test("who pays takes the clinic along, as if one had begun with that patient; one that somebody chose stays", async () => {
  prefs = { ...prefs, PaymentClinicSetting: "1", EasyNoClinics: "0" };
  extra = { Clinics: ["North", "South", "West"].map((Abbr, at) => ({ ClinicNum: at + 3, Abbr })) };
  window = ofClinics(3, 4);
  open();
  await amount();
  const field = (name: RegExp) => screen.getByRole("combobox", { name });
  const pick = (name: RegExp, option: RegExp) => {
    fireEvent.click(field(name));
    fireEvent.click(screen.getByRole("option", { name: option }));
  };
  expect(field(/^Clinic/).textContent).toBe("North");
  pick(/^Paid By/, /Ben/);
  expect(field(/^Clinic/).textContent).toBe("South");
  pick(/^Clinic/, /West/);
  pick(/^Paid By/, /Anna/);
  expect(field(/^Clinic/).textContent).toBe("West");
});

test("a form that is there stays, also when the clinic one works in is read anew", async () => {
  prefs = { ...prefs, PaymentClinicSetting: "0", EasyNoClinics: "0" };
  works.here = 4;
  open();
  type(await amount(), "38.80");
  works.here = undefined;
  type(screen.getByLabelText("Check #"), "1077");
  press("Save");
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]?.body).toMatchObject({ ClinicNum: 4, CheckNum: "1077" });
});

test("no payment is begun as long as the clinic one works in isn't known, where it goes by that", async () => {
  prefs = { ...prefs, PaymentClinicSetting: "0", EasyNoClinics: "0" };
  works.here = undefined;
  open();
  await screen.findByText(/The clinic that you work in isn't known yet/);
  expect(screen.queryByLabelText("Amount")).toBeNull();
});

test("Check ACH status asks for this payment alone; refused, the page says why and nothing of it changes", async () => {
  programs = [{ ProgramNum: 3, ProgName: "PaySimple", Enabled: true }];
  const { Payment } = stored();
  window = stored({
    Payment: { ...Payment, PaymentStatus: "PaySimpleAchPosted", ExternalId: "made-up" } as typeof Payment,
  });
  const name = "POST /paysimple/achpayments/7/Check";
  refusals[name] = [{ status: 502, code: "processor_refused", title: "Made-up refusal" }];
  open("/payments/7");
  await screen.findByText(/ACH status: Posted/);
  const more = "More actions";
  await choose(more, "Check ACH status");
  expect(await screen.findByText(/Made-up refusal/)).toBeTruthy();
  expect(screen.getByText(/ACH status: Posted/)).toBeTruthy();
  await choose(more, "Check ACH status");
  expect(await screen.findByText("The payment's status changed from Posted to Settled.")).toBeTruthy();
  expect(sent.map((one) => [one.name, one.body])).toEqual(Array(2).fill([name, undefined]));
});

/** 100.00 is open on a plan of Ben's that Anna pays. */
const ofBen = { Guarantor: 1, PatNum: 2, PayPlanNum: 15 };
const planWindow = (more: object = {}) => {
  const now = windowOf({
    PayPlans: [{ Type: "Dynamic", IsClosed: false, Date: "2026-12-10", ...ofBen }],
    ...more,
  });
  const Charges = [ofPlan(81, 100, { ...ofBen, Date: "2026-12-20", ProvNum: 91 })];
  return { ...now, AccountCharges: { ...now.AccountCharges, Charges } };
};
const standingOf = (PayPlanNum: number, more: object = {}) => ({
  ...{ PayPlanNum, DateAsOf: "2027-01-01", Due: 0, PaidAhead: 0, Prepaid: 0, Remaining: 200, OverdueSince: null },
  ...{ AboveCharged: 0, ToMove: 0, Installments: [] },
  ...more,
});
const onPlanOfBen = /^This payment, 12\/20\/2026/;

test("a payment on a plan: the server is asked once when nobody types any more, and no installment is named", async () => {
  const Installments = [
    {
      ...{ Date: "2026-12-20", IsDownPayment: false, IsToCome: false, Owed: 100, OwedInterest: 0 },
      ...{ Paid: 60, InterestPaid: 0, Left: 40, Charges: [] },
    },
  ];
  planStandings = [standingOf(15, { Due: 40, Installments })];
  window = planWindow();
  open();
  for (const text of ["6", "60"]) type(await amount(), text);
  await waitFor(() => expect(part(onPlanOfBen).value).toBe("60.00"));
  const plan = await screen.findByRole("region", { name: "Payment plan of 12/10/2026, Sample, Ben" });
  expect(plan.textContent).toContain("12/20/202640.00");
  expect(plan.textContent).toContain("Due Now40.00");
  expect(previews).toHaveLength(1);
  await expectNoAxeFaults(document.body);
  press("Save");
  await waitFor(() => expect(sent).toHaveLength(1));
  const Splits = sent[0]?.body?.["Splits"];
  expect(Splits).toMatchObject([{ PayPlanNum: 15, PatNum: 1, ProvNum: 91, SplitAmt: 60 }]);
  expect(JSON.stringify(Splits)).not.toContain("PayPlanChargeNum");
  expect(sent[0]?.body).not.toHaveProperty("PreviewOnly");
});

test("a stored split keeps the installment that it was read with", async () => {
  planStandings = [standingOf(15)];
  const Splits = [{ SplitNum: 5, PatNum: 1, SplitAmt: 50, ProvNum: 91, PayPlanNum: 15, PayPlanChargeNum: 81 }];
  window = planWindow({ ...stored(), Splits });
  open("/payments/7");
  await amount();
  await waitFor(() => expect(previews).toHaveLength(1));
  expect(previews[0]?.Splits).toMatchObject([{ SplitNum: 5, PayPlanChargeNum: 81 }]);
});

test("more than the plan has charged is asked about before anything is saved; one can go back to the payment", async () => {
  planStandings = [standingOf(15, { AboveCharged: 50 })];
  window = planWindow();
  open();
  type(await amount(), "100");
  await waitFor(() => expect(part(onPlanOfBen).value).toBe("100.00"));
  press("Save");
  const words = "The patient pays $50.00 more than this plan has charged until now. What should happen with it?";
  expect(await screen.findByText(words)).toBeTruthy();
  press("Back to the payment");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBe(null));
  expect(sent).toEqual([]);
  press("Save");
  fireEvent.click(await screen.findByRole("button", { name: "Pay down the plan now" }));
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]?.body).toMatchObject({ PlanOverpayments: [{ PayPlanNum: 15, Becomes: "Principal" }] });
});

test("with several plans it is one question and an answer for each", async () => {
  planStandings = [standingOf(15, { AboveCharged: 50 }), standingOf(16, { AboveCharged: 20 })];
  window = planWindow();
  open();
  type(await amount(), "100");
  await waitFor(() => expect(part(onPlanOfBen).value).toBe("100.00"));
  press("Save");
  const dialog = within(await screen.findByRole("dialog"));
  const go = () => dialog.getByRole("button", { name: "Continue" });
  expect(go().getAttribute("aria-disabled")).toBe("true");
  const answers = ["Keep it for the next payments", "Pay down the plan now"];
  for (const [at, name] of answers.entries())
    fireEvent.click(dialog.getAllByRole("radio", { name })[at] as HTMLElement);
  fireEvent.click(go());
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]?.body).toMatchObject({
    PlanOverpayments: [
      { PayPlanNum: 15, Becomes: "Prepayment" },
      { PayPlanNum: 16, Becomes: "Principal" },
    ],
  });
});

test("Edit Payment Split: a split on a plan is who pays the plan's; somebody else is chosen after a question", async () => {
  planStandings = [standingOf(15)];
  window = planWindow();
  payPlans = [{ ...ofBen, PayPlanDate: "2026-12-10" }];
  open();
  await amount();
  press("Add Split");
  const panel = within(await screen.findByRole("region", { name: "Edit Payment Split" }));
  const patient = () => panel.getByRole("combobox", { name: /^Patient/ });
  const pick = async (name: string) => {
    fireEvent.click(patient());
    fireEvent.click(await screen.findByRole("option", { name }));
  };
  await pick("Sample, Ben");
  await waitFor(() => expect(patient().textContent).toContain("Sample, Ben"));
  fireEvent.click(panel.getByRole("checkbox", { name: "Attached to Payment Plan" }));
  await waitFor(() => expect(patient().textContent).toContain("Sample, Anna"));
  expect(panel.getByText(/^The money pays the oldest installments first/)).toBeTruthy();
  await pick("Sample, Ben");
  const words = "The plan is paid by Anna Sample. This payment would count on Ben Sample's account, and on the plan.";
  expect(await screen.findByText(words)).toBeTruthy();
  press("Enter it for Anna Sample");
  await waitFor(() => expect(patient().textContent).toContain("Sample, Anna"));
  await pick("Sample, Ben");
  fireEvent.click(await screen.findByRole("button", { name: "Keep Ben Sample" }));
  await waitFor(() => expect(patient().textContent).toContain("Sample, Ben"));
});

test("CareCredit's page opens after the question about the plan, and the answer goes along with the payment", async () => {
  planStandings = [standingOf(15, { AboveCharged: 50 })];
  window = planWindow();
  const tab = withCareCredit();
  open();
  type(await amount(), "100");
  await waitFor(() => expect(part(onPlanOfBen).value).toBe("100.00"));
  press("CareCredit");
  fireEvent.click(await screen.findByRole("button", { name: "Back to the payment" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBe(null));
  expect(sent).toEqual([]);
  expect(globalThis.open).not.toHaveBeenCalled();
  press("CareCredit");
  fireEvent.click(await screen.findByRole("button", { name: "Keep it for the next payments" }));
  await waitFor(() => expect(tab.location.replace).toHaveBeenCalledWith(PageUrl));
  expect(sent[0]?.body).toMatchObject({
    PurchaseAmount: 100,
    Payment: { PlanOverpayments: [{ PayPlanNum: 15, Becomes: "Prepayment" }] },
  });
});
