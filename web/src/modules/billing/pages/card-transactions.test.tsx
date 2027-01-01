// SPDX-License-Identifier: AGPL-3.0-or-later
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { Refusal } from "../made-up/billing.mjs";
import { open } from "../testing";

giveSizes();
const has = ["AccountModule", "PaymentCreate"];
const press = (name: string | RegExp, where: HTMLElement = document.body) =>
  fireEvent.click(within(where).getByRole("button", { name }));
const list = () => screen.findByRole("grid", { name: "Card transactions to settle" });
const choose = (name: string) => fireEvent.click(screen.getByRole("gridcell", { name }), { detail: 1 });
const panel = (name: string) => screen.findByRole("complementary", { name });

test("what has to be settled comes first, and the box says what happened", async () => {
  open("/billing/card-transactions", { has });
  await list();
  screen.getByRole("radio", { name: "To settle 5" });
  await screen.findByRole("heading", { name: "This payment was saved only in part." });
  choose("Sketch, Rita");
  await screen.findByRole("heading", { name: "The card was charged. That is not on the account." });
  await expectNoAxeFaults();
});

test("a card that was charged gets the payment that is there already", async () => {
  const { of } = open("/billing/card-transactions", { has });
  await list();
  choose("75.50");
  press("Settle");
  const settle = await panel("Settle Card Transaction");
  await expectNoAxeFaults();
  press("Save", settle);
  within(settle).getByText("Choose an answer first.");
  fireEvent.click(within(settle).getByRole("radio", { name: /^It was charged/ }));
  press("Save", settle);
  await within(settle).findByText("Enter the card company's transaction number.");
  fireEvent.change(within(settle).getByLabelText("Transaction number"), { target: { value: "T-77" } });
  press("Save", settle);
  const dialog = await screen.findByRole("dialog");
  within(dialog).getByText(/A payment is on the account already: 12\/31\/2026, \$75.50/);
  press("Yes, it is this one", dialog);
  await screen.findByText("It is settled.");
  const sent = of("POST /cardtransactions/95/Settle").map(({ body }) => body);
  expect(sent).toEqual([
    { Action: "Charged", TransactionID: "T-77", Amount: 75.5 },
    { Action: "Charged", TransactionID: "T-77", Amount: 75.5, PayNum: 7302 },
  ]);
});

test("that it was not charged is asked once more", async () => {
  const { of } = open("/billing/card-transactions", { has });
  await list();
  choose("75.50");
  press("Settle");
  const settle = await panel("Settle Card Transaction");
  fireEvent.click(within(settle).getByRole("radio", { name: /^It was not charged/ }));
  press("Save", settle);
  press("No", await screen.findByRole("dialog"));
  expect(of("POST /cardtransactions/95/Settle")).toHaveLength(0);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  press("Save", settle);
  press("Yes", await screen.findByRole("dialog"));
  await screen.findByText("It is settled.");
  expect(of("POST /cardtransactions/95/Settle")[0]?.body).toEqual({ Action: "NotCharged" });
});

test("one that is not on the account is linked to a payment of its amount", async () => {
  const { of } = open("/billing/card-transactions", { has });
  await list();
  choose("Sketch, Rita");
  press("Settle");
  const settle = await panel("Settle Card Transaction");
  fireEvent.click(within(settle).getByRole("radio", { name: /^Yes, it is this one/ }));
  await within(settle).findByText("12/30/2026");
  press("Save", settle);
  await screen.findByText("It is settled.");
  expect(of("POST /cardtransactions/92/Settle")[0]?.body).toEqual({ Action: "Link", PayNum: 7300 });
});

test("a save that stopped is finished; what was entered since is asked about in the same panel", async () => {
  let isAsked = false;
  const { of } = open("/billing/card-transactions?save=88", {
    has,
    instead: ({ name, body }) => {
      if (name !== "POST /ledgersaves/88/Settle" || isAsked) return undefined;
      isAsked = body.Action === "Finish";
      throw new Refusal(409, "entered_since", "Entered since", { LedgerSaveNum: 88, Resource: "/payments/7300" });
    },
  });
  await list();
  press("Settle");
  const settle = await panel("Settle Unfinished Save");
  fireEvent.click(within(settle).getByRole("radio", { name: /^Finish it/ }));
  press("Save", settle);
  await within(settle).findByText("Is it the same payment, or are there two?");
  for (const radio of within(settle).getAllByRole("radio")) expect(radio).toHaveProperty("checked", false);
  fireEvent.click(within(settle).getByRole("radio", { name: /^It is the same payment/ }));
  press("Save", settle);
  await screen.findByText("It is settled.");
  expect(of("POST /ledgersaves/88/Settle").map(({ body }) => body.Action)).toEqual(["Finish", "Close"]);
});

