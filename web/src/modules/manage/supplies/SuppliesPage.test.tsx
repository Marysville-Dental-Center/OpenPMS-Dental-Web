// SPDX-License-Identifier: AGPL-3.0-or-later
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { newer, savesMeanwhile } from "../../../app/colleague";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { Lost, openAt } from "../testing";

giveSizes();
const has = ["InventoryAdjust", "SupplierEdit", "EquipmentSetup", "DefEdit", "Setup"];
const grid = (name = "Supplies") => screen.findByRole("grid", { name });
const rowOf = async (text: string, name?: string) =>
  (await within(await grid(name)).findByText(text)).closest('[role="row"]') as HTMLElement;
const mark = async (text: string, name?: string, ctrlKey = false) => {
  const row = await rowOf(text, name);
  fireEvent.pointerDown(row.children[1] as Element, { pointerType: "mouse", button: 0, ctrlKey });
};
const openRow = async (text: string, name?: string) =>
  fireEvent.doubleClick((await rowOf(text, name)).children[1] as Element);
const panel = async (name: string, button = "Save") => {
  await waitFor(() => within(screen.getByRole("complementary", { name })).getByRole("button", { name: button }));
  return within(screen.getByRole("complementary", { name }));
};
const field = (of: ReturnType<typeof within>, name: string | RegExp) =>
  of.getByRole("textbox", { name }) as HTMLInputElement;
const leave = (input: HTMLInputElement, value: string) => {
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
};
const scan = (of: ReturnType<typeof within>, code: string) => {
  const input = field(of, "Scan");
  fireEvent.change(input, { target: { value: code } });
  fireEvent.keyDown(input, { key: "Enter" });
};

test("the supplies by category, and what is low", async () => {
  openAt("/supplies", { has });
  expect((await rowOf("Composite A2, 10 capsules")).textContent).toContain("Restorative");
  expect(screen.queryByText("Old bibs")).toBeNull();
  await screen.findByText(/Started by Fran Dummy/);
  await expectNoAxeFaults(document.body);
});

test("a supply is changed: only what is different, with the version of the list", async () => {
  const { of } = openAt("/supplies", { has });
  await openRow("Masks, box of 50");
  const edit = await panel("Supply");
  // Stock is tracked, so it isn't typed.
  expect(field(edit, "On Hand Qty").readOnly).toBe(true);
  fireEvent.change(field(edit, "Reorder Level"), { target: { value: "5" } });
  fireEvent.click(edit.getByRole("button", { name: "Save" }));
  await screen.findByText("The supply is saved.");
  const [sent] = of("POST /supplies/Save");
  expect(sent?.body).toEqual({ SupplyNum: 22, Settings: { ReorderLevel: 5 } });
  expect(sent?.headers.get("If-Match")).toMatch(/^"\d+"$/);
});

test("orders are made from the quantities, one for each supplier, and never twice by one click", async () => {
  const { of } = openAt("/supplies", { has });
  await rowOf("Masks, box of 50");
  fireEvent.click(screen.getByRole("button", { name: "Create new Orders" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: /With Qty/ }));
  await screen.findByText("Done. Added 3 orders.");
  expect(of("POST /supplyorders/CreateMany").map(({ body }) => body)).toEqual([
    { SupplyNums: [11, 21, 31], FromOrderQty: true },
  ]);
  await grid("Orders");
  expect(window.location.search).toBe("?tab=orders");
});

