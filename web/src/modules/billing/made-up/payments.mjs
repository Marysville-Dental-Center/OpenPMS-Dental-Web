// SPDX-License-Identifier: AGPL-3.0-or-later
// Insurance payments with their claims: made up. Number 88 is the one that the pages show; one of its claims is still missing.
import { before } from "./claims.mjs";

const cents = (amount) => Math.round(amount * 100) / 100;

export function paymentAnswers(today, Refusal) {
  const payment = (ClaimPaymentNum, back, PayType, CheckAmt, CarrierName, more = {}) => ({
    ClaimPaymentNum,
    CheckDate: before(today, back),
    DateIssued: before(today, back + 2),
    CheckAmt,
    CheckNum: `${20400 + ClaimPaymentNum}`,
    BankBranch: "",
    CarrierName,
    Note: "",
    ClinicNum: null,
    DepositNum: null,
    IsPartial: false,
    PayType,
    PayGroup: 611,
    HasEob: true,
    ...more,
  });
  let payments = [
    payment(80, 9, 602, 288, "Paper Plan Ltd.", { PayGroup: 612, HasEob: false }),
    payment(81, 8, 601, 1120.6, "Sample Insurance"),
    payment(82, 8, 603, 76, "Pattern Mutual"),
    payment(83, 7, 602, 318, "Example Dental", { PayGroup: 612 }),
    payment(84, 7, 602, 655.2, "Sample Insurance"),
    payment(85, 3, 601, 430, "Example Dental", { IsPartial: true, Note: "Sum is $40.00 short", HasEob: false }),
    payment(86, 2, 602, 1842.25, "Sample Insurance"),
    payment(87, 1, 602, 187.5, "Example Dental"),
    payment(88, 0, 601, 540, "Pattern Mutual", { IsPartial: true, Note: "One claim not attached yet" }),
  ];
  const claim = (ClaimNum, PatNum, PatName, back, ClaimStatus, FeeBilled, InsPayAmt) => ({
    ClaimNum,
    PatNum,
    PatName,
    CarrierName: "Pattern Mutual",
    DateService: before(today, back),
    ProvTreat: 21,
    ClinicNum: null,
    ClaimStatus,
    ClaimIdentifier: `D${ClaimNum}`,
    FeeBilled,
    InsPayAmt,
  });
  const claims = [
    claim(48771, 2010, "Mock, Hugo", 16, "R", 240, 152),
    claim(48772, 2011, "Draft, Lena", 16, "R", 180, 140),
    claim(48773, 2012, "Trial, Nora", 15, "R", 310, 168),
    claim(48774, 440, "Model, Carla", 15, "R", 95, 80),
    claim(48775, 2013, "Blank, Otto", 14, "S", 260, 0),
    claim(48776, 821, "Example, Eva", 14, "S", 180, 0),
    claim(48777, 655, "Test, Ben", 17, "S", 95, 0),
    claim(48778, 702, "Specimen, Finn", 21, "S", 120, 0),
  ];
  /** By the payment's number, in the order of the EOB. */
  const on = new Map([[88, [48771, 48772, 48773]]]);
  let version = 1;
  const named = (num) => claims.find(({ ClaimNum }) => ClaimNum === num);
  const find = (num) => {
    const one = payments.find(({ ClaimPaymentNum }) => ClaimPaymentNum === num);
    if (!one) throw new Refusal(404, "not_found", "The payment is gone");
    return one;
  };
  const save = (num, more) => {
    version += 1;
    payments = payments.map((one) => (one.ClaimPaymentNum === num ? { ...one, ...more } : one));
    return find(num);
  };
  const edit = (num, query) => {
    const { HasEob, ...ClaimPayment } = find(num);
    const Claims = (on.get(num) ?? []).map((one, at) => ({ ...named(one), PaymentRow: at + 1 }));
    return {
      ClaimPaymentNum: num,
      ClaimPayment: { ...ClaimPayment, ETag: `"${version}"` },
      HasEob,
      Deposit: null,
      Claims,
      TotalAttached: cents(Claims.reduce((sum, one) => sum + one.InsPayAmt, 0)),
      Covers: { PatNums: Claims.map(({ PatNum }) => PatNum) },
      ...(query.get("Parts") && {
        SecondaryClaims: [{ PatNum: 440, PatName: "Model, Carla", ProcDate: before(today, 15) }],
      }),
    };
  };
  const attached = () => [...on.values()].flat();
  return {
    /** As an ERA makes one: partial, with the claims of it. */
    make: (amount, carrier) => {
      const num = 90 + payments.length;
      payments = [...payments, payment(num, 0, 601, amount, carrier, { IsPartial: true, HasEob: false })];
      on.set(num, []);
      return num;
    },
    answers: Object.entries({
      "GET /claimpayments/List": ({ query }) => ({
        Items: payments.filter(
          ({ CheckDate, PayGroup }) =>
            CheckDate >= (query.get("DateFrom") ?? "") &&
            CheckDate <= (query.get("DateTo") ?? "") &&
            (!query.get("PayGroup") || PayGroup === Number(query.get("PayGroup"))),
        ),
        ItemsNext: null,
      }),
      "GET /claimpayments/{}/Edit": ({ nums, query }) => edit(nums[0], query),
      "GET /claims/Outstanding": ({ query }) => ({
        Items: claims.filter(
          ({ ClaimNum, CarrierName }) =>
            !attached().includes(ClaimNum) &&
            CarrierName.toLowerCase().includes((query.get("CarrierName") ?? "").toLowerCase()),
        ),
        Covers: { PatNums: [] },
        ItemsNext: null,
      }),
      "POST /claimpayments/{}/Attach": ({ nums, body }) => {
        const good = body.ClaimNums.filter((num) => named(num)?.ClaimStatus === "R");
        on.set(nums[0], [...(on.get(nums[0]) ?? []), ...good]);
        return save(nums[0], {});
      },
      "POST /claimpayments/{}/Detach": ({ nums, body }) => {
        on.set(
          nums[0],
          (on.get(nums[0]) ?? []).filter((num) => !body.ClaimNums.includes(num)),
        );
        return save(nums[0], {});
      },
      "POST /claimpayments/{}/PaymentRows": ({ nums, body }) => {
        const rows = [...(on.get(nums[0]) ?? [])];
        for (const { ClaimNum, PaymentRow } of body.Rows) rows[PaymentRow - 1] = ClaimNum;
        on.set(nums[0], rows);
      },
      "POST /claimpayments/{}/FinalizeDates": () => undefined,
      "POST /claimpayments": ({ body }) => {
        const num = 90 + payments.length;
        const { AutoDeposit: _, ...fields } = body;
        payments = [...payments, { ...payment(num, 0, 601, 0, ""), HasEob: false, IsPartial: true, ...fields }];
        return find(num);
      },
      "PUT /claimpayments/{}": ({ nums, body }) => save(nums[0], body),
      "DELETE /claimpayments/{}": ({ nums }) => {
        payments = payments.filter(({ ClaimPaymentNum }) => ClaimPaymentNum !== nums[0]);
      },
      "POST /accountmodules/Aging": () => ({ Guarantors: [], Failed: [] }),
      "GET /eobattaches": () => ({
        Items: [{ EobAttachNum: 5, ClaimPaymentNum: 88, DateTCreated: `${today}T08:30:00-08:00`, FileName: "5.pdf" }],
        Next: null,
        ServerDateTime: `${today}T09:00:00-08:00`,
      }),
    }),
  };
}
