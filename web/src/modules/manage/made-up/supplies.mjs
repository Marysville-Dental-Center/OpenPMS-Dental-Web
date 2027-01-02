// SPDX-License-Identifier: AGPL-3.0-or-later
// The made-up store room: supplies with their stock as a ledger, orders, a count that is open, suppliers, and equipment. Its rules are only
// as true as the pages need them: the real ones are the API's.
import { addDays } from "./card.mjs";

const cat = (DefNum, ItemName, ItemOrder) => ({
  DefNum,
  Category: "SupplyCats",
  ItemName,
  ItemOrder,
  IsHidden: false,
  ItemColor: 0,
});
export const categories = [
  cat(8701, "Anesthetic", 0),
  cat(8702, "Disposables", 1),
  cat(8703, "Restorative", 2),
  cat(8704, "Implants", 3),
];
const supplier = (SupplierNum, Name, more) => ({
  SupplierNum,
  Name,
  Phone: `(503)555-01${60 + SupplierNum}`,
  CustomerId: `C-${100 + SupplierNum}`,
  Website: "https://www.example.com",
  Note: "",
  UserName: "",
  ...more,
});
const supply = (SupplyNum, SupplierNum, Category, CatalogNumber, Descript, Price, LevelDesired, more) => ({
  SupplyNum,
  SupplierNum,
  Category,
  CatalogNumber,
  Descript,
  Price,
  LevelDesired,
  ItemOrder: SupplyNum,
  IsHidden: false,
  BarCodeOrID: `0000${SupplyNum}`,
  LevelOnHand: 0,
  OrderQty: 0,
  ...more,
});
const settings = (ReorderLevel, IsLotTracked = false, IsImplant = false) => ({ ReorderLevel, IsLotTracked, IsImplant });
const round = (number) => Math.round(number * 100) / 100;