test("quantities are typed in the list, and saved when one leaves the field", async () => {
  const { asked, store } = openAt("/supplies", { has, isTracking: false });
  await grid();
  fireEvent.click(screen.getByRole("switch", { name: /Enter Quantities/ }));
  const order = (await screen.findByRole("textbox", { name: "Order, Masks, box of 50" })) as HTMLInputElement;
  leave(order, "1.5");
  await screen.findByText("Must be a whole number, 0 or more.");
  leave(order, "3");
  await waitFor(() => expect(asked.filter(({ name }) => name === "PUT /supplies/22")).toHaveLength(1));
  // Without tracking the stock can be typed too.
  leave(screen.getByRole("textbox", { name: "On hand, Masks, box of 50" }) as HTMLInputElement, "20");
  await waitFor(() => expect(store.supplies.find((one) => one.SupplyNum === 22)?.LevelOnHand).toBe(20));
  await expectNoAxeFaults(document.body);
});

test("the stock of a supply: lots, movements, and an adjustment with its reason", async () => {
  const { of } = openAt("/supplies", { has });
  await openRow("Composite A2, 10 capsules");
  fireEvent.click((await panel("Supply")).getByRole("button", { name: "Stock..." }));
  const stock = await panel("Supply Stock", "Adjust");
  stock.getByText(/On hand: 3 \(without a lot: 0\)/);
  await expectNoAxeFaults(document.body);
  fireEvent.click(stock.getByRole("button", { name: "Adjust" }));
  fireEvent.change(field(stock, "Change"), { target: { value: "-1" } });
  fireEvent.click(stock.getByRole("button", { name: "Adjust Stock" }));
  await stock.findByText("Please enter a reason.");
  expect(of("POST /supplies/31/Adjust")).toHaveLength(0);
  fireEvent.change(field(stock, "Reason"), { target: { value: "Broken" } });
  fireEvent.click(stock.getByRole("button", { name: "Adjust Stock" }));
  await screen.findByText("The stock is adjusted by -1.");
  expect(of("POST /supplies/31/Adjust")[0]?.body).toEqual({ Quantity: -1, Reason: "Broken" });
});

test("a lot that a colleague has changed meanwhile: only mine is sent, and theirs comes in", async () => {
  const { of, store } = openAt("/supplies", { has });
  await openRow("Composite A2, 10 capsules");
  fireEvent.click((await panel("Supply")).getByRole("button", { name: "Stock..." }));
  const stock = await panel("Supply Stock", "Adjust");
  fireEvent.click(stock.getByRole("button", { name: "Edit lot A101" }));
  fireEvent.change(field(stock, "Lot number"), { target: { value: "B7" } });
  Object.assign(store.lots.find((one) => one.LotNumber === "A101") ?? {}, { DateExpiry: "2029-05-31" });
  const save = () => fireEvent.click(stock.getByRole("button", { name: "Save lot" }));
  save();
  await stock.findByText(/Someone else changed this just now/);
  expect(field(stock, /Expiry date/)).toHaveProperty("value", "05/31/2029");
  save();
  await waitFor(() => expect(stock.queryByRole("button", { name: "Save lot" })).toBeNull());
  expect(of("PUT /supplylots/2").map((one) => one.body)).toEqual([{ LotNumber: "B7" }, { LotNumber: "B7" }]);
});

test("what runs low is noted by anybody, and changed", async () => {
  const { of, asked } = openAt("/supplies", { has: [] });
  const needed = within(await screen.findByRole("region", { name: "Supplies Needed" }));
  await needed.findByText(/Coffee for the waiting room/);
  fireEvent.change(field(needed, "What is needed?"), { target: { value: "Printer paper" } });
  fireEvent.click(needed.getByRole("button", { name: "Add" }));
  await needed.findByText(/Printer paper/);
  expect(of("POST /supplyneededs")[0]?.body).toEqual({ Description: "Printer paper", DateAdded: "2027-01-12" });
  fireEvent.click(needed.getByRole("button", { name: /Coffee/ }));
  fireEvent.click(needed.getByRole("button", { name: "Delete" }));
  await waitFor(() => expect(needed.queryByText(/Coffee/)).toBeNull());
  expect(asked.filter(({ name }) => name === "DELETE /supplyneededs/2")).toHaveLength(1);
});

