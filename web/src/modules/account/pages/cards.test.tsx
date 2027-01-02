// SPDX-License-Identifier: AGPL-3.0-or-later
// Saved cards on their page, and a card that is charged: who is asked, what is sent, and that no whole number ever is.
import { QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
  useParams,
} from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../../api/client";
import { PracticeTime } from "../../../app/clock";
import { newMemory } from "../../../app/data";
import { DoubtProvider } from "../../../app/doubt";
import { NoticeProvider } from "../../../app/notice";
import { SidePanelProvider, useSidePanel } from "../../../app/panel";
import { AskProvider } from "../../../ui/Dialog";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { CardEntry, type Task } from "../cards/CardEntry";
import type { SavedCard } from "../cards/cards";
import { listsOf, rowsOf } from "../testing";
import Cards from "./cards";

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
const works = vi.hoisted(() => ({ here: 0 as number | undefined }));
vi.mock("../../../app/clinicHere", () => ({ useClinicHere: () => works.here }));
/** Who is chosen in place of the search. */
vi.mock("../../../app/SelectPatient", () => ({
  SelectPatient: ({ onSelect }: { onSelect: (PatNum: number) => void }) => (
    <button type="button" onClick={() => onSelect(2)}>
      Ben Sample
    </button>
  ),
}));
let granted: string[];
let prefs: Record<string, string>;
let programs: object[];
let procedures: string[];
let cards: SavedCard[];
let features: Record<string, string[]>;
let sent: { name: string; body: Record<string, unknown> | undefined; etag: string | null }[];
/** What a save answers instead, by its name, one after the other: "lost" is no answer. */
let refusals: Record<string, ("lost" | { status: number; code: string; [more: string]: unknown })[]>;
/** What the card company says from one look to the next; the last one stays. */
let looks: object[];
/** What the answer to a run has besides. */
let ran: object;
/** Approvals that are on no payment yet. `null`: they can't be read. */
let approvals: object[] | null;

const card = (CreditCardNum: number, more: Partial<SavedCard> = {}): SavedCard => ({
  CreditCardNum,
  PatNum: 1,
  ItemOrder: 0,
  CCSource: "PayConnect",
  HasToken: true,
  TokensFor: ["PayConnect"],
  CCNumberMasked: "XXXXXXXXXXXX0142",
  CCExpiration: "2031-08-31",
  IsRecurringActive: true,
  ...more,
});
const codes = () =>
  procedures.map((ProcCode, at) => ({ CodeNum: at + 1, ProcCode, Descript: `Made-up ${ProcCode}`, LaymanTerm: "" }));
const transaction = (more: object) => ({
  CardTransactionNum: 5,
  Kind: "Sale",
  Source: "PayConnect",
  State: "Sent",
  AccountState: "Nothing",
  RunBy: "Server",
  Amount: 85,
  ClinicNum: 0,
  ComputerName: "x",
  ...more,
});

let version: string;