export function makeSupplies({ now, refuse, change = () => {}, isTracking = true }) {
  const today = now().slice(0, 10);
  const day = (count) => addDays(today, count);
  const suppliers = [
    supplier(1, "Example Supply Co.", { UserName: "frontdesk" }),
    supplier(2, "Placeholder Materials"),
    supplier(3, "Sample Dental Supply", { Note: "Orders before 3 PM" }),
  ];
  const passwords = new Map([[1, "made-up-password"]]);
  const supplies = [
    supply(11, 3, 8701, "SD-1040", "Sample cartridges, box of 50", 42.5, 6, { OrderQty: 4 }),
    supply(12, 3, 8701, "SD-1052", "Short needles, box of 100", 11.9, 4),
    supply(21, 1, 8702, "EX-2201", "Gloves, medium, box of 200", 13.25, 20, { OrderQty: 13 }),
    supply(22, 1, 8702, "EX-2230", "Masks, box of 50", 9.8, 15),
    supply(23, 1, 8702, "EX-2299", "Old bibs", 5, 0, { IsHidden: true }),
    supply(31, 2, 8703, "PM-402", "Composite A2, 10 capsules", 64, 8, { OrderQty: 5 }),
    supply(32, 2, 8703, "PM-450", "Bonding agent, 5 ml", 89.5, 2),
    supply(41, 2, 8704, "PM-900", "Sample implant 4 x 10", 310, 2),
  ];
  const ofSupply = new Map([
    [11, settings(2)],
    [21, settings(8)],
    [31, settings(3, true)],
    [41, settings(1, true, true)],
  ]);
  const lots = [
    { SupplyLotNum: 1, SupplyNum: 31, LotNumber: "A100", DateExpiry: day(200), QtyOnHand: 0 },
    { SupplyLotNum: 2, SupplyNum: 31, LotNumber: "A101", DateExpiry: day(400), QtyOnHand: 0 },
    { SupplyLotNum: 3, SupplyNum: 41, LotNumber: "IMP-7", DateExpiry: day(700), QtyOnHand: 0 },
  ];
  const ledger = [];
  let next = 100;
  const number = () => {
    next += 1;
    return next;
  };
  const movement = (SupplyNum, SupplyLotNum, LedgerType, Quantity, more) => {
    ledger.push({
      SupplyLedgerNum: number(),
      SupplyNum,
      SupplyLotNum,
      LedgerType,
      Quantity,
      UnitCost: 0,
      ProcNum: null,
      PatNum: null,
      SupplyOrderItemNum: null,
      UserNum: 1,
      DateTimeEntry: now(),
      Reason: "",
      UserName: "Fran Dummy",
      Patient: null,
      Order: null,
      ...more,
    });
    const sum = (rows) => round(rows.reduce((all, one) => all + one.Quantity, 0));
    supplies.find((one) => one.SupplyNum === SupplyNum).LevelOnHand = sum(
      ledger.filter((one) => one.SupplyNum === SupplyNum),
    );
    const lot = lots.find((one) => one.SupplyLotNum === SupplyLotNum);
    if (lot) lot.QtyOnHand = sum(ledger.filter((one) => one.SupplyLotNum === SupplyLotNum));
  };
  const opening = { LedgerType: "Opening", DateTimeEntry: null, UserNum: null, UserName: null };
  for (const [SupplyNum, lot, quantity] of [
    [11, null, 2],
    [12, null, 5],
    [21, null, 7],
    [22, null, 18],
    [31, 1, 1],
    [31, 2, 2],
    [32, null, 1],
    [41, 3, 1],
    [41, null, 1],
  ])
    movement(SupplyNum, lot, "Opening", quantity, opening);

  const order = (SupplyOrderNum, SupplierNum, DatePlaced, DateReceived, more) => ({
    SupplyOrderNum,
    SupplierNum,
    DatePlaced,
    DateReceived,
    Note: "",
    AmountTotal: 0,
    ShippingCharge: 0,
    UserNum: DatePlaced ? 1 : null,
    ...more,
  });
  const orders = [
    order(51, 3, day(-20), day(-15), { ShippingCharge: 12 }),
    order(52, 2, day(-4), null),
    order(53, 1, null, null, { Note: "With the next delivery" }),
  ];
  const item = (SupplyOrderItemNum, SupplyOrderNum, SupplyNum, Qty, Price, DateReceived = null) => ({
    SupplyOrderItemNum,
    SupplyOrderNum,
    SupplyNum,
    Qty,
    Price,
    DateReceived,
  });
  const items = [
    item(61, 51, 12, 2, 11.9, day(-15)),
    item(62, 52, 31, 5, 64),
    item(63, 52, 32, 1, 89.5),
    item(64, 53, 21, 10, 13.25),
  ];
  const total = (SupplyOrderNum) => {
    const own = items.filter((one) => one.SupplyOrderNum === SupplyOrderNum);
    orders.find((one) => one.SupplyOrderNum === SupplyOrderNum).AmountTotal = round(
      own.reduce((sum, one) => sum + one.Qty * one.Price, 0),
    );
  };
  for (const one of orders) total(one.SupplyOrderNum);
  const needed = [
    { SupplyNeededNum: 1, Description: "Medium gloves, last two boxes", DateAdded: day(-1) },
    { SupplyNeededNum: 2, Description: "Coffee for the waiting room", DateAdded: today },
  ];
  let count = { SupplyCountNum: 71, CountStatus: "Open", UserNum: 1, DateTimeEntry: now(), Reason: "" };
  let lines = [
    { SupplyCountLineNum: 81, SupplyNum: 12, SupplyLotNum: null, LotNumber: "", QtyProgram: 5, QtyCounted: 4 },
  ];
  const pending = [
    { ProcNum: 4001, FName: "Carla", LName: "Model", PatNum: 440, ToothNum: "30", Code: 1 },
    { ProcNum: 4002, FName: "Ines", LName: "Demo", PatNum: 912, ToothNum: "14", Code: 2 },
  ];
  const equipment = [
    ["Steam sterilizer", "ST-5520", "22", "2022-03-28", null, 7480, 4100, "Sterilization", "In use"],
    ["Curing light", "CL-7731", "24", "2024-02-06", null, 1240, 800, "Op 1", "In use"],
    ["Old chair", "CH-0001", "08", "2008-05-12", "2024-06-30", 5200, 0, "", "Sold"],
  ].map(([Description, SerialNumber, ModelYear, DatePurchased, DateSold, cost, value, Location, Status], index) => ({
    EquipmentNum: 91 + index,
    Description,
    SerialNumber,
    ModelYear,
    DatePurchased,
    DateSold,
    PurchaseCost: cost,
    MarketValue: value,
    Location,
    Status,
    DateEntry: DatePurchased,
  }));

  const etagOf = (one) =>
    `"${[...JSON.stringify(one)].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) >>> 0, 7)}"`;
  const withTag = (one) => ({ ...one, ETag: etagOf(one) });
  /** What `If-Match` is compared with; the stock is another thing than the supply. */
  const plain = (one) => ({ ...one, LevelOnHand: 0, Settings: ofSupply.get(one.SupplyNum) });
  const shown = (one) => ({ ...one, ETag: etagOf(plain(one)), Settings: ofSupply.get(one.SupplyNum) ?? null });
  const found = (list, key, wanted, ifMatch, tag = etagOf) => {
    const one = list.find((row) => row[key] === wanted);
    if (!one) throw refuse(404, "not_found", "It is gone");
    if (ifMatch !== undefined && ifMatch !== tag(one)) throw refuse(412, "etag_mismatch", "It was changed meanwhile");
    return one;
  };
  const tell = (Type, Key = 0) => change({ Type, Key });
  const numbersIn = (given) => (given ? String(given).split(",").map(Number) : null);
  const place = (one) => categories.findIndex((other) => other.DefNum === one.Category) * 10_000 + one.ItemOrder;
  const inOrder = () => [...supplies].sort((one, other) => place(one) - place(other));
  const page = (Items) => ({ Items, Count: Items.length, Next: null });
  const list = (Items) => ({ Items, Next: null, ServerDateTime: now() });
  const limited = (Items, Limit) => ({ ...page(Items), Items: String(Limit) === "0" ? [] : Items });
  const take = (rows, one) => void rows.splice(rows.indexOf(one), 1);

  function whole(SupplyOrderNum) {
    const one = found(orders, "SupplyOrderNum", SupplyOrderNum);
    return {
      Supplier: suppliers.find((other) => other.SupplierNum === one.SupplierNum) ?? null,
      Order: withTag(one),
      Items: items
        .filter((other) => other.SupplyOrderNum === SupplyOrderNum)
        .map((other) => ({
          Item: withTag(other),
          Supply: supplies.find((each) => each.SupplyNum === other.SupplyNum) ?? null,
          IsShownOnOrder: true,
          IsLotTracked: ofSupply.get(other.SupplyNum)?.IsLotTracked ?? false,
          QuantityReceived: round(
            ledger
              .filter((each) => each.SupplyOrderItemNum === other.SupplyOrderItemNum)
              .reduce((sum, each) => sum + each.Quantity, 0),
          ),
        })),
    };
  }
  const lotOf = (SupplyNum, LotNumber, DateExpiry) => {
    if (!LotNumber) return null;
    const same = (one) => one.SupplyNum === SupplyNum && one.LotNumber.toLowerCase() === LotNumber.toLowerCase();
    const known = lots.find(same);
    if (known) return known.SupplyLotNum;
    lots.push({ SupplyLotNum: number(), SupplyNum, LotNumber, DateExpiry: DateExpiry ?? null, QtyOnHand: 0 });
    return lots.at(-1).SupplyLotNum;
  };
  const question = (code, text) =>
    refuse(409, "question", "A question", {
      question: {
        code,
        text,
        choices: [
          { value: "Yes", label: "Yes" },
          { value: "No", label: "No" },
        ],
      },
    });
  const answered = (Answers, code, text) => {
    if (Answers?.[code] === "No") throw refuse(409, "cancelled", "Canceled");
    if (Answers?.[code] !== "Yes") throw question(code, text);
  };

  function receive({ Lines, Answers }) {
    const more = Lines.some(({ SupplyOrderItemNum, Quantity }) => {
      const { SupplyOrderNum, Qty } = found(items, "SupplyOrderItemNum", SupplyOrderItemNum);
      const line = whole(SupplyOrderNum).Items.find((one) => one.Item.SupplyOrderItemNum === SupplyOrderItemNum);
      return line.QuantityReceived + Quantity > Qty;
    });
    if (more) answered(Answers, "more_than_ordered", "More than was ordered. Receive anyway?");
    for (const { SupplyOrderItemNum, Quantity, LotNumber, DateExpiry } of Lines) {
      const of = found(items, "SupplyOrderItemNum", SupplyOrderItemNum);
      const placed = found(orders, "SupplyOrderNum", of.SupplyOrderNum);
      movement(of.SupplyNum, lotOf(of.SupplyNum, LotNumber, DateExpiry), "Receive", Quantity, {
        SupplyOrderItemNum,
        Order: { SupplyOrderNum: placed.SupplyOrderNum, DatePlaced: placed.DatePlaced },
      });
      const line = whole(of.SupplyOrderNum).Items.find((one) => one.Item.SupplyOrderItemNum === SupplyOrderItemNum);
      if (line.QuantityReceived >= of.Qty) of.DateReceived = today;
      const own = items.filter((one) => one.SupplyOrderNum === of.SupplyOrderNum);
      if (own.every((one) => one.DateReceived)) placed.DateReceived = today;
    }
    tell("supplyledger.created");
    tell("supplyorder.updated");
    return list([]);
  }

  const openCount = ({ Parts, SupplyNums }) => {
    const wanted = [...new Set([...lines.map((one) => one.SupplyNum), ...(numbersIn(SupplyNums) ?? [])])];
    const rowsOf = (SupplyNum) => {
      const own = ledger.filter((one) => one.SupplyNum === SupplyNum);
      const without = round(own.filter((one) => !one.SupplyLotNum).reduce((sum, one) => sum + one.Quantity, 0));
      const withLot = lots.filter((one) => one.SupplyNum === SupplyNum && one.QtyOnHand !== 0);
      const plainRow = { SupplyLotNum: null, LotNumber: "", DateExpiry: null, QtyProgram: without };
      return [
        ...withLot.map(({ SupplyLotNum, LotNumber, DateExpiry, QtyOnHand }) => ({
          SupplyLotNum,
          LotNumber,
          DateExpiry,
          QtyProgram: QtyOnHand,
        })),
        ...(without !== 0 || withLot.length === 0 ? [plainRow] : []),
      ];
    };
    return {
      Count: count,
      UserName: count && "Fran Dummy",
      CountLines: lines.length,
      IsPostStopped: count?.CountStatus === "Posting",
      Lines: Parts ? lines.map((one) => ({ DateExpiry: null, ...one })) : null,
      Supplies: Parts
        ? supplies
            .filter((one) => wanted.includes(one.SupplyNum))
            .map((one) => ({ Supply: one, Rows: rowsOf(one.SupplyNum) }))
        : null,
    };
  };
  function saveLine({ SupplyCountNum, SupplyNum, SupplyLotNum = null, LotNumber = "", QtyCounted, IsAdded }) {
    if (SupplyCountNum && SupplyCountNum !== count?.SupplyCountNum)
      throw refuse(409, "count_not_open", "This stock count is not open any more.");
    count ??= { SupplyCountNum: number(), CountStatus: "Open", UserNum: 1, DateTimeEntry: now(), Reason: "" };
    const lot = lots.find((one) => one.SupplyLotNum === SupplyLotNum);
    const name = lot?.LotNumber ?? LotNumber;
    let line = lines.find((one) => one.SupplyNum === SupplyNum && one.LotNumber === name);
    if (!line) {
      const { Rows } = openCount({ Parts: "Lines", SupplyNums: SupplyNum }).Supplies.find(
        ({ Supply }) => Supply.SupplyNum === SupplyNum,
      );
      const QtyProgram = Rows.find((one) => one.LotNumber === name)?.QtyProgram ?? 0;
      line = { SupplyCountLineNum: number(), SupplyNum, SupplyLotNum, LotNumber: name, QtyProgram, QtyCounted: 0 };
      lines.push(line);
    }
    line.QtyCounted = IsAdded ? line.QtyCounted + QtyCounted : QtyCounted;
    tell("supplycountline.updated", line.SupplyCountLineNum);
    return line;
  }
  function post({ Reason }) {
    if (!Reason) throw refuse(422, "reason_required", "A reason is required.");
    const differing = lines.filter((one) => one.QtyCounted !== one.QtyProgram);
    for (const one of differing)
      movement(
        one.SupplyNum,
        one.SupplyLotNum ?? lotOf(one.SupplyNum, one.LotNumber, null),
        "CountAdjust",
        round(one.QtyCounted - one.QtyProgram),
        { Reason },
      );
    const closed = { ...count, CountStatus: "Posted", Reason, LinesAdjusted: differing.length };
    count = null;
    lines = [];
    tell("supplycount.updated");
    return closed;
  }

  const codes = {
    1: { ProcCode: "EX001", AbbrDesc: "Filling", Descript: "Sample filling", uses: [[31, 1]] },
    2: { ProcCode: "EX020", AbbrDesc: "Implant", Descript: "Sample implant", uses: [[41, 1]] },
  };
  const materials = (wanted) => {
    const Procs = pending
      .filter((one) => wanted.includes(one.ProcNum))
      .map((one) => ({
        ProcNum: one.ProcNum,
        PatNum: one.PatNum,
        ProcDate: today,
        ProcStatus: "C",
        ToothNum: one.ToothNum,
        CodeNum: one.Code,
        ProcCode: codes[one.Code].ProcCode,
        AbbrDesc: codes[one.Code].AbbrDesc,
        IsAwaiting: true,
        Held: [],
        Defaults: codes[one.Code].uses.map(([SupplyNum, Quantity]) => {
          const isImplant = ofSupply.get(SupplyNum)?.IsImplant;
          return { SupplyNum, SupplyLotNum: isImplant ? 3 : null, Lot: isImplant ? null : "Auto", Quantity };
        }),
      }));
    const used = Procs.flatMap((one) => one.Defaults.map(({ SupplyNum }) => SupplyNum));
    return {
      Procs,
      Supplies: supplies.filter((one) => used.includes(one.SupplyNum)).map(shown),
      Lots: lots.filter((one) => used.includes(one.SupplyNum)),
      Covers: { PatNums: Procs.map((one) => one.PatNum) },
    };
  };
  function confirm({ ProcNums, Lines, Answers }) {
    const short = Lines.some(({ SupplyLotNum, Quantity }) => {
      const lot = lots.find((one) => one.SupplyLotNum === SupplyLotNum);
      return lot && lot.QtyOnHand < Quantity;
    });
    if (short) answered(Answers, "lot_short", "These lots hold less than is taken from them. Deduct anyway?");
    const from = ledger.length;
    for (const { ProcNum, SupplyNum, SupplyLotNum, LotNumber, DateExpiry, Lot, Quantity } of Lines) {
      const first = Lot === "Auto" ? lots.find((one) => one.SupplyNum === SupplyNum && one.QtyOnHand > 0) : null;
      const of = SupplyLotNum ?? first?.SupplyLotNum ?? lotOf(SupplyNum, LotNumber, DateExpiry);
      const { LName, FName, PatNum } = pending.find((one) => one.ProcNum === ProcNum);
      movement(SupplyNum, of, "Use", -Quantity, {
        ProcNum,
        PatNum,
        Patient: { LName, FName, Preferred: "", MiddleI: "" },
      });
    }
    for (const ProcNum of ProcNums) take(pending, found(pending, "ProcNum", ProcNum));
    tell("supplyprocpending.deleted");
    tell("supply.updated");
    return { ...list(ledger.slice(from)), ProcNumsSkipped: [] };
  }

  return {
    supplies,
    orders,
    items,
    ledger,
    lots,
    pending,
    equipment,
    suppliers,
    needed,
    counting: () => ({ count, lines }),
    lists: {
      Defs: categories,
      ForkSettings: [{ SettingKey: "InventoryTrackingEnabled", SettingValue: isTracking ? "1" : "0" }],
    },
    routes: {
      "GET /supplies/Shown": ({ given: { SupplierNums, Categories, IncludeHidden, Search, Parts, Limit } }) => {
        const [by, of] = [numbersIn(SupplierNums), numbersIn(Categories)];
        const text = (Search ?? "").toLowerCase();
        const rows = inOrder().filter(
          (one) =>
            (!by || by.includes(one.SupplierNum)) &&
            (!of || of.includes(one.Category)) &&
            (String(IncludeHidden) === "true" || !one.IsHidden) &&
            `${one.Descript} ${one.CatalogNumber} ${one.BarCodeOrID}`.toLowerCase().includes(text),
        );
        return { ...limited(rows.map(shown), Limit), ...(Parts && { Suppliers: suppliers }) };
      },
      "GET /supplies": ({ given: { Scan } }) => {
        const by = (field) => supplies.filter((one) => one[field] === Scan);
        return list(by("BarCodeOrID").length > 0 ? by("BarCodeOrID") : by("CatalogNumber"));
      },
      "GET /supplies/{}/Stock": ({ nums: [SupplyNum], given: { Limit } }) => {
        const own = ledger.filter((one) => one.SupplyNum === SupplyNum);
        return {
          Supply: shown(found(supplies, "SupplyNum", SupplyNum)),
          QtyWithoutLot: round(own.filter((one) => !one.SupplyLotNum).reduce((sum, one) => sum + one.Quantity, 0)),
          Lots: lots.filter((one) => one.SupplyNum === SupplyNum).map(withTag),
          ...limited(own, Limit),
          Offset: 0,
          Covers: { PatNums: [] },
        };
      },
      "POST /supplies/Save": ({ body: { SupplyNum, LevelOnHand, Settings, InsertBefore, ...fields }, ifMatch }) => {
        const tag = (one) => etagOf(plain(one));
        let one = SupplyNum && found(supplies, "SupplyNum", SupplyNum, ifMatch, tag);
        if (one && LevelOnHand !== undefined && isTracking)
          throw refuse(409, "tracking_on", "Stock changes by counts and adjustments while it is tracked.");
        if (!one) {
          one = supply(number(), fields.SupplierNum, fields.Category, "", "", 0, 0);
          const before = supplies.find((other) => other.SupplyNum === InsertBefore);
          if (before) one.ItemOrder = before.ItemOrder - 0.5;
          supplies.push(one);
        }
        Object.assign(one, fields);
        if (Settings) ofSupply.set(one.SupplyNum, { ...settings(0), ...ofSupply.get(one.SupplyNum), ...Settings });
        if (LevelOnHand !== undefined && LevelOnHand !== one.LevelOnHand)
          movement(one.SupplyNum, null, SupplyNum ? "Adjust" : "Opening", round(LevelOnHand - one.LevelOnHand));
        tell("supply.updated", one.SupplyNum);
        return { Supply: one, Settings: ofSupply.get(one.SupplyNum) ?? null };
      },
      "PUT /supplies/{}": ({ nums: [SupplyNum], body, ifMatch }) => {
        const one = found(supplies, "SupplyNum", SupplyNum, ifMatch, (other) => etagOf(plain(other)));
        tell("supply.updated", SupplyNum);
        return Object.assign(one, body);
      },
      "DELETE /supplies/{}": ({ nums: [SupplyNum], ifMatch }) => {
        const one = found(supplies, "SupplyNum", SupplyNum, ifMatch, (other) => etagOf(plain(other)));
        if (items.some((other) => other.SupplyNum === SupplyNum))
          throw refuse(409, "in_use", "Supply is already in use on an order. Not allowed to delete.");
        take(supplies, one);
        tell("supply.deleted", SupplyNum);
        return null;
      },
      "POST /supplies/Move": ({ body: { SupplyNums, Direction, SupplyNumPast } }) => {
        const past = found(supplies, "SupplyNum", SupplyNumPast);
        const step = Direction === "Up" ? -0.5 : 0.5;
        SupplyNums.forEach((wanted, index) => {
          found(supplies, "SupplyNum", wanted).ItemOrder = past.ItemOrder + step + index / 100;
        });
        inOrder().forEach((one, index) => {
          one.ItemOrder = index;
        });
        tell("supply.updated");
        return null;
      },
      "POST /supplies/{}/Adjust": ({ nums: [SupplyNum], body: { SupplyLotNum = null, Quantity, Reason } }) => {
        movement(SupplyNum, SupplyLotNum, "Adjust", Quantity, { Reason });
        tell("supply.updated", SupplyNum);
        return found(supplies, "SupplyNum", SupplyNum);
      },
      "POST /supplies/{}/SetOnHand": ({ nums: [SupplyNum], body: { LevelOnHand } }) => {
        const one = found(supplies, "SupplyNum", SupplyNum);
        movement(SupplyNum, null, "Adjust", round(LevelOnHand - one.LevelOnHand), { Reason: "On hand edited" });
        tell("supply.updated", SupplyNum);
        return one;
      },
      "POST /supplies/RepairStock": () => ({ ProcNums: [], CountAwaiting: 0, CountSupplies: 0, CountLots: 0 }),
      "PUT /supplylots/{}": ({ nums: [SupplyLotNum], body, ifMatch }) => {
        tell("supplylot.updated", SupplyLotNum);
        return Object.assign(found(lots, "SupplyLotNum", SupplyLotNum, ifMatch), body);
      },
      "POST /supplies/Receive": ({ body }) => receive(body),

      "GET /supplyneededs/Shown": () => page(needed.map(withTag)),
      "POST /supplyneededs": ({ body }) => {
        needed.push({ SupplyNeededNum: number(), ...body });
        tell("supplyneeded.created");
        return needed.at(-1);
      },
      "PUT /supplyneededs/{}": ({ nums: [wanted], body, ifMatch }) =>
        Object.assign(found(needed, "SupplyNeededNum", wanted, ifMatch), body),
      "DELETE /supplyneededs/{}": ({ nums: [wanted], ifMatch }) => {
        take(needed, found(needed, "SupplyNeededNum", wanted, ifMatch));
        return null;
      },

      "GET /suppliers/Shown": () => ({
        Items: suppliers.map((one) => ({ ...withTag(one), HasPassword: Boolean(passwords.get(one.SupplierNum)) })),
      }),
      "POST /suppliers": ({ body: { Password, ...fields } }) => {
        suppliers.push(supplier(number(), "", fields));
        if (Password) passwords.set(suppliers.at(-1).SupplierNum, Password);
        tell("supplier.created");
        return suppliers.at(-1);
      },
      "PUT /suppliers/{}": ({ nums: [wanted], body: { Password, ...fields }, ifMatch }) => {
        if (Password !== undefined) passwords.set(wanted, Password);
        tell("supplier.updated", wanted);
        return Object.assign(found(suppliers, "SupplierNum", wanted, ifMatch), fields);
      },
      "DELETE /suppliers/{}": ({ nums: [wanted], ifMatch }) => {
        const one = found(suppliers, "SupplierNum", wanted, ifMatch);
        if (supplies.some((other) => other.SupplierNum === wanted))
          throw refuse(409, "in_use", "Supplier is already in use on a supply. Not allowed to delete.");
        take(suppliers, one);
        return null;
      },
      "POST /suppliers/{}/ShowPassword": ({ nums: [wanted] }) => ({ Password: passwords.get(wanted) ?? "" }),

      "GET /supplyorders": ({ given: { SupplierNum, Received } }) =>
        list(
          orders.filter(
            (one) =>
              (!SupplierNum || one.SupplierNum === Number(SupplierNum)) &&
              (String(Received) !== "false" || !one.DateReceived),
          ),
        ),
      "GET /supplyorders/{}/Whole": ({ nums: [wanted] }) => whole(wanted),
      "POST /supplyorders": ({ body: { SupplierNum } }) => {
        if (orders.some((one) => one.SupplierNum === SupplierNum && !one.DatePlaced))
          throw refuse(409, "order_pending", "There is already an order pending for this supplier.");
        orders.push(order(number(), SupplierNum, null, null));
        tell("supplyorder.created");
        return orders.at(-1);
      },
      "POST /supplyorders/CreateMany": ({ body: { SupplyNums, FromOrderQty } }) => {
        const wanted = supplies.filter((one) => SupplyNums.includes(one.SupplyNum) && (!FromOrderQty || one.OrderQty));
        const made = [...new Set(wanted.map((one) => one.SupplierNum))].map((SupplierNum) => {
          const one = order(number(), SupplierNum, null, null, { UserNum: 1 });
          orders.push(one);
          for (const each of wanted.filter((other) => other.SupplierNum === SupplierNum)) {
            items.push(item(number(), one.SupplyOrderNum, each.SupplyNum, each.OrderQty, each.Price));
            if (FromOrderQty) each.OrderQty = 0;
          }
          total(one.SupplyOrderNum);
          return one;
        });
        tell("supplyorder.created");
        return { Items: made };
      },
      "POST /supplyorders/{}/AddItems": ({ nums: [wanted], body: { SupplyNums } }) => {
        for (const SupplyNum of SupplyNums) {
          if (items.some((one) => one.SupplyOrderNum === wanted && one.SupplyNum === SupplyNum)) continue;
          items.push(item(number(), wanted, SupplyNum, 1, found(supplies, "SupplyNum", SupplyNum).Price));
        }
        total(wanted);
        tell("supplyorder.updated", wanted);
        return found(orders, "SupplyOrderNum", wanted);
      },
      "PUT /supplyorders/{}": ({ nums: [wanted], body: { MarkItemsReceived, ...fields }, ifMatch }) => {
        const one = Object.assign(found(orders, "SupplyOrderNum", wanted, ifMatch), fields);
        for (const each of items)
          if (MarkItemsReceived && each.SupplyOrderNum === wanted) each.DateReceived ??= fields.DateReceived;
        tell("supplyorder.updated", wanted);
        return one;
      },
      "DELETE /supplyorders/{}": ({ nums: [wanted], ifMatch }) => {
        take(orders, found(orders, "SupplyOrderNum", wanted, ifMatch));
        tell("supplyorder.deleted", wanted);
        return null;
      },
      "PUT /supplyorderitems/{}": ({ nums: [wanted], body, ifMatch }) => {
        const one = Object.assign(found(items, "SupplyOrderItemNum", wanted, ifMatch), body);
        total(one.SupplyOrderNum);
        tell("supplyorderitem.updated", wanted);
        return one;
      },
      "DELETE /supplyorderitems/{}": ({ nums: [wanted], ifMatch }) => {
        const one = found(items, "SupplyOrderItemNum", wanted, ifMatch);
        take(items, one);
        total(one.SupplyOrderNum);
        return null;
      },

      "GET /supplycounts/Open": ({ given }) => openCount(given),
      "POST /supplycountlines/Save": ({ body }) => saveLine(body),
      "GET /supplycountlines/{}": ({ nums: [wanted] }) => found(lines, "SupplyCountLineNum", wanted),
      "DELETE /supplycountlines/{}": ({ nums: [wanted] }) => {
        take(lines, found(lines, "SupplyCountLineNum", wanted));
        tell("supplycountline.deleted", wanted);
        return null;
      },
      "POST /supplycounts/{}/Post": ({ body }) => post(body),
      "POST /supplycounts/{}/Resume": () => {
        count.CountStatus = "Open";
        return count;
      },
      "POST /supplycounts/{}/Discard": () => {
        const closed = { ...count, CountStatus: "Discarded" };
        count = null;
        lines = [];
        tell("supplycount.updated");
        return closed;
      },

      "GET /supplyprocpendings/Shown": ({ given: { Limit } }) =>
        limited(
          pending.map(({ Code, ...one }) => ({
            SupplyProcPendingNum: one.ProcNum,
            UserNum: 1,
            DateTimeEntry: now(),
            CodeNum: Code,
            ProcDate: today,
            Surf: "",
            ProcCode: codes[Code].ProcCode,
            Descript: codes[Code].Descript,
            ...one,
          })),
          Limit,
        ),
      "GET /supplyprocpendings/Materials": ({ given: { ProcNums } }) => materials(numbersIn(ProcNums)),
      "POST /supplyprocpendings/Confirm": ({ body }) => confirm(body),

      "GET /equipments": () => list(equipment),
      "GET /equipments/{}": ({ nums: [wanted] }) => found(equipment, "EquipmentNum", wanted),
      "POST /equipments": ({ body }) => {
        equipment.push({ EquipmentNum: number(), DateEntry: today, ...body });
        return equipment.at(-1);
      },
      "PUT /equipments/{}": ({ nums: [wanted], body, ifMatch }) =>
        Object.assign(found(equipment, "EquipmentNum", wanted, ifMatch), body),
      "DELETE /equipments/{}": ({ nums: [wanted], ifMatch }) => {
        take(equipment, found(equipment, "EquipmentNum", wanted, ifMatch));
        return null;
      },
    },
    /** The version of what these two reads answer alone. */
    etagFor: (name, body) => (/^GET \/(equipments|supplycountlines)\/\d+$/.test(name) ? etagOf(body) : undefined),
  };
}