test("an order: its items are typed in the line, the total follows, and it is placed", async () => {
  const { store, asked } = openAt("/supplies?tab=orders&order=53", { has });
  const quantity = (await screen.findByRole("textbox", {
    name: "Qty, Gloves, medium, box of 200",
  })) as HTMLInputElement;
  await expectNoAxeFaults(document.body);
  leave(quantity, "12");
  await waitFor(() => expect(store.orders.find((one) => one.SupplyOrderNum === 53)?.AmountTotal).toBe(159));
  const [item] = asked.filter(({ name }) => name === "PUT /supplyorderitems/64");
  expect(item?.body).toEqual({ Qty: 12 });
  await openRow("With the next delivery", "Orders");
  const edit = await panel("Supply Order");
  fireEvent.click(edit.getByRole("button", { name: "Placed today by me" }));
  fireEvent.click(edit.getByRole("button", { name: "Save" }));
  await screen.findByText("The order is saved.");
  const sent = asked.find(({ name }) => name === "PUT /supplyorders/53");
  expect(sent?.body).toEqual({ DatePlaced: "2027-01-12", UserNum: 1 });
});

test("receiving: scanned, with the lot of what is tracked by lot, and posted once", async () => {
  const { of, store } = openAt("/supplies?tab=orders&order=52", { has });
  fireEvent.click(await screen.findByRole("button", { name: "Receive" }));
  const receive = await panel("Receive Order", "Post");
  await expectNoAxeFaults(document.body);
  scan(receive, "000031");
  scan(receive, "000031");
  const now = field(receive, "Receive now, Composite A2, 10 capsules");
  await waitFor(() => expect(now.value).toBe("2"));
  scan(receive, "000021");
  await receive.findByText("This supply is not on the order: 000021");
  fireEvent.click(receive.getByRole("button", { name: "Post" }));
  await receive.findByText("Please enter the lot number of Composite A2, 10 capsules.");
  fireEvent.change(field(receive, "Lot, Composite A2, 10 capsules"), { target: { value: "A102" } });
  fireEvent.click(receive.getByRole("button", { name: "Post" }));
  await screen.findByText("Received. Stock is updated.");
  expect(of("POST /supplies/Receive").map(({ body }) => body)).toEqual([
    { Lines: [{ SupplyOrderItemNum: 62, Quantity: 2, LotNumber: "A102", DateExpiry: null }] },
  ]);
  expect(store.supplies.find((one) => one.SupplyNum === 31)?.LevelOnHand).toBe(5);
  expect(now.value).toBe("");
});

test("the answer to what arrived is lost: what was received is read, and nothing stands ready to go out again", async () => {
  const { of, office } = openAt("/supplies?tab=orders&order=52", { has });
  fireEvent.click(await screen.findByRole("button", { name: "Receive" }));
  const receive = await panel("Receive Order", "Post");
  const now = field(receive, "Receive now, Bonding agent, 5 ml");
  fireEvent.change(now, { target: { value: "1" } });
  office.instead = ({ name }) => {
    if (name === "POST /supplies/Receive") throw new Lost(true);
  };
  fireEvent.click(receive.getByRole("button", { name: "Post" }));
  await receive.findByText(/Received was read again and Receive Now cleared/);
  expect(now.value).toBe("");
  expect(of("POST /supplies/Receive")).toHaveLength(1);
});

test("the count: each scan counts, also the same item twice at once", async () => {
  const { of, store } = openAt("/supplies?tab=count", { has });
  await screen.findByText(/1 of 1 rows counted/);
  const page = within(document.body);
  scan(page, "000032");
  scan(page, "000032");
  scan(page, "000032");
  await waitFor(() => expect(field(page, "Counted, Bonding agent, 5 ml").value).toBe("3"));
  const sent = of("POST /supplycountlines/Save");
  expect(sent.map(({ body }) => body)).toEqual(
    Array(3).fill({ SupplyCountNum: 71, SupplyNum: 32, QtyCounted: 1, IsAdded: true }),
  );
  expect(new Set(sent.map(({ headers }) => headers.get("Idempotency-Key"))).size).toBe(3);
  expect(store.counting().lines).toHaveLength(2);
  await expectNoAxeFaults(document.body);
});