async function serve(address: string, { method = "GET", body, headers }: RequestInit = {}) {
  const say = (status: number, answer?: unknown) =>
    new Response(answer === undefined ? null : JSON.stringify(answer), {
      status,
      headers: { "Content-Type": "application/json", ETag: version },
    });
  const url = new URL(address, "http://x");
  const path = url.pathname.replace("/api/v1", "");
  if (path === "/app/session") return say(200, session);
  if (path === "/auth/me")
    return say(200, { User: { UserNum: 1 }, Permissions: granted.map((PermType) => ({ PermType })) });
  if (path === "/capabilities") {
    const Resources = Object.entries(features).map(([Path, Features]) => ({ Path, Since: "1.0", Features }));
    return say(200, { TimeZone: "America/Los_Angeles", Parts: [{ Name: "x", Resources }] });
  }
  if (path === "/referencedata") {
    const rows = {
      ...rowsOf({ prefs }),
      Programs: programs,
      ...(procedures.length > 0 && { ProcedureCodes: codes() }),
    } as unknown as Record<string, unknown[]>;
    return say(200, {
      Items: (url.searchParams.get("Lists") ?? "")
        .split(",")
        .map((Name) => ({ Name, Version: "1", Rows: rows[Name] ?? [] })),
      ServerDateTime: new Date().toISOString(),
    });
  }
  if (path === "/payterminals")
    return say(200, {
      Items: [{ PayTerminalNum: 1, Name: "Front desk", TerminalID: "T1", CCIntegration: "PayConnect" }],
    });
  if (path === "/creditcards" && method === "GET") return say(200, { Items: cards, PayPlans: [], Patients: [] });
  const one = /^\/creditcards\/(\d+)$/.exec(path);
  if (one && method === "GET")
    return say(
      200,
      cards.find(({ CreditCardNum }) => CreditCardNum === Number(one[1])),
    );
  if (path === "/cardtransactions/5" && method === "GET")
    return say(200, transaction((looks.length > 1 ? looks.shift() : looks[0]) ?? {}));
  if (path === "/cardtransactions/OpenApprovals") return approvals ? say(200, { Items: approvals }) : say(500);
  if (method === "GET") return say(204);
  if (path === "/patients/Search") return say(200, { Items: [], Next: null });
  const name = `${method} ${path}${url.search}`;
  sent.push({ name, body: body ? JSON.parse(String(body)) : undefined, etag: new Headers(headers).get("If-Match") });
  const refusal = refusals[name]?.shift();
  if (refusal === "lost") throw new TypeError("no answer");
  if (refusal) return say(refusal.status, { type: "about:blank", title: "Refused", ...refusal });
  if (path === "/cardtransactions/Start") return say(201, { CardTransaction: transaction({ State: "Prepared" }) });
  if (path.startsWith("/cardtransactions/")) return say(200, transaction(ran));
  if (method === "DELETE") return say(204);
  return say(200, cards[0]);
}

class Stream extends EventTarget {
  close() {}
}

beforeEach(() => {
  works.here = 0;
  prefs = {};
  version = '"x1"';
  granted = ["AccountModule", "PaymentCreate"];
  programs = [{ ProgramNum: 1, ProgName: "PayConnect", Enabled: true }];
  procedures = [];
  cards = [
    card(7, {
      ChargeAmt: 70,
      DateStart: "2026-03-10",
      ChargeFrequency: { DaysOfMonth: [10] },
      IsRecurring: true,
    }),
    card(8, { CCNumberMasked: "XXXXXXXXXXXX0177" }),
  ];
  features = {
    "/cardtransactions": ["CardCallsByServer", "CardCallsByServer.PayConnect", "CardWaitsByServer"],
    "/creditcards": ["RemovedAtProcessor", "ChangedAtProcessor"],
  };
  sent = [];
  refusals = {};
  looks = [{}];
  ran = {};
  approvals = [];
  vi.stubGlobal("fetch", vi.fn(serve));
  vi.stubGlobal("EventSource", Stream);
  setSession(session as never);
});
afterEach(() => {
  cleanup();
  setSession(null);
  vi.unstubAllGlobals();
});

function CardsPage() {
  const { number } = useParams({ strict: false }) as { number: string };
  const { panel } = useSidePanel();
  return (
    <>
      <Cards number={Number(number)} page={undefined} />
      {panel}
    </>
  );
}
function open(what = <CardsPage />) {
  const root = createRootRoute();
  const page = createRoute({
    getParentRoute: () => root,
    path: "/patients/$number/cards",
    component: () => (
      <PracticeTime>
        <AskProvider>
          <NoticeProvider>
            <SidePanelProvider>
              <DoubtProvider>{what}</DoubtProvider>
            </SidePanelProvider>
          </NoticeProvider>
        </AskProvider>
      </PracticeTime>
    ),
  });
  const history = createMemoryHistory({ initialEntries: ["/patients/1/cards"] });
  const router = createRouter({ routeTree: root.addChildren([page]), history });
  render(
    <QueryClientProvider client={newMemory()}>
      <RouterProvider router={router as never} />
    </QueryClientProvider>,
  );
}
const button = (name: string | RegExp) => screen.findByRole("button", { name });
const press = async (name: string | RegExp) => {
  await waitFor(async () => expect((await button(name)).getAttribute("aria-disabled")).not.toBe("true"));
  fireEvent.click(await button(name));
};
const inDialog = async (name: string) =>
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name }));
const choose = async (menu: RegExp, name: string) => {
  await press(menu);
  fireEvent.click(await screen.findByRole("menuitem", { name }));
};
const type = (label: string, value: string) => {
  const field = screen.getByLabelText(label);
  fireEvent.change(field, { target: { value } });
  fireEvent.blur(field);
};
const names = () => sent.map(({ name }) => name);

