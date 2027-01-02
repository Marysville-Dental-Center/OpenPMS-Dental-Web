// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up answers for payment plans: those of the made-up accounts open, and new ones are made, changed, closed and deleted. All of it is
// invented and lasts as long as this runs. The charges are worked out simply, and not as a real server does it.
import { pass } from "../../../../dev/world.mjs";
import { isOfTransfer } from "./payments.mjs";

const cents = (amount) => Math.round(amount * 100) / 100;
const sum = (amounts) => cents(amounts.reduce((all, one) => all + (one ?? 0), 0));
const two = (number) => String(number).padStart(2, "0");

/** The day `count` periods after the first. */
function periodOf(first, count, frequency) {
  const [year, month, day] = first.split("-").map(Number);
  const days = { Weekly: 7, EveryOtherWeek: 14 }[frequency];
  if (days) {
    const at = new Date(Date.UTC(year, month - 1, day + days * count));
    return at.toISOString().slice(0, 10);
  }
  const months = month - 1 + count * (frequency === "Quarterly" ? 3 : 1);
  const last = new Date(Date.UTC(year, months + 1, 0)).getUTCDate();
  const at = new Date(Date.UTC(year, months, Math.min(day, last)));
  return `${at.getUTCFullYear()}-${two(at.getUTCMonth() + 1)}-${two(at.getUTCDate())}`;
}

/**
 * `plansOf`: the list of a patient's plans as the account has it, which changes with them. `all`: every such list. `shared`: what the payments ask
 * of the plans is put there.
 */