test("a count that somebody else went on with isn't taken away unseen", async () => {
  const { of, store } = openAt("/supplies?tab=count", { has });
  await screen.findByText(/1 of 1 rows counted/);
  const page = within(document.body);
  scan(page, "000032");
  await waitFor(() => expect(field(page, "Counted, Bonding agent, 5 ml").value).toBe("1"));
  const line = store.counting().lines.find((one) => one.SupplyNum === 32);
  Object.assign(line ?? {}, { QtyCounted: 4 });
  leave(field(page, "Counted, Bonding agent, 5 ml"), "");
  await screen.findByText(/somebody else has counted it meanwhile, 4 by now/);
  expect(of(`DELETE /supplycountlines/${line?.SupplyCountLineNum}`)).toHaveLength(0);
});

test("the answer to a scan is lost: it is said, and the next scan is another one", async () => {
  const { of, office } = openAt("/supplies?tab=count", { has });
  await screen.findByText(/1 of 1 rows counted/);
  const page = within(document.body);
  office.instead = ({ name }) => {
    if (name === "POST /supplycountlines/Save") throw new Lost(true);
  };
  scan(page, "000032");
  await screen.findByText(/The answer to the scan of Bonding agent, 5 ml was lost/);
  office.instead = () => undefined;
  scan(page, "000032");
  await waitFor(() => expect(field(page, "Counted, Bonding agent, 5 ml").value).toBe("2"));
  const keys = of("POST /supplycountlines/Save").map(({ headers }) => headers.get("Idempotency-Key"));
  expect(new Set(keys).size).toBe(2);
});

test("the count is posted with a reason, and only by who may adjust", async () => {
  const { of } = openAt("/supplies?tab=count", { has });
  const counted = (await screen.findByRole("textbox", {
    name: "Counted, Short needles, box of 100",
  })) as HTMLInputElement;
  expect(counted.value).toBe("4");
  fireEvent.click(screen.getByRole("button", { name: "Post" }));
  await screen.findByText(/Please enter a reason/);
  fireEvent.change(screen.getByRole("textbox", { name: "Reason" }), { target: { value: "Quarterly count" } });
  fireEvent.click(screen.getByRole("button", { name: "Post" }));
  await screen.findByText("Count posted. Rows adjusted: 1");
  expect(of("POST /supplycounts/71/Post")[0]?.body).toEqual({ Reason: "Quarterly count" });

  openAt("/supplies?tab=count", { has: [] });
  const post = await screen.findByRole("button", { name: "Post" });
  expect(post.getAttribute("aria-disabled")).toBe("true");
});

/** What the made-up office answers for one procedure, with these lots of its supply. */
const withLots =
  (Lots: object[]) =>
  ({ name }: { name: string }) =>
    name === "GET /supplyprocpendings/Materials"
      ? {
          Procs: [
            {
              ...{ ProcNum: 4001, PatNum: 440, ProcDate: "2026-12-31", ProcStatus: "C", ToothNum: "30", CodeNum: 1 },
              ...{ ProcCode: "EX001", AbbrDesc: "Filling", IsAwaiting: true, Held: [] },
              Defaults: [{ SupplyNum: 31, SupplyLotNum: null, Lot: "Auto", Quantity: 1 }],
            },
          ],
          Supplies: [
            {
              ...{ SupplyNum: 31, Descript: "Composite A2, 10 capsules", LevelOnHand: 6 },
              Settings: { SupplyNum: 31, IsLotTracked: true, IsImplant: false, ReorderLevel: 0 },
            },
          ],
          Lots,
          Covers: { PatNums: [440] },
        }
      : undefined;