// ---- The page ------------------------------------------------------------------------------------------------------------------------------

test("each card with its recurring charge", async () => {
  open();
  expect(await screen.findByText("•••• 0142")).toBeTruthy();
  expect(screen.getByText("10th of each month")).toBeTruthy();
  expect(screen.getByRole("heading", { name: "1. Recurring charge" })).toBeTruthy();
  expect(screen.getByRole("heading", { name: "2. No recurring charge" })).toBeTruthy();
  await expectNoAxeFaults();
});

test("a change sends only what is different, with the version of the card", async () => {
  open();
  fireEvent.click((await screen.findAllByRole("button", { name: "Edit" }))[0] as HTMLElement);
  await screen.findByLabelText("Charge Amount");
  await expectNoAxeFaults();
  type("Charge Amount", "80.50");
  await press("Save");
  await waitFor(() => expect(names()).toEqual(["PUT /creditcards/7"]));
  expect(sent[0]).toMatchObject({ body: { ChargeAmt: 80.5 }, etag: '"x1"' });
});

test("a procedure added that another active card pays: the field names the card, and what was there before isn't told", async () => {
  const charged = { ChargeAmt: 70, DateStart: "2026-03-10", ChargeFrequency: { DaysOfMonth: [10] }, IsRecurring: true };
  cards = [
    card(7, { ...charged, Procedures: ["EX002"] }),
    card(8, { ...charged, CCNumberMasked: "XXXXXXXXXXXX0177", Procedures: ["EX001", "EX002"] }),
  ];
  procedures = ["EX001", "EX002", "EX003"];
  open();
  fireEvent.click((await screen.findAllByRole("button", { name: "Edit" }))[0] as HTMLElement);
  await screen.findByRole("button", { name: /^EX002/ });
  const told = /is on •••• 0177 already: with both cards the patient is charged twice/;
  expect(screen.queryByText(told)).toBe(null);
  const addOne = async (name: RegExp) => {
    fireEvent.click(screen.getByLabelText("Add Procedure"));
    fireEvent.click(await screen.findByRole("option", { name }));
  };
  await addOne(/EX003/);
  await screen.findByRole("button", { name: /^EX003/ });
  expect(screen.queryByText(told)).toBe(null);
  await addOne(/EX001/);
  expect((await screen.findByText(told)).textContent).toMatch(/^EX001 is on/);
  await expectNoAxeFaults();
  // It is a hint: the save goes, and the server asks.
  await press("Save");
  await waitFor(() => expect(sent[0]).toMatchObject({ body: { Procedures: ["EX002", "EX003", "EX001"] } }));
});

test("a card that is there once more has the procedures of the first, which pays them already", async () => {
  cards = [{ ...(cards[0] as SavedCard), Procedures: ["EX001"] }];
  open();
  await choose(/^More for .*0142/, "Reuse Existing Card");
  expect(await screen.findByText(/^EX001 is on •••• 0142 already/)).toBeTruthy();
});

test("a whole card number can't be typed: the field takes four digits", async () => {
  cards = [card(8, { HasToken: false, TokensFor: [] })];
  open();
  await press("Edit");
  const field = (await screen.findByLabelText("Last four digits")) as HTMLInputElement;
  fireEvent.change(field, { target: { value: "4111 1111 1111 1111" } });
  expect(field.value).toBe("4111");
});

test("a card that is deleted: what the card company keeps is said before", async () => {
  open();
  await choose(/^More for •••• 0177/, "Delete");
  const dialog = await screen.findByRole("dialog");
  expect(dialog.textContent).toContain("PayConnect keeps the card");
  await inDialog("Delete");
  await waitFor(() => expect(names()).toEqual(["DELETE /creditcards/8"]));
  expect(sent[0]?.etag).toBe('"x1"');
});

test("a colleague changes the card while the question stands: the delete goes with the version that was asked about", async () => {
  open();
  await choose(/^More for •••• 0177/, "Delete");
  await screen.findByRole("dialog");
  version = '"x2"';
  refusals["DELETE /creditcards/8"] = [{ status: 412, code: "changed" }];
  await inDialog("Delete");
  await waitFor(() => expect(sent).toMatchObject([{ name: "DELETE /creditcards/8", etag: '"x1"' }]));
});

