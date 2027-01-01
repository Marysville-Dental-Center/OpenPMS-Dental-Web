// SPDX-License-Identifier: AGPL-3.0-or-later
// What the payers have to do with an appointment, in the words of the Windows app: which of its procedures need a preauthorization
// (Appointments.PreAuth.cs, PredetLogic.cs, PredetApptNotes.cs), and what their history and limits leave to the patient (PayerHistoryMarks.cs).
import type { Schemas } from "../../../api/types";
import { shortDate } from "../../../ui/dates";
import { dollars } from "../../../ui/money";

export type Check = Schemas["WorkflowFrequencyCheck"];
type Line = Schemas["WorkflowFrequencyLine"];
type Limit = Schemas["WorkflowFrequencyLimit"];
export type Predetermination = Schemas["WorkflowPredetermination"];
export type Need = Schemas["AppointmentInPeriod"]["PreAuths"][number];

export const onItsWay = "PreAuth on its way";

/** What the book shows of it. Nothing is an empty text. */
export interface PayerMark {
  /** "PreAuth", as long as a procedure needs one; "PreAuth on its way" when it is decided for all that are left. */
  preAuth: string;
  /** The codes of these procedures. */
  codes: string;
  /** The color of the first carrier that wants it, where the practice has given it one. */
  color: number;
  /** `$`: the patient owes for something over a limit. `?`: somebody has to look. */
  history: "" | "$" | "?";
  historyLine: string;
}

const unique = (codes: readonly string[]): string =>
  [...new Map(codes.map((code) => [code.toLowerCase(), code] as const).toReversed()).values()].toReversed().join(", ");

/**
 * `states`: what the provider decided and where it is, by procedure. As long as nobody knows, those that a carrier's list names need one. With
 * them those that only the practice's list names count too, and only what is undecided needs one.
 */
export function preAuthOf(
  needs: readonly Need[],
  states: ReadonlyMap<number, Pick<Predetermination, "State">> | undefined,
): Pick<PayerMark, "preAuth" | "codes"> {
  const all = needs.toSorted((one, other) => one.Ordinal - other.Ordinal);
  const needed = all.filter((one) => (states ? !states.has(one.ProcNum) : !one.IsPracticeListOnly));
  if (needed.length > 0) return { preAuth: "PreAuth", codes: unique(needed.map((one) => one.ProcCode)) };
  const coming = all.filter((one) => states?.get(one.ProcNum)?.State === "Waiting");
  return coming.length > 0
    ? { preAuth: onItsWay, codes: unique(coming.map((one) => one.ProcCode)) }
    : { preAuth: "", codes: "" };
}

/** Black is what a carrier without a color has. */
export const colorOf = (needs: readonly Need[], colorOfCarrier: (CarrierNum: number) => number): number =>
  needs
    .filter((one) => !one.IsPracticeListOnly)
    .toSorted((one, other) => one.Ordinal - other.Ordinal)
    .map((one) => colorOfCarrier(one.CarrierNum))
    .find((color) => (color & 0xffffff) !== 0) ?? 0;

// ---- The payer's history ----------------------------------------------------------------------------------------------------------------

const isRead = ({ State }: Check): boolean => State === "Read" || State === "ReadEarlier";
const toCheck = ({ Lines }: Check): readonly Line[] => Lines.filter((one) => one.How === "Check");

export function historyMark(check: Check | undefined): PayerMark["history"] {
  if (!check) return "";
  // The money is known, so it goes before what somebody has to look at.
  if (isRead(check) && check.PatientOwes > 0) return "$";
  return check.State === "Unread" || toCheck(check).length > 0 ? "?" : "";
}

const periods: Partial<Record<Limit["Period"], readonly [one: string, many: string]>> = {
  Years: ["per year", "years"],
  Months: ["per month", "months"],
  Days: ["per day", "days"],
  ServiceYear: ["per benefit year", ""],
  CalendarYear: ["per calendar year", ""],
  Last12Months: ["in the last 12 months", ""],
  Lifetime: ["per lifetime", ""],
};
/** "2 per year", "1 per 5 years per tooth" */
export function limitText({ Quantity, Period, Periods, Per }: Limit): string {
  const [one, many] = periods[Period] ?? [];
  const period = many && Periods > 1 ? `per ${Periods} ${many}` : one;
  return [Quantity, period, Per !== "Patient" && `per ${Per.toLowerCase()}`].filter(Boolean).join(" ");
}

function overText({ ProcCode, Reason, Limit: limit, Services = [] }: Line): string {
  if (Reason?.trim()) return `${ProcCode}: ${Reason.trim()}`;
  const last = Services.map((one) => one.Date)
    .toSorted()
    .at(-1);
  const more = [limit && limitText(limit), last && `last ${shortDate(last)}`].filter(Boolean).join(", ");
  return `${ProcCode} over limit${more && `: ${more}`}`;
}