const old = { SupplyLotNum: 1, SupplyNum: 31, LotNumber: "OLD", DateExpiry: "2026-06-30", QtyOnHand: 3 };
const good = { SupplyLotNum: 2, SupplyNum: 31, LotNumber: "GOOD", DateExpiry: "2028-06-30", QtyOnHand: 3 };
const confirmed = "POST /supplyprocpendings/Confirm";
const chooseLot = async (used: ReturnType<typeof within>, name: RegExp) => {
  fireEvent.click(used.getByRole("combobox", { name: /^Lot, Composite/ }));
  fireEvent.click(await screen.findByRole("option", { name }));
};

test("materials: each row names its lot with its day, and afterwards it says what is written down", async () => {
  const { of } = openAt("/supplies?tab=awaiting", { has, instead: withLots([old, good]) });
  await openRow("Model, Carla", "Awaiting Materials");
  const used = await panel("Materials Used", "OK");
  // The server would have taken the one that expires first, though it is expired.
  expect(used.getByRole("combobox", { name: /^Lot, Composite/ }).textContent).toBe("GOOD, exp 06/30/2028 (3)");
  used.getByText("GOOD, expires 06/30/2028");
  await expectNoAxeFaults(document.body);
  fireEvent.change(field(used, "Qty, Composite A2, 10 capsules"), { target: { value: "2" } });
  fireEvent.click(used.getByRole("button", { name: "OK" }));
  await screen.findByText(/^Written down: Composite A2, 10 capsules, 2, lot /);
  expect(of(confirmed)[0]?.body).toEqual({
    ProcNums: [4001],
    Lines: [{ ProcNum: 4001, SupplyNum: 31, Quantity: 2, SupplyLotNum: 2 }],
  });
  await waitFor(() => expect(screen.queryByText("Model, Carla")).toBeNull());
});

test("materials: an expired lot is marked and asked about, beginning at No, and another one can be chosen", async () => {
  const { of } = openAt("/supplies?tab=awaiting", { has, instead: withLots([old, good]) });
  await openRow("Model, Carla", "Awaiting Materials");
  const used = await panel("Materials Used", "OK");
  await chooseLot(used, /^OLD, exp 06\/30\/2026, expired/);
  used.getByText("Expired 06/30/2026");
  fireEvent.click(used.getByRole("button", { name: "OK" }));
  const question = within(await screen.findByRole("dialog", { name: "Look at the lots" }));
  question.getByText("Composite A2, 10 capsules: lot OLD expired on 06/30/2026, before this procedure of 12/31/2026.");
  const no = question.getByRole("button", { name: "No" });
  expect(document.activeElement).toBe(no);
  fireEvent.click(no);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(of(confirmed)).toHaveLength(0);
  await chooseLot(used, /^GOOD/);
  expect(used.queryByText("Expired 06/30/2026")).toBeNull();
  fireEvent.click(used.getByRole("button", { name: "OK" }));
  await waitFor(() => expect(of(confirmed)).toHaveLength(1));
  expect(of(confirmed)[0]?.body.Lines[0].SupplyLotNum).toBe(2);
});