test("the card company is asked first; when nobody can tell, a person decides", async () => {
  programs = [{ ProgramNum: 1, ProgName: "PaySimple", Enabled: true }];
  cards = [card(8, { CCSource: "PaySimple", TokensFor: ["PaySimple"] })];
  const unclear = { status: 409, code: "processor_unclear", detail: "No answer from PaySimple." };
  refusals["DELETE /creditcards/8?AtProcessor=true"] = [unclear];
  open();
  await choose(/^More for/, "Delete");
  await inDialog("Delete");
  expect(await screen.findByText(/No answer from PaySimple/)).toBeTruthy();
  expect(names()).toEqual(["DELETE /creditcards/8?AtProcessor=true"]);
  await inDialog("Delete it here");
  await waitFor(() => expect(names()).toEqual(["DELETE /creditcards/8?AtProcessor=true", "DELETE /creditcards/8"]));
});

test.each([
  [4, 4],
  [0, 0],
])(
  "a card that is written down, or used once more, belongs to the clinic one works in: %i",
  async (here, ClinicNum) => {
    // Those that the patient has are another clinic's.
    cards = cards.map((one) => ({ ...one, ClinicNum: 9 }));
    prefs = { StoreCCnumbers: "1" };
    works.here = here;
    open();
    await press("Add New Card");
    await screen.findByLabelText(/^Last four digits/);
    type("Last four digits", "0188");
    type("Exp (MMYY)", "0831");
    await press("Save");
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({ name: "POST /creditcards", body: { PatNum: 1, ClinicNum } });
    await choose(/^More for .*0142/, "Reuse Existing Card");
    await screen.findByRole("heading", { name: "Reuse Existing Card" });
    await press("Save");
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1]).toMatchObject({ name: "POST /creditcards", body: { CopyOfCreditCardNum: 7, ClinicNum } });
  },
);

test("a card that the card company stores goes to the account of the clinic one works in", async () => {
  cards = cards.map((one) => ({ ...one, ClinicNum: 9 }));
  works.here = 4;
  features["/cardtransactions"]?.push("CardCallsByServer.EdgeExpressCNP");
  open();
  await press("Add New Card");
  await press("Open the card company's page");
  await waitFor(() => expect(sent).not.toHaveLength(0));
  expect(sent[0]).toMatchObject({ name: "POST /cardtransactions/Start", body: { Kind: "SaveCard", ClinicNum: 4 } });
});

