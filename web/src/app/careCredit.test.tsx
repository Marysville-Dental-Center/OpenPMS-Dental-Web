// SPDX-License-Identifier: AGPL-3.0-or-later
// CareCredit's pages against made-up answers. Nothing here reaches CareCredit, and it was never tried with an account there.
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { AskProvider } from "../ui/Dialog";
import { expectNoAxeFaults } from "../ui/testing";
import { careCreditText, offerOf, safePage, useCareCredit } from "./careCredit";
import { PracticeTime } from "./clock";
import { newMemory } from "./data";
import { NoticeProvider } from "./notice";
import { SidePanelProvider, useSidePanel } from "./panel";

const page = "https://pages.example.com/start?session=made-up";
let sent: { to: string; body: unknown }[];
let refusal: { status: number; code: string; title: string } | null;
const asked = { question: { code: "same_amount_today", text: "The same was paid today. Go on?", choices: [] } };
let features: string[];
let isToldOfFeatures: boolean;
const answer = {
  CareCreditWebResponseNum: 9,
  PatNum: 912,
  PayNum: 0,
  ClinicNum: 0,
  ServiceType: "Prefill",
  RefNumber: "r",
};
let outcome: { ProcessingStatus: string; TransType: string };
const tab = { opener: {} as unknown, location: { replace: vi.fn() }, close: vi.fn() };
let opened: typeof tab | null;

beforeEach(() => {
  [sent, refusal, features, isToldOfFeatures] = [[], null, [], false];
  outcome = { ProcessingStatus: "Completed", TransType: "Purchase" };
  opened = tab;
  tab.location.replace.mockClear();
  tab.close.mockClear();
  vi.spyOn(window, "open").mockImplementation(() => opened as never);
  vi.stubGlobal("fetch", async (address: string, { method = "GET", body }: RequestInit = {}) => {
    const path = new URL(address, "http://localhost").pathname.replace("/api/v1", "");
    if (path === "/capabilities") isToldOfFeatures = features.length > 0;
    if (path === "/capabilities")
      return Response.json({
        TimeZone: "America/Los_Angeles",
        Parts: [{ Resources: [{ Path: "/carecredit/pages", Features: features }] }],
      });
    if (method !== "POST") return Response.json({});
    sent.push({ to: path, body: JSON.parse(String(body)) });
    if (refusal) return Response.json({ type: "", ...refusal }, { status: refusal.status });
    if (path === "/carecredit/pages")
      return Response.json({ CareCreditWebResponseNum: 9, PageUrl: page }, { status: 201 });
    return Response.json({ ...answer, ...outcome, Amount: 120 });
  });
});

const onDone = vi.fn();
function Start() {
  const { start, refund } = useCareCredit();
  const { panel } = useSidePanel();
  const asking = { LandingPage: "PR", PatNum: 912, ClinicNum: 0, PurchaseAmount: 120 } as const;
  return (
    <>
      <button type="button" onClick={() => void start(asking, { title: "Made-up purchase", onDone })}>
        Start
      </button>
      <button
        type="button"
        onClick={() => void refund({ CareCreditWebResponseNum: 9, ClinicNum: 2 }, "TransactionList")}
      >
        Refund
      </button>
      {panel}
    </>
  );
}
const Page = () => (
  <AskProvider>
    <NoticeProvider>
      <SidePanelProvider>
        <Start />
      </SidePanelProvider>
    </NoticeProvider>
  </AskProvider>
);
async function shown() {
  onDone.mockClear();
  const routeTree = createRootRoute({ component: Page, notFoundComponent: () => null });
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ["/"] }) });
  render(
    <QueryClientProvider client={newMemory()}>
      <PracticeTime>
        <RouterProvider router={router as never} />
      </PracticeTime>
    </QueryClientProvider>,
  );
  await screen.findByRole("button", { name: "Start" });
}
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const pullbacks = () => sent.filter(({ to }) => to === "/carecredit/responses/9/Pullback");

test("its page opens in a tab of its own, and the result is asked for when somebody is done", async () => {
  await shown();
  press("Start");
  expect(window.open).toHaveBeenCalledWith("", "_blank");
  await waitFor(() => expect(tab.location.replace).toHaveBeenCalledWith(page));
  expect(tab.opener).toBeNull();
  const panel = await screen.findByRole("complementary", { name: "Made-up purchase" });
  // The address holds a session: it stands nowhere.
  expect(panel.innerHTML).not.toContain("pages.example.com");
  await expectNoAxeFaults();
  press("Get the result");
  await screen.findByText("CareCredit has the purchase of $120.00.");
  expect(onDone.mock.calls).toEqual([[expect.objectContaining({ ProcessingStatus: "Completed" })]]);
  expect(pullbacks().map(({ body }) => body)).toEqual([{ ApplyResults: true }]);
});