export function planAnswers({ entries, patients, codes, plansOf, all, shared, refuse, change }) {
  let last = 9800;
  const kept = new Map();
  const versions = new Map();
  const today = () => new Date().toLocaleDateString("en-CA");
  const tagOf = (number) => `"l${versions.get(number) ?? 1}"`;
  const figuresOf = (number) =>
    all()
      .flat()
      .find((one) => one.PayPlanNum === number);
  const moneyOf = (number) => entries.filter((one) => one.Payment?.PayPlanNum === number && one.Credit);

  function stored(text) {
    const number = Number(text);
    const figures = figuresOf(number);
    if (!figures) throw refuse(404, "not_found", "No such plan");
    const own = kept.get(number);
    if (own) return own;
    const charges = entries
      .filter((one) => one.PayPlan?.PayPlanNum === number && one.Type === "PayPlanCharge")
      .map((one) => ({
        PayPlanChargeNum: one.PayPlan.PayPlanChargeNum,
        ChargeDate: one.Date,
        Principal: one.Charge,
        Interest: 0,
        IsDownPayment: one.PayPlan.Note === "Down Payment",
      }));
    // One of an earlier year has those to come as well, and the last is smaller by an adjustment.
    if (figures.Type === "Patient" && !figures.IsClosed)
      for (const at of [0, 1, 2, 3, 4])
        charges.push({
          ...{
            PayPlanChargeNum: number * 10 + 5 + at,
            ChargeDate: periodOf(figures.Date, Math.min(at, 3) + 1, "Monthly"),
          },
          ...{ Principal: at === 4 ? -40 : 100, Interest: at === 4 ? 0 : 1.5, IsDownPayment: false },
        });
    const made = {
      plan: {
        PayPlanNum: number,
        PatNum: figures.PatNum,
        Guarantor: figures.Guarantor,
        PayPlanDate: figures.Date,
        DatePayPlanStart: charges.find((one) => !one.IsDownPayment)?.ChargeDate ?? figures.Date,
        DateInterestStart: null,
        APR: 0,
        PayAmt: number === 3501 ? 70 : 100,
        NumberOfPayments: 0,
        DownPayment: sum(charges.filter((one) => one.IsDownPayment).map((one) => one.Principal)),
        ChargeFrequency: "Monthly",
        DynamicPayPlanTPOption: "AwaitComplete",
        IsLocked: false,
        IsDynamic: figures.Type === "Dynamic",
        IsClosed: figures.IsClosed,
        Note: "",
        PlanCategory: figures.PlanCategory ?? null,
        SheetDefNum: null,
      },
      links: [
        {
          PayPlanLinkNum: number * 10,
          LinkType: "Procedure",
          FKey: number * 100,
          only: null,
          CodeNum: 502,
          ToothNum: "2",
          Amount: figures.Principal,
          Date: figures.Date,
          ProcStatus: "C",
        },
      ],
      charges,
      isSigned: number === 3501,
    };
    kept.set(number, made);
    return made;
  }
  const principalOf = ({ links }) => sum(links.map((one) => one.only ?? one.Amount));

  /** What is still to come: equal payments, with the interest of what is left. */
  function projected({ plan, links, charges }) {
    if (plan.IsClosed || !plan.IsDynamic || !plan.PayAmt) return [];
    let left = cents(principalOf({ links }) - sum(charges.map((one) => one.Principal)));
    const rows = [];
    const counted = charges.filter((one) => !one.IsDownPayment).length;
    const perYear = { Weekly: 52, EveryOtherWeek: 26, Quarterly: 4 }[plan.ChargeFrequency] ?? 12;
    for (let at = counted; left > 0 && rows.length < 400; at++) {
      const ChargeDate = periodOf(plan.DatePayPlanStart, at, plan.ChargeFrequency);
      const Interest = cents((left * plan.APR) / 100 / perYear);
      const Principal = Math.min(left, cents(plan.PayAmt - Interest));
      if (Principal <= 0) break;
      left = cents(left - Principal);
      rows.push({ ChargeDate, Principal, Interest, IsDownPayment: false });
    }
    return rows;
  }
  /** Of an earlier year: for its first procedures with something left, as much as it charges. */
  function creditsOf(made) {
    if (figuresOf(made.plan.PayPlanNum).Type !== "Patient") return [];
    made.credits ??= openOf(made.plan.PatNum)
      .filter((one) => one.Type === "Procedure")
      .slice(0, 2)
      .map((one, at) => ({
        ...{ PayPlanChargeNum: made.plan.PayPlanNum * 10 + at, ChargeType: "Credit", ChargeDate: one.Date },
        ...{ Principal: 180, Interest: 0, ProcNum: one.ProcNum, Note: one.Procedure.Descript },
      }));
    return made.credits;
  }
  const full = (made) => (one) => ({
    PayPlanNum: made.plan.PayPlanNum,
    Guarantor: made.plan.Guarantor,
    PatNum: made.plan.PatNum,
    ChargeType: "Debit",
    Note: "",
    IsOffset: false,
    LinkType: made.links[0]?.LinkType ?? "None",
    FKey: made.links[0]?.FKey ?? 0,
    ...one,
  });
  /** Each payment pays the oldest charge that is open. */
  function splitsOf(made) {
    const open = made.charges.map((one) => ({ ...one, left: one.Principal + one.Interest }));
    return moneyOf(made.plan.PayPlanNum).map((one, at) => {
      const on = open.find((charge) => charge.left >= one.Credit);
      if (on) on.left = cents(on.left - one.Credit);
      return {
        SplitNum: made.plan.PayPlanNum * 100 + at,
        PayNum: one.Payment.PayNum,
        PatNum: one.PatNum,
        SplitAmt: one.Credit,
        DatePay: one.Date,
        PayPlanNum: made.plan.PayPlanNum,
        PayPlanChargeNum: on?.PayPlanChargeNum ?? null,
      };
    });
  }
  /** How it stands: its money pays the oldest installment first. `money`: another amount than what is entered, `above`: what this payment adds. */
  function standingOf(made, money = sum(splitsOf(made).map((one) => one.SplitAmt)), above = 0) {
    const now = today();
    const rows = [...made.charges, ...projected(made)].toSorted((one, other) =>
      one.ChargeDate.localeCompare(other.ChargeDate),
    );
    let rest = money;
    const Installments = rows.map((one) => {
      const Owed = cents(one.Principal + one.Interest);
      const Paid = cents(Math.max(0, Math.min(rest, Owed)));
      rest = cents(rest - Paid);
      const Left = cents(Owed - Paid);
      const InterestPaid = Math.min(Paid, one.Interest);
      const InterestLeft = cents(one.Interest - InterestPaid);
      const own = { ProvNum: 91, ClinicNum: null, Paid, Left, InterestLeft, ToMove: 0 };
      return {
        ...{ Date: one.ChargeDate, IsDownPayment: one.IsDownPayment, IsToCome: one.ChargeDate > now },
        ...{ Owed, OwedInterest: one.Interest, Paid, InterestPaid, Left },
        Charges: one.PayPlanChargeNum ? [{ PayPlanChargeNum: one.PayPlanChargeNum, ...own }] : [],
      };
    });
    const due = sum(Installments.filter((one) => !one.IsToCome).map((one) => one.Owed));
    return {
      PayPlanNum: made.plan.PayPlanNum,
      DateAsOf: now,
      Due: cents(due - money),
      PaidAhead: Math.max(0, cents(money - due)),
      Prepaid: 0,
      Remaining: cents(sum(rows.map((one) => one.Principal + one.Interest)) - money),
      OverdueSince: Installments.find((one) => one.Date < now && one.Left > 0)?.Date ?? null,
      AboveCharged: above,
      // The second plan has money that was entered for somebody else, until somebody moves it.
      ToMove: made.plan.PayPlanNum === 3502 && !made.isMoved ? 30 : 0,
      Installments,
    };
  }
  /** With the splits of a payment on the screen in place of those that it has. */
  shared.preview = (Splits, before) => {
    const on = (splits, number) => sum(splits.filter((one) => one.PayPlanNum === number).map((one) => one.SplitAmt));
    return [...new Set(Splits.flatMap((one) => one.PayPlanNum ?? []))].map((number) => {
      const made = stored(number);
      const more = cents(on(Splits, number) - on(before, number));
      const money = cents(sum(splitsOf(made).map((one) => one.SplitAmt)) + more);
      const charged = sum(made.charges.map((one) => one.Principal + one.Interest));
      return standingOf(made, money, Math.max(0, Math.min(more, cents(money - charged))));
    });
  };
  /** What is open of the plans that one of these pays, without the splits given. */
  shared.charges = (PatNums, Splits) =>
    all()
      .flat()
      .filter((one) => one.Type === "Dynamic" && !one.IsClosed && PatNums.includes(one.Guarantor))
      .flatMap(({ PayPlanNum, PatNum, Guarantor }) => {
        const made = stored(PayPlanNum);
        const here = sum(Splits.filter((one) => one.PayPlanNum === PayPlanNum).map((one) => one.SplitAmt));
        const money = cents(sum(splitsOf(made).map((one) => one.SplitAmt)) - here);
        return standingOf(made, money).Installments.flatMap(({ Date: on, Owed, Left, Charges: [one] }) =>
          one && Left > 0
            ? [{ ...{ on, Owed, Left, PatNum, Guarantor, PayPlanNum }, number: one.PayPlanChargeNum }]
            : [],
        );
      });
  shared.move = (number) => {
    const made = stored(number);
    const Splits = [
      { PatNum: made.plan.PatNum, SplitAmt: -30, ProvNum: 91, ClinicNum: null, PayPlanNum: number },
      { PatNum: made.plan.PatNum, SplitAmt: 30, ProvNum: 1, ClinicNum: null, PayPlanNum: number },
    ];
    return {
      Splits: made.isMoved ? [] : Splits,
      done: () => {
        made.isMoved = true;
        settle(made);
      },
    };
  };
  /** The account's line of it, as it is now. */
  function settle(made) {
    const number = made.plan.PayPlanNum;
    const figures = figuresOf(number);
    const paid = sum(splitsOf(made).map((one) => one.SplitAmt));
    const due = sum(made.charges.map((one) => one.Principal + one.Interest));
    const principal = principalOf(made);
    Object.assign(figures, {
      Guarantor: made.plan.Guarantor,
      Date: made.plan.PayPlanDate,
      PlanCategory: made.plan.PlanCategory ?? undefined,
      IsClosed: made.plan.IsClosed,
      Principal: principal,
      TotalCost: cents(principal + sum([...made.charges, ...projected(made)].map((one) => one.Interest))),
      Paid: paid,
      PrincipalPaid: paid,
      Balance: cents(principal - paid),
      AccumulatedDue: due,
      Due: cents(due - paid),
    });
    versions.set(number, ++last);
    change({ Type: "payplan.updated", Resource: "payplans", Key: number, PatNum: made.plan.PatNum });
  }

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
  function familyOf(PatNum) {
    const one = patients.find((other) => other.PatNum === PatNum);
    if (!one) throw refuse(404, "not_found", "No such patient");
    return patients.filter((other) => other.Guarantor === one.Guarantor).map(person);
  }
  function windowOf(made) {
    const number = made.plan.PayPlanNum;
    const Splits = splitsOf(made);
    const figures = figuresOf(number);
    return {
      PatNum: made.plan.PatNum,
      Type: figures.Type,
      PayPlan: made.plan,
      WholeETag: tagOf(number),
      Charges: [...made.charges.map(full(made)), ...creditsOf(made)],
      Links: [],
      IsUnfinished: false,
      Figures: { AccumulatedDue: sum(made.charges.map((one) => one.Principal + one.Interest)), ...figures },
      Splits,
      Payments: Splits.map((one) => ({ PayNum: one.PayNum, PayType: 1023, CheckNum: "", PayAmt: one.SplitAmt })),
      InsurancePayments: [],
      InsurancePlan: null,
      Production: made.links.map((one) => ({
        PayPlanLinkNum: one.PayPlanLinkNum,
        LinkType: one.LinkType,
        FKey: one.FKey,
        PatNum: made.plan.PatNum,
        DateCredit: made.plan.PayPlanDate,
        DateProduction: one.Date,
        ProvNum: 91,
        ClinicNum: null,
        CodeNum: one.CodeNum ?? null,
        ProcStatus: one.ProcStatus ?? null,
        ToothNum: one.ToothNum ?? "",
        Descript: `${one.ToothNum ? `#${one.ToothNum}-` : " "}${codes.find((code) => code.CodeNum === one.CodeNum)?.AbbrDesc ?? ""}`,
        AdjType: one.AdjType ?? null,
        Amount: one.Amount,
        AmountOverride: one.only,
        Charged: 0,
        Paid: Splits.length > 0 ? 1 : 0,
      })),
      Projected: projected(made).map(full(made)),
      ChargesDue: false,
      OrthoCaseNum: null,
      Signature: { IsSigned: made.isSigned, Valid: made.isSigned ? true : null, KeyText: "AAAAAAAAAAAAAAAAAAAAAA==" },
      ProvNum: 91,
      ClinicNum: null,
      IsGuarantorInCollections: false,
      Standing: standingOf(made),
      Patients: familyOf(made.plan.PatNum),
      Covers: { PatNums: [made.plan.PatNum] },
    };
  }
  const wholeOf = (made) => ({
    PayPlan: made.plan,
    Charges: made.charges.map(full(made)),
    Links: [],
    AmountPaid: 0,
    IsUnfinished: false,
    LedgerSaveNum: ++last,
  });
  const may = (user, name) => {
    if (!user.has.includes(name)) throw refuse(403, "permission_denied", "Not authorized", { Permissions: [name] });
  };
  const check = (request, number) => {
    if (request.headers["if-match"] !== tagOf(number))
      throw refuse(412, "precondition_failed", "Somebody else changed it");
  };

  /** Procedures and adjustments of one patient that are on no plan. */
  function openOf(PatNum) {
    const taken = new Set([...kept.values()].flatMap((made) => made.links.map((one) => `${one.LinkType} ${one.FKey}`)));
    return entries
      .filter((one) => one.PatNum === PatNum && one.Charge && (one.Procedure || one.Adjustment))
      .map((one) => {
        const on = one.Procedure
          ? { Type: "Procedure", ProcNum: one.Procedure.ProcNum }
          : { Type: "Adjustment", AdjNum: one.Adjustment.AdjNum, AdjType: one.Adjustment.AdjType };
        const paid = one.Procedure
          ? sum(
              entries
                .filter((other) => other.Credit && other.ProcNums?.includes(on.ProcNum))
                .map((other) => other.Credit),
            )
          : 0;
        const Left = cents(one.Charge - paid);
        return {
          ...on,
          Date: one.Date,
          PatNum,
          ProvNum: one.ProvNum,
          ClinicNum: null,
          AmountOriginal: one.Charge,
          AmountAvailable: Left,
          LeftAttached: Left,
          Left: null,
          Splits: [],
          OnPlans: [],
          ...(one.Procedure && {
            Procedure: {
              ProcStatus: "C",
              CodeNum: one.Procedure.CodeNum,
              ToothNum: one.Procedure.ToothNum ?? "",
              Surf: one.Procedure.Surf ?? "",
              Descript: codes.find((code) => code.CodeNum === one.Procedure.CodeNum)?.Descript ?? "",
              Fee: one.Charge,
              Tax: 0,
              WriteOff: 0,
              WriteOffEst: 0,
              InsPaid: 0,
              InsEst: 0,
              Adjusted: 0,
              PatientPaid: paid,
              IsOrthoLinked: false,
            },
          }),
        };
      })
      .filter((one) => one.LeftAttached > 0 && !taken.has(`${one.Type} ${one.ProcNum ?? one.AdjNum}`));
  }

  return [
    [/^GET \/api\/v1\/payplans\/(\d+)\/Edit$/, (_, __, number) => windowOf(stored(number))],
    [
      /^GET \/api\/v1\/payplans\/NewEdit$/,
      (_, query) => {
        const PatNum = Number(query.get("PatNum"));
        const lists = Object.fromEntries(
          ["Charges", "Links", "Splits", "Payments", "InsurancePayments", "Production", "Projected"].map((name) => [
            name,
            [],
          ]),
        );
        return {
          PatNum,
          Type: null,
          PayPlan: null,
          WholeETag: null,
          ...lists,
          IsUnfinished: false,
          Figures: null,
          InsurancePlan: null,
          ChargesDue: false,
          OrthoCaseNum: null,
          Signature: null,
          ProvNum: 91,
          ClinicNum: null,
          IsGuarantorInCollections: false,
          Patients: familyOf(PatNum),
          Covers: { PatNums: [PatNum] },
        };
      },
    ],
    [
      /^GET \/api\/v1\/payplantemplates$/,
      () => ({
        Items: [
          {
            PayPlanTemplateNum: 1,
            PayPlanTemplateName: "Four months",
            APR: 0,
            InterestDelay: 0,
            PayAmt: 0,
            NumberOfPayments: 4,
            ChargeFrequency: "Monthly",
            DownPayment: 0,
            DynamicPayPlanTPOption: "AwaitComplete",
            Note: "",
            IsHidden: false,
            SheetDefNum: null,
          },
          {
            PayPlanTemplateNum: 2,
            PayPlanTemplateName: "A year with interest",
            APR: 6,
            InterestDelay: 3,
            PayAmt: 0,
            NumberOfPayments: 12,
            ChargeFrequency: "Monthly",
            DownPayment: 50,
            DynamicPayPlanTPOption: "TreatAsComplete",
            Note: "",
            IsHidden: false,
            SheetDefNum: null,
          },
        ],
        Next: null,
      }),
    ],
    [
      /^GET \/api\/v1\/accountmodules\/(\d+)\/Charges$/,
      (_, query, text) => {
        if (isOfTransfer(query)) return pass;
        const PatNum = Number(text);
        const Patients = familyOf(PatNum);
        return {
          PatNum,
          Scope: "Patient",
          IsTransfer: true,
          Charges: openOf(PatNum),
          SettledLeftOut: 0,
          Credits: [],
          ClaimPaysAsTotal: [],
          Unearned: [],
          Problems: [],
          CanTransfer: null,
          CanTransferFifo: null,
          Patients,
          Covers: { PatNums: [PatNum] },
        };
      },
    ],
    [
      /^POST \/api\/v1\/payplans\/SaveDynamic$/,
      ({ user, request }, body) => {
        may(user, "PayPlanEdit");
        const { PayPlanNum, Links, Close, IsClosed, Answers: _, NumberOfPayments = 0, PayAmt = 0, ...terms } = body;
        if (PayPlanNum) check(request, PayPlanNum);
        const known = openOf(body.PatNum);
        const before = PayPlanNum ? stored(PayPlanNum) : null;
        if (before?.plan.IsLocked && body.IsLocked === false) may(user, "PayPlanUnlock");
        const links = Links.map((link) => {
          const only = link.AmountOverride || null;
          const own = before?.links.find((one) => one.PayPlanLinkNum === link.PayPlanLinkNum);
          if (own) return { ...own, only };
          const one = known.find(
            (other) => other.Type === link.LinkType && (other.ProcNum ?? other.AdjNum) === link.FKey,
          );
          if (!one) throw refuse(409, "on_other_plan", "It is on another plan already.");
          const { ProcStatus, CodeNum, ToothNum } = one.Procedure ?? {};
          return {
            PayPlanLinkNum: ++last,
            LinkType: link.LinkType,
            FKey: link.FKey,
            only,
            Amount: one.LeftAttached,
            Date: one.Date,
            AdjType: one.AdjType,
            ProcStatus,
            CodeNum,
            ToothNum,
          };
        });
        const number = PayPlanNum ?? ++last;
        const made = before ?? { charges: [], isSigned: false, plan: { PayPlanNum: number, IsDynamic: true } };
        const left = principalOf({ links }) - body.DownPayment;
        Object.assign(made, { links });
        Object.assign(made.plan, terms, {
          PlanCategory: body.PlanCategory || null,
          NumberOfPayments: 0,
          PayAmt:
            NumberOfPayments > 0
              ? Math.ceil((left * (1 + (body.APR / 1200) * ((NumberOfPayments + 1) / 2)) * 100) / NumberOfPayments) /
                100
              : PayAmt,
          IsClosed: Close === true || (IsClosed ?? made.plan.IsClosed ?? false),
        });
        if (!before) {
          if (body.DownPayment > 0)
            made.charges.push({
              PayPlanChargeNum: ++last,
              ChargeDate: today(),
              Principal: body.DownPayment,
              Interest: 0,
              IsDownPayment: true,
            });
          kept.set(number, made);
          plansOf(body.PatNum).push({ Type: "Dynamic", PayPlanNum: number, PatNum: body.PatNum });
        }
        if (Close) {
          const rest = cents(principalOf(made) - sum(made.charges.map((one) => one.Principal)));
          if (rest > 0)
            made.charges.push({
              PayPlanChargeNum: ++last,
              ChargeDate: today(),
              Principal: rest,
              Interest: 0,
              IsDownPayment: false,
            });
        }
        settle(made);
        return wholeOf(made);
      },
    ],
    [
      /^POST \/api\/v1\/payplans\/(\d+)\/RemoveProduction$/,
      ({ user, request }, { PayPlanLinkNums }, text) => {
        may(user, "PayPlanEdit");
        const made = stored(text);
        check(request, made.plan.PayPlanNum);
        const isPaid = splitsOf(made).length > 0;
        if (!isPaid) made.links = made.links.filter((one) => !PayPlanLinkNums.includes(one.PayPlanLinkNum));
        settle(made);
        return { ...wholeOf(made), NotRemoved: isPaid ? PayPlanLinkNums : [] };
      },
    ],
    [
      /^POST \/api\/v1\/payplancharges\/Delete$/,
      ({ user }, { PayPlanChargeNums }) => {
        may(user, "PayPlanEdit");
        for (const made of kept.values()) {
          const before = made.charges.length;
          made.charges = made.charges.filter((one) => !PayPlanChargeNums.includes(one.PayPlanChargeNum));
          if (made.charges.length < before) settle(made);
        }
        return { Deleted: PayPlanChargeNums, NotDeleted: [] };
      },
    ],
    [
      /^DELETE \/api\/v1\/payplans\/(\d+)$/,
      ({ user, request }, _, text) => {
        may(user, "PayPlanEdit");
        const made = stored(text);
        const number = made.plan.PayPlanNum;
        check(request, number);
        if (splitsOf(made).length > 0)
          throw refuse(
            409,
            "has_payments",
            "Not allowed to delete a payment plan with payments attached. Take them off first.",
          );
        for (const list of all()) {
          const at = list.findIndex((one) => one.PayPlanNum === number);
          if (at >= 0) list.splice(at, 1);
        }
        kept.delete(number);
        change({ Type: "payplan.deleted", Resource: "payplans", Key: number, PatNum: made.plan.PatNum });
      },
    ],
  ];
}