test("as long as the clinic one works in isn't known, no card is saved, and both ways say why", async () => {
  works.here = undefined;
  open();
  const add = await button("Add New Card");
  expect(add.getAttribute("aria-disabled")).toBe("true");
  await choose(/^More for .*0142/, "Reuse Existing Card");
  await screen.findByRole("heading", { name: "Reuse Existing Card" });
  await press("Save");
  await within(await screen.findByRole("complementary")).findByText(/The clinic that you work in isn't known yet/);
  expect(sent).toEqual([]);
});

test("another order names every card, also those that aren't shown", async () => {
  cards = [...cards, card(9, { CCSource: "XWebPortalLogin" })];
  open();
  await choose(/^More for •••• 0177/, "Up");
  await waitFor(() => expect(sent[0]?.body).toEqual({ PatNum: 1, CreditCardNums: [8, 7, 9] }));
});

test("another order that is refused: the page says why, and the cards stand as they did", async () => {
  refusals["POST /creditcards/Order"] = [{ status: 409, code: "refused", title: "Made-up refusal" }];
  open();
  await choose(/^More for •••• 0177/, "Up");
  expect(await screen.findByText(/Made-up refusal/)).toBeTruthy();
  expect(names()).toEqual(["POST /creditcards/Order"]);
  const text = document.body.textContent ?? "";
  expect(text.indexOf("0142")).toBeLessThan(text.indexOf("0177"));
});

test("a card goes to another patient after a question, with its version; refused, it stays and one reads why", async () => {
  const name = "POST /creditcards/8/Move";
  refusals[name] = [{ status: 412, code: "precondition_failed" }, "lost"];
  open();
  const move = async (answer: string) => {
    await choose(/^More for •••• 0177/, "Move To Patient");
    await press("Ben Sample");
    await inDialog(answer);
  };
  await move("Cancel");
  expect(sent).toEqual([]);
  await move("Move");
  expect(await screen.findByText(/Someone else changed this card meanwhile/)).toBeTruthy();
  await move("Move");
  expect(await screen.findByText(/No answer came, so it may be done already/)).toBeTruthy();
  expect(sent).toEqual(Array(2).fill({ name, body: { PatNum: 2 }, etag: '"x1"' }));
  await move("Move");
  expect(await screen.findByText("Credit card moved successfully.")).toBeTruthy();
});

// ---- Charging one --------------------------------------------------------------------------------------------------------------------------

const onApproved = vi.fn();
const onClose = vi.fn();
const onBusy = vi.fn();
const draft = { PatNum: 1, PayDate: "2027-01-01", PayType: 21, ClinicNum: null, Splits: [{ PatNum: 1, SplitAmt: 85 }] };
const charge = (task: Task = { is: "sale", amount: 8500, draft: () => draft, mayCharge: async () => true }) => {
  for (const one of [onApproved, onClose, onBusy]) one.mockClear();
  open(
    <CardEntry
      task={task}
      PatNum={1}
      ClinicNum={0}
      who="Anna Sample"
      cards={cards}
      lists={listsOf({ Programs: programs } as never)}
      onBusy={onBusy}
      onApproved={onApproved}
      onClose={onClose}
    />,
  );
};
const approved = { State: "Approved", AccountState: "Written", AmountApproved: 85, PayNum: 70, CardLast4: "0142" };

test("a sale at the terminal: started, run once, and waited for until its payment is there", async () => {
  looks = [{}, { ...approved, AccountState: "Unfinished", PayNum: null }, approved];
  charge();
  await press("Charge $85.00");
  expect(await screen.findByText("Waiting for the card")).toBeTruthy();
  await expectNoAxeFaults();
  expect(onBusy).toHaveBeenLastCalledWith(true);
  expect(sent[0]?.body).toMatchObject({ Kind: "Sale", TerminalID: "T1", Amount: 85, CanRun: true, CanWait: true });
  expect(await screen.findByText("Approved", {}, { timeout: 12_000 })).toBeTruthy();
  expect(names()).toEqual(["POST /cardtransactions/Start", "POST /cardtransactions/5/Run"]);
  expect(onApproved).toHaveBeenCalledTimes(1);
  expect(onApproved.mock.calls[0]?.[0]).toMatchObject({ PayNum: 70 });
  expect(onBusy).toHaveBeenLastCalledWith(false);
});

test("the run's answer is lost: what is on record counts, and nothing is charged twice", async () => {
  refusals["POST /cardtransactions/5/Run"] = ["lost"];
  looks = [approved];
  charge();
  await press("Charge $85.00");
  expect(await screen.findByText("Approved", {}, { timeout: 8000 })).toBeTruthy();
  expect(names().filter((name) => name.endsWith("/Run"))).toHaveLength(1);
});

test("the run never arrived: it is run again, by the same number", async () => {
  refusals["POST /cardtransactions/5/Run"] = ["lost"];
  looks = [{ State: "Prepared" }, approved];
  charge();
  await press("Charge $85.00");
  expect(await screen.findByText("Approved", {}, { timeout: 12_000 })).toBeTruthy();
  expect(names()).toEqual([
    "POST /cardtransactions/Start",
    "POST /cardtransactions/5/Run",
    "POST /cardtransactions/5/Run",
  ]);
});

test.each([
  ["an error of the server", { status: 500, code: "internal" }],
  ["the server was just stopping", { status: 503, code: "service_stopping" }],
])("%s at the run: it isn't offered again, and what is on record counts", async (_, refusal) => {
  refusals["POST /cardtransactions/5/Run"] = [refusal];
  looks = [{}, approved];
  charge();
  await press("Charge $85.00");
  expect(await screen.findByText("Waiting for the card")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /^Charge/ })).toBe(null);
  expect(await screen.findByText("Approved", {}, { timeout: 12_000 })).toBeTruthy();
  expect(names().filter((name) => name.endsWith("/Run"))).toHaveLength(1);
});

test.each([
  ["the first is still under way", { status: 409, code: "idempotency_in_progress" }],
  ["nobody is signed in just now", { status: 401, code: "unauthorized" }],
])("run again after a lost answer, and %s: it is waited for all the same", async (_, refusal) => {
  refusals["POST /cardtransactions/5/Run"] = ["lost", refusal];
  looks = [{ State: "Prepared" }, {}, approved];
  charge();
  await press("Charge $85.00");
  await waitFor(() => expect(names().filter((name) => name.endsWith("/Run"))).toHaveLength(2), { timeout: 8000 });
  await act(async () => {});
  expect(screen.queryByRole("button", { name: /^Charge/ })).toBe(null);
  expect(await screen.findByText("Approved", {}, { timeout: 12_000 })).toBeTruthy();
  expect(onApproved).toHaveBeenCalledTimes(1);
});