test("all of today shows the portal's payments too", async () => {
  open("/billing/card-transactions?view=all", { has });
  const all = await screen.findByRole("grid", { name: "All card transactions" });
  await within(all).findByText("Example, Eva");
  expect(within(all).getAllByText("Portal")).toHaveLength(2);
  within(all).getByText("Declined");
  await expectNoAxeFaults();
});

test("a portal payment by X-Web is voided as any card, one by PayConnect only there", async () => {
  const { of } = open("/billing/card-transactions?view=all", {
    has,
    cardFeatures: ["CardCallsByServer", "CardCallsByServer.XWeb"],
    instead: ({ name }) => {
      if (name === "GET /cardtransactions/OpenApprovals") return { Items: [] };
      if (name !== "POST /cardtransactions/Start") return undefined;
      throw new Refusal(422, "made_up", "Refused in this test");
    },
  });
  const all = await screen.findByRole("grid", { name: "All card transactions" });
  const entry = async (patient: string, name: RegExp) => {
    fireEvent.contextMenu(within(all).getAllByText(patient)[0] as HTMLElement);
    return await screen.findByRole("menuitem", { name });
  };
  await within(all).findByText("Example, Eva");
  expect((await entry("Example, Eva", /^Void/)).getAttribute("aria-disabled")).toBe("true");
  const mine = within(all).getByText("64.00").closest('[role="row"]') as HTMLElement;
  fireEvent.contextMenu(within(mine).getByText("Demo, Ines"));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Void" }));
  // The panel is another one once its lists are there.
  const go = () => screen.findByRole("button", { name: "Void $64.00" });
  await waitFor(async () => expect((await go()).getAttribute("aria-disabled")).not.toBe("true"));
  fireEvent.click(await go());
  await screen.findByText(/Refused in this test/);
  expect(of("POST /cardtransactions/Start")[0]?.body).toMatchObject({
    ...{ Kind: "Void", Source: "XWeb", PatNum: 912, Amount: 64 },
    ...{ OriginalPayNum: 7501, OriginalTransactionID: "X-6", CanRun: true },
  });
});

test("a portal payment goes back in the clinic that the payment has by now, and is voided in the portal's own", async () => {
  const { of } = open("/billing/card-transactions?view=all", {
    has,
    worksIn: 0,
    cardFeatures: ["CardCallsByServer", "CardCallsByServer.XWeb"],
    instead: ({ name }) => {
      if (name === "GET /cardtransactions/OpenApprovals") return { Items: [] };
      if (name === "GET /payments/7501/Edit") return { Payment: { PayNum: 7501, PatNum: 912, ClinicNum: 4 } };
      if (name !== "POST /cardtransactions/Start") return undefined;
      throw new Refusal(422, "made_up", "Refused in this test");
    },
  });
  const all = await screen.findByRole("grid", { name: "All card transactions" });
  const begin = async (item: string, button: RegExp) => {
    const mine = (await within(all).findByText("64.00")).closest('[role="row"]') as HTMLElement;
    fireEvent.contextMenu(within(mine).getByText("Demo, Ines"));
    fireEvent.click(await screen.findByRole("menuitem", { name: item }));
    const go = () => screen.findByRole("button", { name: button });
    await waitFor(async () => expect((await go()).getAttribute("aria-disabled")).not.toBe("true"));
    fireEvent.click(await go());
    await screen.findByText(/Refused in this test/);
    press("Cancel", screen.getAllByRole("complementary").at(-1));
  };
  await begin("Return", /^Return \$64\.00/);
  await begin("Void", /^Void \$64\.00/);
  expect(of("POST /cardtransactions/Start").map(({ body }) => [body.Kind, body.ClinicNum])).toEqual([
    ["Refund", 4],
    ["Void", 0],
  ]);
});