test("materials: with only expired lots none is taken by itself, and without a lot it is asked about", async () => {
  const { of } = openAt("/supplies?tab=awaiting", { has, instead: withLots([old]) });
  await openRow("Model, Carla", "Awaiting Materials");
  const used = await panel("Materials Used", "OK");
  used.getByText("Only expired lots are left");
  fireEvent.click(used.getByRole("button", { name: "OK" }));
  const question = within(await screen.findByRole("dialog", { name: "Look at the lots" }));
  question.getByText(/no lot is chosen, so the patient's record will have no lot number\.$/);
  fireEvent.click(question.getByRole("button", { name: "Write it down as it is" }));
  await waitFor(() => expect(of(confirmed)).toHaveLength(1));
  expect(of(confirmed)[0]?.body.Lines).toEqual([{ ProcNum: 4001, SupplyNum: 31, Quantity: 1, Lot: "None" }]);
});

test("No Materials only after a question", async () => {
  const { of } = openAt("/supplies?tab=awaiting", { has });
  await mark("Demo, Ines", "Awaiting Materials");
  fireEvent.click(screen.getByRole("button", { name: "No Materials" }));
  const question = within(await screen.findByRole("dialog"));
  expect(of("POST /supplyprocpendings/Confirm")).toHaveLength(0);
  fireEvent.click(question.getByRole("button", { name: "No materials were used" }));
  await waitFor(() => expect(of("POST /supplyprocpendings/Confirm")).toHaveLength(1));
  expect(of("POST /supplyprocpendings/Confirm")[0]?.body).toEqual({ ProcNums: [4002], Lines: [] });
});

test("a supplier's password shows only when somebody asks, and isn't sent when nobody changed it", async () => {
  const { of, asked } = openAt("/supplies?tab=suppliers", { has });
  await openRow("Example Supply Co.", "Suppliers");
  const edit = await panel("Supplier");
  await expectNoAxeFaults(document.body);
  expect(document.body.textContent).not.toContain("made-up-password");
  fireEvent.click(edit.getByRole("button", { name: "Show" }));
  await edit.findByText("made-up-password");
  expect(of("POST /suppliers/1/ShowPassword")).toHaveLength(1);
  fireEvent.change(field(edit, "Phone"), { target: { value: "(503)555-0199" } });
  fireEvent.click(edit.getByRole("button", { name: "Save" }));
  await screen.findByText("The supplier is saved.");
  expect(asked.find(({ name }) => name === "PUT /suppliers/1")?.body).toEqual({ Phone: "(503)555-0199" });
});

test("what a colleague writes in Supplies Needed meanwhile isn't written over unseen", async () => {
  openAt("/supplies", { has: [] });
  const needed = within(await screen.findByRole("region", { name: "Supplies Needed" }));
  await needed.findByText(/Coffee for the waiting room/);
  fireEvent.click(needed.getByRole("button", { name: /Coffee/ }));
  fireEvent.change(field(needed, "Description"), { target: { value: "Mine" } });
  const sent = await savesMeanwhile({
    read: /^GET \/supplyneededs\/Shown$/,
    write: /^PUT \/supplyneededs\/2$/,
    change: ({ Items, ...more }) => ({
      ...more,
      Items: Items.map((one: { SupplyNeededNum: number }) =>
        one.SupplyNeededNum === 2 ? { ...one, Description: "Theirs", DateAdded: "2026-12-01", ETag: newer } : one,
      ),
    }),
    seen: () => needed.getByText(/Stored now: .*Theirs/),
    save: () => fireEvent.click(needed.getByRole("button", { name: "Save" })),
  });
  // Their day stays: nobody has touched it here.
  expect(sent).toEqual({ Description: "Mine" });
});

test("a number that a colleague types in the same cell meanwhile isn't written over unseen", async () => {
  openAt("/supplies?tab=orders&order=53", { has });
  const name = "Qty, Gloves, medium, box of 200";
  const quantity = (await screen.findByRole("textbox", { name })) as HTMLInputElement;
  fireEvent.change(quantity, { target: { value: "12" } });
  await savesMeanwhile({
    read: /^GET \/supplyorders\/53/,
    write: /^PUT \/supplyorderitems\/64$/,
    change: (one) =>
      JSON.parse(JSON.stringify(one), (_, value) =>
        value?.SupplyOrderItemNum === 64 ? { ...value, Qty: 7, ETag: newer } : value,
      ),
    seen: () => screen.getByText(/Stored now: 7/),
    save: () => fireEvent.keyDown(screen.getByRole("textbox", { name }), { key: "Enter" }),
  });
});