test("a page whose address was lost with the answer: it is asked for again, by the same number", async () => {
  refusals["POST /cardtransactions/5/Run"] = ["lost"];
  looks = [{ Progress: "PageOpen" }];
  ran = { Progress: "PageOpen", Page: { Url: "https://pay.example.com/5", DateTimeEnds: "2027-01-01T23:00:00Z" } };
  charge();
  fireEvent.click(await screen.findByLabelText("Type the card number"));
  await press("Charge $85.00");
  const link = await screen.findByRole("link", { name: "Open the page of PayConnect" }, { timeout: 8000 });
  expect(link.getAttribute("href")).toBe("https://pay.example.com/5");
  await press("Stop waiting");
  await waitFor(() => expect(sent.at(-1)?.body).toMatchObject({ How: "NotShown" }));
});

test.each([
  ["a click", () => new MouseEvent("click", { bubbles: true, cancelable: true })],
  ["the middle button", () => new MouseEvent("auxclick", { bubbles: true, button: 1 })],
  ["the browser's menu", () => new MouseEvent("contextmenu", { bubbles: true, button: 2 })],
  ["the address drawn into another window", () => new Event("dragstart", { bubbles: true })],
])("the card company's page opened by %s: it can still be paid, and the server is told so", async (_, event) => {
  looks = [{ Progress: "PageOpen" }];
  ran = { Progress: "PageOpen", Page: { Url: "https://pay.example.com/5", DateTimeEnds: "2027-01-01T23:00:00Z" } };
  charge();
  fireEvent.click(await screen.findByLabelText("Type the card number"));
  await press("Charge $85.00");
  const link = await screen.findByRole("link", { name: "Open the page of PayConnect" }, { timeout: 8000 });
  link.addEventListener("click", (opening) => opening.preventDefault());
  fireEvent(link, event());
  await press("Stop waiting");
  await waitFor(() => expect(sent.at(-1)?.body).toMatchObject({ How: "InBrowser" }));
});

test.each([
  ["waits for somebody", { AccountState: "NeedsPerson" }, /approved for \$70.00.*Settle it in Card Transactions/],
  ["is being written", { AccountState: "Unfinished" }, /approved for \$70.00.*try again in a minute/],
])("an approval from before that %s: no card is run, also for another amount", async (_, state, words) => {
  const DateTimeStarted = "2026-12-31T09:00:00-08:00";
  approvals = [transaction({ CardTransactionNum: 4, State: "Approved", Amount: 70, DateTimeStarted, ...state })];
  charge();
  await press("Charge $85.00");
  expect(await screen.findByText(words)).toBeTruthy();
  expect(names()).toEqual([]);
});

