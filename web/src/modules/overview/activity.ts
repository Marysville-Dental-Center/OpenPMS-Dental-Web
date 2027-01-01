// SPDX-License-Identifier: AGPL-3.0-or-later
// The card Recent activity: what happened with the patient, the newest first, out of three answers. The words are those of the account and
// of the commlog in the Windows app (AccountEntryWords.cs), shorter.
import { type Day, shortDate } from "../../ui/dates";
import { dollars } from "../../ui/money";
import type { Account, Commlog, Entry, Times, Visit, Visits } from "./answers";
import type { Lists } from "./lists";
import { providersOf, stampsOf } from "./visit";
import { firstLine, joined, type Moment, momentOf, type Zone } from "./words";

export type Kind =
  | "Visit"
  | "Treatment"
  | "Note"
  | "Call"
  | "Text"
  | "Email"
  | "Letter"
  | "Form"
  | "Claim"
  | "Payment"
  | "Adjustment"
  | "Statement"
  | "PayPlan";

/** What a line leads to: one record, by its number. */
export interface Found {
  what: "appointment" | "claim" | "commlog" | "email" | "payment";
  number: number;
}

export interface Happening {
  key: string;
  kind: Kind;
  at: Moment;
  title: string;
  detail: string;
  /** Who wrote it or did it; "" where nobody is named. */
  who: string;
  opens?: Found;
}

export const filters = ["All", "Notes", "Messages", "Money"] as const;
export type Filter = (typeof filters)[number];
const kindsOf: Readonly<Record<Exclude<Filter, "All">, readonly Kind[]>> = {
  Notes: ["Note", "Treatment"],
  Messages: ["Call", "Text", "Email", "Letter"],
  Money: ["Claim", "Payment", "Adjustment", "Statement", "PayPlan"],
};

/** The first `count` of a filter, and how many more there are. */
export function shownOf(
  happenings: readonly Happening[],
  filter: Filter,
  count: number,
): { rows: readonly Happening[]; more: number } {
  const all = filter === "All" ? happenings : happenings.filter(({ kind }) => kindsOf[filter].includes(kind));
  return { rows: all.slice(0, count), more: Math.max(0, all.length - count) };
}

/** The newest first. In a day what has a time comes before what has none; else as it came. */
export function sorted(happenings: readonly Happening[], today: Day): readonly Happening[] {
  return happenings
    .filter(({ at }) => at.day <= today)
    .sort((one, other) =>
      one.at.day === other.at.day
        ? (other.at.minutes ?? -1) - (one.at.minutes ?? -1)
        : one.at.day < other.at.day
          ? 1
          : -1,
    );
}

// ---- Visits --------------------------------------------------------------------------------------------------------------------------

/** What became of visits, and the times of the one that is under way. */
export function fromVisits(visits: Visits, times: Times | undefined, lists: Lists, zone: Zone): readonly Happening[] {
  const titles: Partial<Record<Visit["AptStatus"], [Kind, string]>> = {
    Complete: ["Visit", "Visit"],
    Broken: ["Visit", "Broken appointment"],
    PtNote: ["Note", "Patient note"],
    PtNoteCompleted: ["Note", "Patient note"],
  };
  const over = visits.Items.flatMap((visit): Happening[] => {
    const title = titles[visit.AptStatus];
    const at = momentOf(visit.AptDateTime, zone);
    if (!title || !at) return [];
    const [kind, words] = title;
    const opens: Found = { what: "appointment", number: visit.AptNum };
    const detail = kind === "Note" ? firstLine(visit.Note) : visit.ProcDescript;
    return [{ key: `visit ${visit.AptNum}`, kind, at, title: words, detail, who: providersOf(visit, lists), opens }];
  });
  const visit = visits.Items.find(({ AptNum }) => AptNum === times?.AptNum);
  const day = visit?.AptDateTime?.slice(0, 10);
  if (!times || !visit || !day) return over;
  const now = stampsOf(times, zone).map(({ stamp, at }): Happening => {
    const title = lists.def(lists.statusOf[stamp]) || stamp;
    return {
      key: `visit ${visit.AptNum} ${stamp}`,
      kind: "Visit",
      at: { day, minutes: at.minutes },
      title,
      detail: visit.ProcDescript,
      who: "",
      opens: { what: "appointment", number: visit.AptNum },
    };
  });
  return [...now, ...over];
}

// ---- Commlogs ------------------------------------------------------------------------------------------------------------------------