const reasons: Record<NonNullable<Line["CheckReason"]>, string> = {
  NoTooth: "the payer names no tooth",
  NoQuadrant: "the payer names no quadrant",
  NotHeld: "a limit Open PMS cannot hold",
  NotCovered: "the payer's limit is not covered",
};
const more = (all: readonly unknown[]): string => (all.length > 1 ? `, and ${all.length - 1} more` : "");

/** Why the mark is there, in one line. */
export function historyLine(check: Check | undefined): string {
  const mark = historyMark(check);
  if (!check || !mark) return "";
  if (mark === "$") {
    const over = check.Lines.filter((one) => one.Over && one.How !== "Check" && one.How !== "None");
    const why = over[0] && ` (${overText(over[0])}${more(over)})`;
    return `Payer history: patient owes ${dollars(check.PatientOwes)}${why ?? ""}`;
  }
  if (check.State === "Unread") return "Payer history: not read, check the payer's site";
  const all = toCheck(check);
  const [first] = all;
  const why = first?.CheckReason ? reasons[first.CheckReason] : undefined;
  return `Payer history: check by hand (${first?.ProcCode}: ${why ?? "the payer's limit could not be shown"}${more(all)})`;
}

/** What Edit Appointment says of it. `timeOf`: a time of the API as the practice reads it. */
export function historyState(check: Check | undefined, timeOf: (time: string) => string): string {
  if (!check) return "";
  if (isRead(check)) {
    const read = check.DateTimeRead ? ` ${timeOf(check.DateTimeRead)}` : "";
    return `Payer history: read${read}; patient owes ${dollars(Math.max(0, check.PatientOwes))}`;
  }
  return (
    {
      Waiting: "Payer history: waiting for the payer",
      Unread: "Payer history: not read (the payer could not be read)",
      Missed: "Payer history: not read before the visit",
    }[check.State as string] ?? ""
  );
}

/** The procedures on an appointment, or planned on it, that wait to be done. */
export const plannedIn = (
  procedures: readonly Pick<Schemas["Procedure"], "ProcNum" | "ProcStatus" | "AptNum" | "PlannedAptNum" | "CodeNum">[],
  { AptNum, AptStatus }: Pick<Schemas["Appointment"], "AptNum" | "AptStatus">,
  codes: readonly { CodeNum: number; ProcCode: string }[],
): readonly { ProcNum: number; code: string }[] =>
  procedures
    .filter((one) => one.ProcStatus === "TP" || one.ProcStatus === "TPi")
    .filter((one) => (AptStatus === "Planned" ? one.PlannedAptNum : one.AptNum) === AptNum)
    .map((one) => ({
      ProcNum: one.ProcNum ?? 0,
      code: codes.find(({ CodeNum }) => CodeNum === one.CodeNum)?.ProcCode ?? "a procedure",
    }));

// ---- Predeterminations in Edit Appointment ------------------------------------------------------------------------------------------------

const money = (amount: number | null): string =>
  amount === null ? "?" : Number.isInteger(amount) ? dollars(amount).replace(/\.00$/, "") : dollars(amount);

/** `day`: of the visit; null for one that has none yet. What one should do something about comes first. */
export function predeterminationNote(
  day: string | null,
  all: readonly { code: string; state: Predetermination | undefined }[],
): readonly { text: string; isWarning: boolean }[] {
  const known = all.flatMap(({ code, state }) => (state ? [{ code, state }] : []));
  const of = (State: Predetermination["State"]) => known.filter(({ state }) => state.State === State);
  const codes = (some: typeof known) => some.map(({ code }) => code).join(", ");
  const days = (some: readonly (string | null)[]) => some.filter((one) => one !== null).toSorted();
  const answered = of("Answered");
  const lapsing = answered.filter(({ state }) => day && state.DateLapses && day > state.DateLapses);
  const lapsed = of("Lapsed");
  const sent = of("Sent").map(({ state }) => state);
  const expected = days(sent.map((one) => one.DateExpected)).at(-1);
  const from = days(sent.map((one) => one.DateSent))[0];
  const when = from ? ` ${shortDate(from)}` : "";
  return [
    ...(lapsing.length > 0
      ? [
          `Estimate for ${codes(lapsing)} lapses ${shortDate(days(lapsing.map(({ state }) => state.DateLapses))[0])}, before this visit: tick it again in Treatment Plan.`,
        ]
      : []),
    ...(lapsed.length > 0 ? [`Estimate for ${codes(lapsed)} has lapsed: tick it again in Treatment Plan.`] : []),
  ]
    .map((text) => ({ text, isWarning: true }))
    .concat(
      [
        ...(sent.length === 0
          ? []
          : expected && day && day < expected
            ? [
                `Predetermination expected about ${shortDate(expected)}: the patient's portion is an estimate until then.`,
              ]
            : [
                `Predetermination sent${when}, ${expected ? `expected about ${shortDate(expected)}` : "not answered yet"}.`,
              ]),
        ...answered.map(
          ({ code, state }) =>
            `Predetermination answered for ${code}: the plan pays ${money(state.PlanPays)}, the patient ${money(state.PatientPays)}.`,
        ),
      ].map((text) => ({ text, isWarning: false })),
    );
}