test("who closes the panel without a word has the result asked for all the same, once", async () => {
  await shown();
  press("Start");
  await screen.findByRole("complementary", { name: "Made-up purchase" });
  press("Close");
  await waitFor(() => expect(pullbacks()).toHaveLength(1));
  expect(onDone.mock.calls).toEqual([[null]]);
});

test("a refusal closes the tab and is said; without a window there is a link", async () => {
  refusal = { status: 422, code: "application_restricted", title: "Staff may not submit applications here" };
  await shown();
  press("Start");
  await screen.findByText(/^Staff may not submit applications here/);
  expect(tab.close).toHaveBeenCalled();
  expect(tab.location.replace).not.toHaveBeenCalled();
  refusal = null;
  opened = null;
  press("Start");
  const link = await screen.findByRole("link", { name: "Open CareCredit's page" });
  expect([link.getAttribute("href"), link.getAttribute("rel")]).toEqual([page, "noopener noreferrer"]);
});

test("a question of the server is asked here, with the empty tab closed, and answered with a new one", async () => {
  refusal = { status: 409, code: "question", title: "One question", ...asked };
  await shown();
  press("Start");
  const dialog = await screen.findByRole("dialog");
  expect(tab.close).toHaveBeenCalled();
  refusal = null;
  fireEvent.click(within(dialog).getByRole("button", { name: "Yes" }));
  await waitFor(() => expect(tab.location.replace).toHaveBeenCalledWith(page));
  expect(sent.at(-1)?.body).toMatchObject({ LandingPage: "PR", Answers: { same_amount_today: "Yes" } });
});

test("a refund names the purchase, and from where only to a server that takes it", async () => {
  await shown();
  press("Refund");
  await waitFor(() => expect(sent).toHaveLength(1));
  const body = { LandingPage: "RF", ClinicNum: 2, RefundOfCareCreditWebResponseNum: 9 };
  expect(sent[0]?.body).toEqual(body);
  cleanup();
  features = ["CareCreditPageSource"];
  await shown();
  await waitFor(() => expect(isToldOfFeatures).toBe(true));
  press("Refund");
  await waitFor(() => expect(sent.some((one) => "Source" in (one.body as object))).toBe(true));
  expect(sent.at(-1)?.body).toEqual({ ...body, Source: "TransactionList" });
});

test("what an appointment offers, by the patient's state", () => {
  const offer = offerOf("Pre-Approved");
  expect(offer?.text).toBe("CareCredit Accept/Decline Offer");
  expect(offer?.asking(80)).toEqual({ LandingPage: "QS", EstimatedFeeAmount: 80 });
  for (const state of [
    "Unable to Pre-Approve - Refer Patient to Credit Application",
    "ACCOUNT NOT FOUND - Refer patient to credit application",
  ])
    expect(offerOf(state)?.asking(80)).toEqual({ LandingPage: "AP", PurchaseAmount: 80, EstimatedFeeAmount: 80 });
  expect([offerOf("Cardholder"), offerOf(""), offerOf(undefined)]).toEqual([null, null, null]);
});

test("words for what came back, and which addresses are opened", () => {
  const say = (ProcessingStatus: string, TransType: "None" | "Purchase" | "Refund", more = {}) =>
    careCreditText({ ...answer, ServiceType: "Prefill", ProcessingStatus, TransType, Amount: 50, ...more } as never)
      .text;
  expect(say("Completed", "Refund", { PayNum: 5 })).toBe(
    "CareCredit has given back $50.00. The payment is on the account.",
  );
  expect(say("Pending", "Purchase")).toMatch(/do not enter it by hand/);
  expect(say("PreApproved", "None")).toBe("The patient is pre-approved.");
  expect(say("CreatedError", "None", { ErrorDescription: "Training Suspended" })).toMatch(/Training Suspended$/);
  expect(safePage(page)).toBe(page);
  for (const one of ["http://pages.example.com/", "javascript:alert(1)", "https://a:b@example.com/", "", undefined])
    expect(safePage(one)).toBeNull();
});