/** How, and what it is called when it went out or came in. */
const ways: Partial<Record<NonNullable<Commlog["Mode_"]>, [Kind, string]>> = {
  Email: ["Email", "E-mail"],
  EmailAndText: ["Email", "E-mail and text"],
  Fax: ["Letter", "Fax"],
  InPerson: ["Note", "In person"],
  Mail: ["Letter", "Letter"],
  Phone: ["Call", "Call"],
  PhoneAndText: ["Call", "Call and text"],
  Text: ["Text", "Text"],
};

/** `name`: how the patient is called in "Text from Ines". */
export const fromCommlogs = (
  commlogs: readonly Commlog[],
  name: string,
  lists: Lists,
  zone: Zone,
): readonly Happening[] =>
  commlogs.flatMap((one): Happening[] => {
    const at = momentOf(one.CommDateTime, zone);
    if (!at) return [];
    const type = lists.def(one.CommType);
    const [kind, way] = ways[one.Mode_ ?? "None"] ?? ["Note", type || "Commlog"];
    const isMessage = kind !== "Note";
    const turn = !isMessage ? "" : one.SentOrReceived === "Received" ? ` from ${name}` : "";
    const sent = isMessage && one.SentOrReceived === "Sent" ? (kind === "Call" ? ` to ${name}` : " sent") : "";
    return [
      {
        key: `commlog ${one.CommlogNum}`,
        kind,
        at,
        title: `${way}${turn}${sent}`,
        detail: joined(way !== type && type, firstLine(one.Note)),
        who: lists.user(one.UserNum),
        opens: { what: "commlog", number: one.CommlogNum ?? 0 },
      },
    ];
  });

/** What only the account's communications log has: e-mails and forms. Its commlogs come from the commlog itself, which says more. */
export const fromCommunications = ({ CommLog = [], PatNum }: Account, zone: Zone): readonly Happening[] =>
  CommLog.flatMap((one): Happening[] => {
    const at = momentOf(one.DateTime, zone);
    if (!at || one.PatNum !== PatNum || one.Type === "Commlog") return [];
    // The program leaves them out of this list too.
    if (one.HideIn?.includes("AccountCommLog")) return [];
    const isEmail = one.Type === "Email";
    return [
      {
        key: `${one.Type} ${one.Number}`,
        kind: isEmail ? "Email" : "Form",
        at,
        title: isEmail ? (one.IsUnsent ? "E-mail (unsent)" : "E-mail") : one.Type === "Sheet" ? "Form" : one.Type,
        detail: firstLine(one.Note),
        who: "",
        ...(isEmail && { opens: { what: "email", number: one.Number } as const }),
      },
    ];
  });

// ---- The account ---------------------------------------------------------------------------------------------------------------------

/** As many names as fit in one line. */
const most = 3;

/** The work of one day by one provider is one line. */
function fromProcedures(entries: readonly Entry[], lists: Lists): readonly Happening[] {
  const groups = new Map<string, Entry[]>();
  for (const entry of entries) {
    // A lab fee belongs to its procedure.
    if (!entry.Procedure || entry.Procedure.ProcNumLab) continue;
    const key = `${entry.Date} ${entry.ProvNum ?? 0}`;
    groups.set(key, [...(groups.get(key) ?? []), entry]);
  }
  return [...groups].map(([key, rows]): Happening => {
    const names = rows.map(({ Procedure }) =>
      [lists.procedure(Procedure?.CodeNum ?? 0), lists.tooth(Procedure?.ToothNum)].filter(Boolean).join(" "),
    );
    const rest = names.length - most;
    return {
      key: `treatment ${key}`,
      kind: "Treatment",
      at: { day: rows[0]?.Date ?? "", minutes: null },
      title: names.slice(0, most).join(", ") + (rest > 0 ? ` and ${rest} more` : ""),
      // One without a signature may have no note at all, so nothing is said of it.
      detail: joined(
        rows.some(({ Procedure }) => Procedure?.IsInProcess) && "In process",
        rows.every(({ Procedure }) => Procedure?.IsSigned) && "Progress note signed",
      ),
      who: lists.provider(rows[0]?.ProvNum),
    };
  });
}

const claimStates: Readonly<Record<string, string>> = {
  H: "on hold until the one before is received",
  I: "on hold for in process",
  S: "waiting for payment",
  U: "unsent",
  W: "waiting to send",
};

function fromClaim(claim: NonNullable<Entry["Claim"]>, day: Day, lists: Lists): Happening {
  const isSent = claim.ClaimStatus === "S" || claim.ClaimStatus === "R";
  const name = claim.ClaimType === "PreAuth" ? "Preauthorization" : "Claim";
  const received = claim.DateReceived ? `received ${shortDate(claim.DateReceived)}` : "received";
  return {
    key: `claim ${claim.ClaimNum}`,
    kind: "Claim",
    at: { day: (isSent && claim.DateSent) || day, minutes: null },
    title: isSent ? `${name} sent` : name,
    detail: joined(
      lists.carrier(claim.CarrierNum),
      dollars(claim.ClaimFee),
      claim.ClaimStatus === "R" ? received : claimStates[claim.ClaimStatus],
    ),
    who: "",
    opens: { what: "claim", number: claim.ClaimNum },
  };
}