test("Process Refund needs the right to make payments, and isn't begun twice", async () => {
  const entry = async () => {
    fireEvent.contextMenu(await screen.findByText("Model, Carla"));
    return await screen.findByRole("menuitem", { name: /^Process Refund/ });
  };
  open("/billing/card-transactions?view=carecredit", { has: ["AccountModule"] });
  expect((await entry()).getAttribute("aria-disabled")).toBe("true");
  const tab = { opener: null, location: { replace: vi.fn() }, close: vi.fn() };
  vi.spyOn(window, "open").mockReturnValue(tab as never);
  const { of } = open("/billing/card-transactions?view=carecredit", {
    has,
    instead: ({ name }) =>
      name === "POST /carecredit/pages"
        ? { CareCreditWebResponseNum: 9, PageUrl: "https://carecredit.example.com/made-up" }
        : undefined,
  });
  fireEvent.click(await entry());
  await screen.findByRole("button", { name: "Get the result" });
  expect((await entry()).getAttribute("aria-disabled")).toBe("true");
  expect(of("POST /carecredit/pages")[0]?.body).toMatchObject({
    ...{ LandingPage: "RF", RefundOfCareCreditWebResponseNum: 1 },
  });
});

test("who may not make payments can't settle a card", async () => {
  open("/billing/card-transactions", { has: ["AccountModule"] });
  await list();
  choose("75.50");
  press("Settle");
  expect(screen.queryByRole("complementary", { name: "Settle Card Transaction" })).toBeNull();
});

test("online payments that wait, and each opens its payment", async () => {
  const { of } = open("/billing/card-transactions?view=online", { has });
  const grid = await screen.findByRole("grid", { name: "Online payments" });
  within(grid).getByText("Demo, Ines");
  expect(within(grid).queryByText("Test, Gina")).toBeNull();
  await expectNoAxeFaults();
  const [asked] = of("GET /payments/Online");
  expect(asked?.query.get("DateFrom")).toBe("2026-12-01");
  expect(asked?.query.get("ProcessStatuses")).toBe("OnlinePending");
  fireEvent.doubleClick(within(grid).getByText("Demo, Ines"));
  await waitFor(() => expect(location.pathname).toBe("/payments/7201"));
});

test("CareCredit: an expired batch is put back, and errors are acknowledged", async () => {
  const { of } = open("/billing/card-transactions?view=carecredit", { has });
  await screen.findByText("Model, Carla");
  fireEvent.change(screen.getByLabelText("Show"), { target: { value: "1" } });
  const row = (await screen.findByText("Dummy, Paul")).closest('[role="row"]') as HTMLElement;
  fireEvent.click(row.querySelector("[data-check]") as HTMLElement, { detail: 1 });
  fireEvent.click(screen.getByRole("button", { name: "Reprocess" }));
  await screen.findByText("Expired batches reprocessed.");
  expect(of("POST /carecredit/responses/Reprocess")[0]?.body).toEqual({ CareCreditWebResponseNums: [4] });
  fireEvent.change(screen.getByLabelText("Show"), { target: { value: "2" } });
  const error = (await screen.findByText("Made-up error")).closest('[role="row"]') as HTMLElement;
  await expectNoAxeFaults();
  fireEvent.click(error.querySelector("[data-check]") as HTMLElement, { detail: 1 });
  fireEvent.click(screen.getByRole("button", { name: "Acknowledge" }));
  await screen.findByText(/^Errors acknowledged\. 1 transactions not allowed to retry/);
});

test("the report of X-Charge is taken in, without the numbers of the cards", async () => {
  const { of } = open("/billing/card-transactions?view=xcharge", { has: [...has, "Accounting"] });
  await screen.findByText("Example, Eva");
  await expectNoAxeFaults();
  const line =
    "CCPurchase,$100.00,Swiped,PAT821,0,FRONT,$200.00,000,0130,VISA,0000000000000042,12,2,T1,12/31/2026,08:10:05";
  const give = (text: string) =>
    fireEvent.change(screen.getByLabelText("Transaction report of X-Charge"), {
      target: { files: [new File([text], "report.txt")] },
    });
  give("CCPurchase,abc,Swiped,PAT821,0,FRONT,$200.00,000,0130,VISA,1,12,2,T1,12/31/2026,08:10:05");
  await screen.findByText(/Line 1 is not as X-Charge writes it/);
  expect(of("POST /xchargetransactions/Import")).toHaveLength(0);
  give(`${line}\n${",".repeat(16)}\n`);
  await screen.findByText("Done. 1 transactions added, 0 replaced.");
  expect(of("POST /xchargetransactions/Import")[0]?.body.Rows).toEqual([
    expect.objectContaining({
      Amount: 100,
      PatNum: 821,
      CreditCardNum: "XXXXXXXXXXXX0042",
      TransactionDateTime: "2026-12-31T08:10:05-08:00",
    }),
  ]);
});