test("whether there is an approval can't be read: no card is run", async () => {
  approvals = null;
  charge();
  await press("Charge $85.00");
  expect(await screen.findByText(/^No card was run, as it isn't known/)).toBeTruthy();
  expect(names()).toEqual([]);
});

test("the start without an answer: only the very same start goes again, and then it is run once", async () => {
  refusals["POST /cardtransactions/Start"] = ["lost"];
  looks = [approved];
  charge();
  await press("Charge $85.00");
  const question = await screen.findByRole("dialog", { name: "Try again?" });
  expect(question.textContent).toContain("it may be started already");
  expect(names()).toEqual(["POST /cardtransactions/Start"]);
  await inDialog("Try again");
  expect(await screen.findByText("Approved", {}, { timeout: 8000 })).toBeTruthy();
  const starts = sent.filter(({ name }) => name.endsWith("/Start"));
  expect(starts).toHaveLength(2);
  expect(starts[1]).toEqual(starts[0]);
  expect(names().filter((name) => name.endsWith("/Run"))).toHaveLength(1);
});

test("one of this amount is open in another window: the server's words, and nothing is run", async () => {
  const title = "A charge of this amount is open.";
  refusals["POST /cardtransactions/Start"] = [{ status: 409, code: "card_transaction_open", title }];
  charge();
  await press("Charge $85.00");
  expect(await screen.findByText(new RegExp(title))).toBeTruthy();
  expect(names()).toEqual(["POST /cardtransactions/Start"]);
});

test("declined: it says so, and one can try again", async () => {
  looks = [{ State: "Declined", ResultCode: "Declined", ResultText: "Made-up refusal" }];
  charge();
  await press("Charge $85.00");
  expect(await screen.findByText(/Made-up refusal/, {}, { timeout: 8000 })).toBeTruthy();
  expect(onApproved).not.toHaveBeenCalled();
  await press("Try again");
  expect(await button("Charge $85.00")).toBeTruthy();
});

test("nobody knows the outcome: no second try is offered", async () => {
  looks = [{ State: "InDoubt", ResultCode: "NoAnswer" }];
  charge();
  await press("Charge $85.00");
  expect(await screen.findByText(/Nobody knows whether/, {}, { timeout: 8000 })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Try again" })).toBe(null);
});

test("Stop waiting says what is to become of a late approval", async () => {
  charge();
  await press("Charge $85.00");
  fireEvent.click(await screen.findByLabelText("Void it, and tell us with an alert"));
  await press("Stop waiting");
  expect(await screen.findByText("Its end isn't known yet")).toBeTruthy();
  expect(sent.at(-1)).toMatchObject({
    name: "POST /cardtransactions/5/Leave",
    body: { How: "StoppedWaiting", IfApproved: "Void" },
  });
});

test("a card company that the server doesn't ask: nothing is run, and no token is used", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (address: string, options?: RequestInit) =>
      String(address).includes("/cardtransactions/Start")
        ? new Response(JSON.stringify({ CardTransaction: transaction({ State: "Prepared", RunBy: "Workstation" }) }), {
            status: 201,
            headers: { "Content-Type": "application/json" },
          })
        : serve(address, options),
    ),
  );
  charge();
  await press("Charge $85.00");
  expect(await screen.findByText(/Use the Windows app for this card company/)).toBeTruthy();
  expect(names()).toEqual([]);
});

test("without a way that the server can go, the button says so", async () => {
  features["/cardtransactions"] = [];
  charge();
  const found = await button("Charge $85.00");
  expect(found.getAttribute("aria-disabled")).toBe("true");
});

test("Void goes by the charge that is there", async () => {
  looks = [{ ...approved, Kind: "Void" }];
  const original = { PatNum: 1, ClinicNum: 0, Source: "PayConnect" as const, amount: 8500, OriginalTransactionNum: 4 };
  charge({ is: "undo", Kind: "Void", original });
  await press("Void $85.00");
  await waitFor(() => expect(sent[0]?.body).toMatchObject({ Kind: "Void", OriginalTransactionNum: 4, Amount: 85 }));
  await act(async () => {});
  expect(await screen.findByText("Voided", {}, { timeout: 8000 })).toBeTruthy();
});

test("the signature goes to the receipt by itself: refused, the charge stands and it can be sent again", async () => {
  // No canvas draws here, so the picture is a made-up one.
  const pen = new Proxy({}, { get: () => () => {}, set: () => true });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(pen as never);
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/jpeg;base64,TWFkZSB1cA==");
  features["/cardtransactions"]?.push("SignedByServer");
  const name = "POST /cardtransactions/5/Sign";
  refusals[name] = [{ status: 502, code: "processor_refused", title: "Made-up refusal" }];
  looks = [approved];
  charge();
  await press("Charge $85.00");
  const box = await screen.findByRole("img", { name: "Signature" }, { timeout: 12_000 });
  expect((await button(/^Send signature/)).getAttribute("aria-disabled")).toBe("true");
  fireEvent.pointerDown(box, { pointerId: 1, button: 0, clientX: 10, clientY: 10 });
  fireEvent.pointerUp(box, { pointerId: 1, button: 0, clientX: 10, clientY: 10 });
  await press("Send signature");
  expect(await screen.findByText(/The signature did not arrive\. The charge stands\..*Made-up refusal/)).toBeTruthy();
  ran = { ...approved, IsSigned: true };
  await press("Send signature");
  expect(await screen.findByText("Signed.")).toBeTruthy();
  const signature = { name, body: { Signature: "TWFkZSB1cA==" }, etag: null };
  expect(sent.slice(2)).toEqual([signature, signature]);
  // Nothing was charged for it.
  expect(names().filter((one) => one.endsWith("/Run"))).toHaveLength(1);
  vi.restoreAllMocks();
});