/** A name for each way a statement can go, as in "Statement by mail". */
const statementWays: Readonly<Record<string, string>> = {
  API: "sent electronically",
  Electronic: "sent electronically",
  Email: "by e-mail",
  InPerson: "in person",
  Mail: "by mail",
};

/** What the account has of the patient since the day it was asked from. */
export function fromAccount(account: Account, lists: Lists): readonly Happening[] {
  const entries = (account.Entries ?? []).filter(({ PatNum, Date: day }) => PatNum === account.PatNum && day);
  const carriers = new Map(
    entries.flatMap(({ Claim }) => (Claim ? [[Claim.ClaimNum, Claim.CarrierNum] as const] : [])),
  );
  const others = entries.flatMap((entry): Happening[] => {
    const at = { day: entry.Date ?? "", minutes: null };
    const { Adjustment, Claim, InsPayment, PayPlan, Payment, Statement } = entry;
    const amount = (entry.Charge ?? 0) - (entry.Credit ?? 0);
    const who = "";
    if (Claim) return [fromClaim(Claim, at.day, lists)];
    if (Payment) {
      const isTransfer = !Payment.PayType;
      // A transfer moves money between providers or procedures: nobody has paid.
      if (isTransfer) return [];
      const paid = Payment.IsToOtherFamily ? Payment.PayAmt : -amount;
      return [
        {
          // One payment is several entries when it was split between clinics or payment plans.
          key: `payment ${Payment.PayNum} ${Payment.PayPlanNum ?? 0} ${entry.ClinicNum ?? 0} ${at.day}`,
          kind: "Payment",
          at,
          title: `Payment ${dollars(paid)}`,
          detail: joined(
            [lists.def(Payment.PayType), Payment.CheckNum && `#${Payment.CheckNum}`].filter(Boolean).join(" "),
            Payment.IsToOtherFamily && "split to another family",
            firstLine(Payment.PayNote),
          ),
          who,
          opens: { what: "payment", number: Payment.PayNum },
        },
      ];
    }
    if (InsPayment) {
      if (InsPayment.IsTransfer) return [];
      const paid = InsPayment.PayPlanInsPayAmt ?? InsPayment.InsPayAmt ?? 0;
      const { Overpaid, WriteOff = 0 } = InsPayment;
      const title =
        Overpaid !== undefined
          ? `${Overpaid < 0 ? "Insurance overpayment" : "Insurance underpayment"} ${dollars(Overpaid)}`
          : paid === 0 && WriteOff !== 0
            ? `Insurance: ${lists.writeoff} ${dollars(WriteOff)}`
            : `Insurance payment ${dollars(paid)}`;
      return [
        {
          key: `insurance ${InsPayment.ClaimNum} ${at.day} ${title}`,
          kind: "Payment",
          at,
          title,
          detail: joined(
            lists.carrier(carriers.get(InsPayment.ClaimNum)),
            paid !== 0 && WriteOff !== 0 && `${lists.writeoff} ${dollars(WriteOff)}`,
            InsPayment.IsNotFinalized && "needs to be finalized",
          ),
          who,
          opens: { what: "claim", number: InsPayment.ClaimNum },
        },
      ];
    }
    if (Adjustment)
      return [
        {
          key: `adjustment ${Adjustment.AdjNum}`,
          kind: "Adjustment",
          at,
          title: `${lists.def(Adjustment.AdjType) || "Adjustment"} ${dollars(amount)}`,
          detail: firstLine(Adjustment.AdjNote),
          who,
        },
      ];
    if (Statement)
      return [
        {
          key: `statement ${Statement.StatementNum}`,
          kind: "Statement",
          at,
          title: Statement.IsInvoice ? `Invoice #${Statement.StatementNum}` : "Statement",
          detail: joined(Statement.IsSent ? statementWays[Statement.Mode_] : "unsent", firstLine(Statement.Note)),
          who,
        },
      ];
    if (PayPlan)
      return [
        {
          key: `plan ${PayPlan.PayPlanNum} ${PayPlan.PayPlanChargeNum ?? 0} ${entry.Type} ${at.day}`,
          kind: "PayPlan",
          at,
          title: `Payment plan ${dollars(amount)}`,
          detail: firstLine(PayPlan.Note),
          who,
        },
      ];
    return [];
  });
  return [...fromProcedures(entries, lists), ...others];
}
