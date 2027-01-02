// SPDX-License-Identifier: AGPL-3.0-or-later
// Saved cards that are due, and what was charged before: made up. No card of these exists.
import { before } from "./claims.mjs";

/** `start` makes a run of the kind given, as charges.mjs does. */
export function recurringAnswers(today, Refusal, start) {
  const name = (LName, FName) => ({ LName, FName, MiddleI: "", Preferred: "" });
  const due = (CreditCardNum, PatNum, LName, FName, FamBal, PayPlanDue, RepeatAmt, CardLast4, more = {}) => ({
    CreditCardNum,
    PatNum,
    PatientName: name(LName, FName),
    Guarantor: PatNum,
    ClinicNum: 0,
    PayPlanNum: 0,
    FamBal,
    PayPlanDue,
    TotalDue: FamBal + PayPlanDue,
    RepeatAmt,
    ChargeAmt: Math.min(RepeatAmt, FamBal + PayPlanDue),
    CanChargeWhenNoBal: false,
    ChargeDate: today,
    DateLastCharged: before(today, 30),
    CardLast4,
    IsAch: false,
    IsRecurringActive: true,
    ProgramNum: 72,
    ProcessorUsable: true,
    InDoubtRecurringChargeNum: null,
    ...more,
  });
  let cards = [
    due(501, 911, "Demo", "Jay", 212.4, 145, 145, "0042"),
    due(502, 667, "Dummy", "Paul", 130, 0, 32, "0042"),
    due(503, 821, "Example", "Eva", 1200, 100, 100, "0017"),
    due(504, 663, "Mock", "Hugo", 75.5, 0, 32, "0017", { InDoubtRecurringChargeNum: 61 }),
    due(505, 440, "Model", "Carla", 155, 145, 145, "0017"),
    due(506, 105, "Pattern", "Dan", 88, 0, 32, "0017", { ChargeDate: before(today, 2) }),
    due(507, 669, "Sketch", "Rita", 120, 0, 32, "0017", { ProcessorUsable: false }),
    due(508, 533, "Test", "Gina", 64, 145, 145, "0017", { IsRecurringActive: false }),
  ];
  const past = (RecurringChargeNum, PatNum, LName, FName, ChargeStatus, ChargeAmt, more = {}) => ({
    RecurringChargeNum,
    CreditCardNum: 500 + RecurringChargeNum,
    PatNum,
    PatientName: name(LName, FName),
    ClinicNum: 0,
    DateTimeCharge: `${before(today, 30)}T09:04:00-08:00`,
    ChargeStatus,
    InDoubt: false,
    UserNum: null,
    FamBal: ChargeAmt * 2,
    PayPlanDue: 0,
    TotalDue: ChargeAmt * 2,
    RepeatAmt: ChargeAmt,
    ChargeAmt,
    PayNum: ChargeStatus === "ChargeSuccessful" ? 300 + RecurringChargeNum : null,
    PaymentExists: ChargeStatus === "ChargeSuccessful",
    ErrorMsg: "",
    ...more,
  });
  let history = [
    past(11, 911, "Demo", "Jay", "ChargeSuccessful", 145),
    past(12, 662, "Draft", "Lena", "ChargeDeclined", 32, { ErrorMsg: "Declined: the card has expired" }),
    past(13, 667, "Dummy", "Paul", "ChargeSuccessful", 32),
    past(14, 663, "Mock", "Hugo", "ChargeFailed", 32, { InDoubt: true }),
    past(15, 440, "Model", "Carla", "NotYetCharged", 145, { UserNum: 1 }),
  ];
  const clock = `${today}T09:08:00-08:00`;
  return Object.entries({
    "GET /workflow/billingcharges/DueRecurringCharges": () => ({
      Items: cards,
      Covers: { PatNums: cards.map(({ PatNum }) => PatNum) },
      Next: null,
      ServerDateTime: clock,
    }),
    "POST /workflow/billingcharges/RecurringCharges": ({ body }) => {
      const going = cards.filter(({ CreditCardNum }) => body.CreditCardNums.includes(CreditCardNum));
      cards = cards.filter((one) => !going.includes(one));
      return start("RecurringCharges", {
        Total: going.length,
        Done: going.length,
        Charged: going.length,
        AmountCharged: going.reduce((sum, { ChargeAmt }) => sum + ChargeAmt, 0),
      });
    },
    "POST /workflow/billingcharges/recurringcharges/{}/Resolve": ({ nums, body }) => {
      const found = cards.find((one) => one.InDoubtRecurringChargeNum === nums[0]);
      if (body.Outcome === "Charged") cards = cards.filter((one) => one !== found);
      else cards = cards.map((one) => (one === found ? { ...one, InDoubtRecurringChargeNum: null } : one));
      history = history.map((one) => (one.PatNum === found?.PatNum ? { ...one, InDoubt: false } : one));
      return {
        RecurringChargeNum: nums[0],
        CreditCardNum: found?.CreditCardNum ?? 0,
        PatNum: found?.PatNum ?? 0,
        Reference: `RC${nums[0]}-1`,
        ChargeStatus: body.Outcome === "Charged" ? "ChargeSuccessful" : "ChargeFailed",
      };
    },
    "GET /workflow/billingcharges/RecurringChargeHistory": ({ query }) => {
      const wanted = query.getAll("Statuses").flatMap((one) => one.split(","));
      const Items = history.filter(({ ChargeStatus }) => wanted.length === 0 || wanted.includes(ChargeStatus));
      return { Items, Count: Items.length, Offset: 0, Next: null, ServerDateTime: clock, Covers: { PatNums: [] } };
    },
    "POST /workflow/billingcharges/recurringcharges/{}/DeletePending": ({ nums }) => {
      if (!history.some((one) => one.RecurringChargeNum === nums[0]))
        throw new Refusal(409, "not_pending", "This recurring charge is no longer pending");
      history = history.filter((one) => one.RecurringChargeNum !== nums[0]);
    },
  });
}
