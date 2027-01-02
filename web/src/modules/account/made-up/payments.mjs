// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up answers for payments: those of the made-up accounts can be opened, changed, refunded and deleted, and new ones entered. All of it is
// invented and lasts as long as this runs. No card is known here, and none is charged.
const cents = (amount) => Math.round(amount * 100) / 100;
const sum = (amounts) => cents(amounts.reduce((all, one) => all + (one ?? 0), 0));
const prepayment = 1041;
/** Adjustments and payment plans ask at the same address as Income Transfer, which wants the whole family. */
export const isOfTransfer = (query) => query.get("Transfer") === "true" && query.get("Scope") === "Family";

/** `entries`: those of the accounts, which change with the payments. `plansOf`: a patient's payment plans, as the account has them. */
/** `plans`: how they stand (plans.mjs). `cardsOf`: the saved cards of a patient. `charges`: what the made-up card company is given to write an approved charge. */
export function paymentAnswers({ entries, patients, codes, plansOf, cardsOf, charges, plans, refuse, change }) {
  let last = 9700;
  /** Of payments that were written here. Of the others the entries say all. */
  const written = new Map();
  const versions = new Map();
  const tagOf = (number) => `"p${versions.get(number) ?? 1}"`;
  const day = () => new Date().toLocaleDateString("en-CA");
  const familyOf = (PatNum) => {
    const one = patients.find((other) => other.PatNum === PatNum);
    if (!one) throw refuse(404, "not_found", "No such patient");
    return patients.filter((other) => other.Guarantor === one.Guarantor);
  };
  const person = ({ PatNum, LName, FName, Guarantor, PatStatus }) => ({
    PatNum,
    LName,
    FName,
    MiddleI: "",
    Preferred: "",
    Guarantor,
    PriProv: 91,
    ClinicNum: null,
    PatStatus,
    IsInFamily: true,
    IsInSuperFamily: false,
    IsMerged: false,
  });

  const rowsOf = (PayNum) => entries.filter((one) => one.Payment?.PayNum === PayNum);
  function stored(number) {
    const PayNum = Number(number);
    const own = written.get(PayNum);
    if (own) return own;
    const rows = rowsOf(PayNum);
    const [first] = rows;
    if (!first) throw refuse(404, "not_found", "No such payment");
    const { PatNum, PayAmt, PayType = null, CheckNum = "", PayNote = "" } = first.Payment;
    return {
      Payment: {
        PayNum,
        PatNum,
        PayAmt,
        PayType,
        PayDate: first.Date,
        CheckNum,
        BankBranch: "",
        PayNote,
        DateEntry: first.Date,
        ClinicNum: null,
        PaymentSource: "None",
      },
      Splits: rows
        .filter((one) => one.Credit)
        .map((one, index) => ({
          SplitNum: PayNum * 10 + index,
          PayNum,
          PatNum: one.PatNum,
          SplitAmt: one.Credit,
          ProvNum: one.Payment.UnearnedType ? null : one.ProvNum,
          ClinicNum: null,
          ProcNum: one.ProcNums?.[0] ?? null,
          AdjNum: one.AdjNums?.[0] ?? null,
          PayPlanNum: one.Payment.PayPlanNum ?? null,
          PayPlanChargeNum: null,
          PayPlanDebitType: "Unknown",
          UnearnedType: one.Payment.UnearnedType ?? null,
          DatePay: one.Date,
        })),
    };
  }

  /** What the family owes, without the splits given. */
  function chargesOf(PatNum, Splits, query) {
    const numbers = familyOf(PatNum).map((one) => one.PatNum);
    const IsTransfer = query.get("Transfer") === "true";
    const ours = entries.filter((one) => numbers.includes(one.PatNum));
    const paidHere = (name, number) => sum(Splits.filter((one) => one[name] === number).map((one) => one.SplitAmt));
    const adjusted = (ProcNum) =>
      sum(
        ours
          .filter((one) => one.Adjustment && one.ProcNums?.includes(ProcNum))
          .map((one) => (one.Charge ?? 0) - (one.Credit ?? 0)),
      );
    const charge = (one, Left, more) => ({
      Date: one.Date,
      PatNum: one.PatNum,
      ProvNum: one.ProvNum,
      ClinicNum: null,
      AmountOriginal: one.Charge,
      AmountAvailable: Left,
      LeftAttached: Left,
      Left: IsTransfer ? null : Math.max(0, Left),
      Splits: [],
      OnPlans: [],
      ...more,
    });
    const Charges = ours.flatMap((one) => {
      if (one.Procedure) {
        const { ProcNum, CodeNum, ToothNum = "", Surf = "", Breakdown } = one.Procedure;
        const { InsPaid, InsEst, WriteOff, PatPaid } = Breakdown;
        const PatientPaid = cents(PatPaid - paidHere("ProcNum", ProcNum));
        const Adjusted = adjusted(ProcNum);
        const onPlan = ours.find((other) => other.Type === "PayPlanCredit" && other.ProcNums?.includes(ProcNum));
        const Left = cents(one.Charge - InsPaid - InsEst - WriteOff - PatientPaid + Adjusted - (onPlan?.Credit ?? 0));
        if (Left === 0) return [];
        const Descript = codes.find((other) => other.CodeNum === CodeNum)?.Descript ?? "";
        const figures = { Fee: one.Charge, Tax: 0, WriteOff, WriteOffEst: 0, InsPaid, InsEst, Adjusted, PatientPaid };
        const Procedure = { ProcStatus: "C", CodeNum, ToothNum, Surf, Descript, ...figures, IsOrthoLinked: false };
        return [charge(one, Left, { Type: "Procedure", ProcNum, Procedure })];
      }
      if (!one.Adjustment || one.ProcNums?.length || !one.Charge) return [];
      const { AdjNum, AdjType, PatPaid = 0 } = one.Adjustment;
      const Left = cents(one.Charge - PatPaid + paidHere("AdjNum", AdjNum));
      return Left === 0 ? [] : [charge(one, Left, { Type: "Adjustment", AdjNum, AdjType })];
    });
    const ofPlans = plans.charges(numbers, Splits).map(({ on, Owed, Left, number, ...one }) => ({
      ...charge({ Date: on, PatNum: one.PatNum, ProvNum: 91, Charge: Owed }, Left, { Type: "PayPlanCharge" }),
      ...one,
      PayPlanChargeNum: number,
      PlanPart: "Principal",
    }));
    const unearned = ours.filter((one) => one.Payment?.UnearnedType && !written.has(one.Payment.PayNum));
    const ahead = [
      ...unearned.map((one) => [one.PatNum, one.Credit, one.Date]),
      ...[...written.values()].flatMap((one) =>
        one.Splits.filter((split) => split.UnearnedType && numbers.includes(split.PatNum)).map((split) => [
          split.PatNum,
          split.SplitAmt,
          split.DatePay,
        ]),
      ),
    ];
    const Amount = cents(
      sum(ahead.map(([, amount]) => amount)) - sum(Splits.filter((one) => one.UnearnedType).map((one) => one.SplitAmt)),
    );
    const source = (PatNumOf, amount, day, index) => ({
      ...charge({ Date: day, PatNum: PatNumOf, ProvNum: null, Charge: -amount }, -amount, {}),
      Type: "PaySplit",
      SplitNum: 1 + index,
      UnearnedType: prepayment,
    });
    const moved = IsTransfer && movesOf(ahead, Charges).length > 0;
    return {
      PatNum,
      Scope: query.get("Scope") ?? "Family",
      IsTransfer,
      Charges: [...(IsTransfer ? ahead.map((one, index) => source(...one, index)) : ofPlans), ...Charges].toSorted(
        (one, other) => (one.Date < other.Date ? -1 : Number(one.Date > other.Date)),
      ),
      SettledLeftOut: 0,
      Credits: [],
      ClaimPaysAsTotal: [],
      Unearned: Amount ? [{ UnearnedType: prepayment, IsHidden: false, Amount }] : [],
      Problems: [],
      CanTransfer: IsTransfer ? moved : null,
      CanTransferFifo: IsTransfer ? moved : null,
      Patients: familyOf(PatNum).map(person),
      Covers: { PatNums: numbers },
    };
  }

  /** What is paid ahead goes onto what is open, the oldest first. */
  function movesOf(ahead, Charges) {
    const open = Charges.filter((one) => one.LeftAttached > 0)
      .map((one) => ({ one, left: one.LeftAttached }))
      .sort((one, other) => one.one.Date.localeCompare(other.one.Date));
    const Splits = [];
    const split = (PatNum, SplitAmt, more) =>
      Splits.push({
        SplitNum: 0,
        PatNum,
        SplitAmt: cents(SplitAmt),
        ProvNum: null,
        ClinicNum: null,
        PayPlanDebitType: "Unknown",
        ...more,
      });
    for (const [PatNum, amount] of ahead) {
      let rest = amount;
      for (const to of open) {
        const some = cents(Math.min(rest, to.left));
        if (some <= 0) continue;
        const { ProcNum = null, AdjNum = null, ProvNum } = to.one;
        split(PatNum, -some, { UnearnedType: prepayment });
        split(to.one.PatNum, some, { ProvNum, ProcNum, AdjNum });
        rest = cents(rest - some);
        to.left = cents(to.left - some);
      }
    }
    return Splits;
  }
  /** Payments of nothing, each of them a transfer. */
  const transfers = [];

  function windowOf(PatNum, payment, query) {
    const PayPlans = plansOf(PatNum).filter((one) => !one.IsClosed);
    const AccountCharges = chargesOf(PatNum, payment?.Splits ?? [], query);
    return {
      PatNum,
      Payment: payment?.Payment ?? null,
      WholeETag: payment ? tagOf(payment.Payment.PayNum) : null,
      Splits: payment?.Splits ?? [],
      CardTransactions: payment ? charges.of(payment.Payment.PayNum) : [],
      OnlineTransaction: null,
      RecurringChargeNum: null,
      Deposit: null,
      Accounting: null,
      Patients: AccountCharges.Patients,
      HasSuperFamily: false,
      PayPlans,
      CreditCards: cardsOf(PatNum),
      AccountCharges,
      Covers: AccountCharges.Covers,
    };
  }

  /** Puts the splits on what they pay, or with -1 takes them off again. */
  function put(Splits, sign) {
    for (const { ProcNum, AdjNum, SplitAmt } of Splits) {
      const work = ProcNum && entries.find((one) => one.Procedure?.ProcNum === ProcNum)?.Procedure.Breakdown;
      if (work) {
        work.PatPaid = cents(work.PatPaid + sign * SplitAmt);
        work.PatPortion = cents(work.PatPortion - sign * SplitAmt);
      }
      const adjustment = AdjNum && entries.find((one) => one.Adjustment?.AdjNum === AdjNum)?.Adjustment;
      if (adjustment) adjustment.PatPaid = cents((adjustment.PatPaid ?? 0) + sign * SplitAmt);
    }
  }
  function clear(PayNum) {
    put(stored(PayNum).Splits, -1);
    for (const one of rowsOf(PayNum)) entries.splice(entries.indexOf(one), 1);
    written.delete(PayNum);
  }
  function write(PayNum, Payment, splits) {
    const Splits = splits.map(({ IsEditAnyway, ...one }) => ({
      ...one,
      SplitNum: one.SplitNum || ++last,
      PayNum,
      DatePay: Payment.PayDate,
    }));
    written.set(PayNum, { Payment, Splits });
    versions.set(PayNum, ++last);
    put(Splits, 1);
    // The account has one row for all that one person gets of a kind.
    const rows = new Map();
    for (const one of Splits) {
      const key = `${one.PatNum} ${one.UnearnedType ?? ""} ${one.PayPlanNum ?? ""}`;
      const row = rows.get(key) ?? { splits: [], one };
      row.splits.push(one);
      rows.set(key, row);
    }
    const { PatNum, PayAmt, PayType, CheckNum, PayNote } = Payment;
    for (const { splits: of, one } of rows.values())
      entries.push({
        Type: "Payment",
        PatNum: one.PatNum,
        Date: Payment.PayDate,
        ProvNum: one.ProvNum ?? 91,
        Credit: sum(of.map((split) => split.SplitAmt)),
        ProcNums: of.flatMap((split) => split.ProcNum ?? []),
        AdjNums: of.flatMap((split) => split.AdjNum ?? []),
        Payment: {
          PayNum,
          PatNum,
          PayAmt,
          ...(PayType && { PayType }),
          ...(CheckNum && { CheckNum }),
          ...(PayNote && { PayNote }),
          ...(one.UnearnedType && { UnearnedType: one.UnearnedType }),
          ...(one.PayPlanNum && { PayPlanNum: one.PayPlanNum }),
        },
      });
    entries.sort((one, other) => one.Date.localeCompare(other.Date));
    return { Payment, Splits, LedgerSaveNum: last };
  }

  /** With the approval the server writes the payment; so does this. */
  charges.write = ({ PayNum: number, Splits, ...draft }, PayAmt) => {
    if (number) clear(number);
    const PayNum = number || ++last;
    const row = { ...draft, PayNum, PayAmt, DateEntry: day(), PaymentSource: "PayConnect" };
    return write(PayNum, row, Splits).Payment;
  };
  charges.back = (number, PayAmt) => {
    const { Payment, Splits } = stored(number);
    const back = Splits.map((one) => ({
      ...one,
      SplitNum: 0,
      SplitAmt: -cents((one.SplitAmt * PayAmt) / Payment.PayAmt),
    }));
    const PayNum = ++last;
    return write(PayNum, { ...Payment, PayNum, PayAmt: -PayAmt, PayDate: day(), DateEntry: day() }, back).Payment;
  };

  const needs = ({ user }, ...permissions) => {
    if (!permissions.some((one) => user.has.includes(one)))
      throw refuse(403, "permission_denied", "Not authorized", { Permissions: permissions });
  };
  const isSeen = ({ request }, number) => {
    if (request.headers["if-match"] !== tagOf(number))
      throw refuse(412, "precondition_failed", "Somebody else changed it");
  };
  const tell = (what, { PayNum, PatNum }) =>
    change({ Type: `payment.${what}`, Resource: "payments", Key: PayNum, PatNum });

  return [
    [/^GET \/api\/v1\/accountmodules\/(\d+)\/Charges$/, (_, query, number) => chargesOf(Number(number), [], query)],
    [
      /^GET \/api\/v1\/payments$/,
      (_, query) => {
        const numbers = (query.get("PatNums") ?? query.get("PatNum") ?? "").split(",").map(Number);
        const isTransfers = query.get("PayType") === "0";
        const all = isTransfers ? transfers : [...written.values()].map((one) => one.Payment);
        return {
          Items: all.filter((one) => numbers.includes(one.PatNum)),
          Next: null,
          ServerDateTime: new Date().toISOString(),
        };
      },
    ],
    [
      /^POST \/api\/v1\/payments\/IncomeTransfer$/,
      (session, { PatNum, PayPlanNum, DateAsOf = day(), Logic, PreviewOnly, Basis }) => {
        needs(session, "PaymentCreate");
        const none = { Payment: null, Splits: [], Warnings: [], Errors: [], Basis: "" };
        if (Logic === "ClaimReceived") return none;
        if (Logic === "PayPlan") {
          const { Splits, done } = plans.move(PayPlanNum);
          if (!PreviewOnly) done();
          return { ...none, Splits, Basis: "made-up" };
        }
        const { Charges } = chargesOf(PatNum, [], new URLSearchParams("Transfer=true"));
        const ahead = Charges.filter((one) => one.Type === "PaySplit").map((one) => [one.PatNum, -one.LeftAttached]);
        const Splits = movesOf(ahead, Charges);
        const now = `made-up ${Splits.map((one) => one.SplitAmt).join(" ")}`;
        if (PreviewOnly || Splits.length === 0) return { ...none, Splits, Basis: now };
        if (Basis && Basis !== now) throw refuse(409, "account_changed", "The account has changed since.");
        const PayNum = ++last;
        const row = { PayNum, PatNum, PayDate: DateAsOf, PayAmt: 0, PayType: 0, DateEntry: day(), ClinicNum: null };
        const made = write(
          PayNum,
          { ...row, PayNote: "", PaymentSource: "None", ProcessStatus: "OfficeProcessed" },
          Splits,
        );
        transfers.push(made.Payment);
        tell("created", made.Payment);
        return { ...none, Payment: made.Payment, Splits: made.Splits, Basis: now };
      },
    ],
    [/^GET \/api\/v1\/payments\/NewEdit$/, (_, query) => windowOf(Number(query.get("PatNum")), null, query)],
    [
      /^GET \/api\/v1\/payments\/(\d+)\/Edit$/,
      (_, query, number) => {
        const payment = stored(number);
        return windowOf(payment.Payment.PatNum, payment, query);
      },
    ],
    [
      /^POST \/api\/v1\/payments\/Save$/,
      (session, { PayNum: number, Splits, PreviewOnly, ...body }) => {
        const { Answers, IsFromCollections, PlanOverpayment, PlanOverpayments, ...row } = body;
        if (PreviewOnly) {
          const Payment = { ...row, PayNum: number ?? 0 };
          const PayPlans = plans.preview(Splits, number ? stored(number).Splits : []);
          return { Payment, Splits, LedgerSaveNum: 0, PayPlans };
        }
        if (sum(Splits.map((one) => one.SplitAmt)) !== cents(row.PayAmt))
          throw refuse(422, "splits_total", "Split totals must equal payment amount.");
        const before = number ? stored(number).Payment : { DateEntry: day(), PaymentSource: "None", ClinicNum: null };
        if (number) {
          needs(session, "PaymentEdit");
          isSeen(session, number);
          clear(number);
        } else needs(session, "PaymentCreate");
        const PayNum = number || ++last;
        const made = write(PayNum, { ...before, ...row, PayNum }, Splits);
        tell(number ? "updated" : "created", made.Payment);
        return made;
      },
    ],
    [
      /^POST \/api\/v1\/payments\/(\d+)\/Refund$/,
      (session, { Answers, PayAmt, ...row }, number) => {
        needs(session, "PaymentCreate");
        const { Payment, Splits } = stored(number);
        isSeen(session, Payment.PayNum);
        let rest = cents(PayAmt);
        const back = [];
        for (const one of Splits) {
          const amount = Math.min(rest, one.SplitAmt);
          if (amount <= 0) break;
          back.push({ ...one, SplitNum: 0, SplitAmt: -amount });
          rest = cents(rest - amount);
        }
        const PayNum = ++last;
        const made = write(PayNum, { ...Payment, ...row, PayAmt: -cents(PayAmt), PayNum, DateEntry: day() }, back);
        tell("created", made.Payment);
        return made.Payment;
      },
    ],
    [
      /^DELETE \/api\/v1\/payments\/(\d+)$/,
      (session, _, number) => {
        needs(session, "PaymentEdit");
        const { Payment } = stored(number);
        isSeen(session, Payment.PayNum);
        clear(Payment.PayNum);
        tell("deleted", Payment);
      },
    ],
  ];
}
