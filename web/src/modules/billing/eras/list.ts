// SPDX-License-Identifier: AGPL-3.0-or-later
// The list of ERAs: which are asked for, and what stands in a row.
import type { Operations, Schemas } from "../../../api/types";
import { addDays, addMonths, type Day } from "../../../ui/dates";
import { type Cents, toDollars } from "../../../ui/money";
import { centsOf } from "./amounts";
import { type EraClaim, nameText } from "./era";

export type EraRow = Schemas["EraListItem"];
export type Status = Schemas["X835Status"];
export type EraQuery = Operations["getEraList"]["Query"];

/** `Short`: claims with less insurance payment than their ERAs pay, for a server that lists them (ShortClaims.tsx). */
export type View = "Open" | "Finalized" | "All" | "Short";
export const views: readonly View[] = ["Open", "Finalized", "All", "Short"];
export const viewText = (view: View): string => (view === "Short" ? "Paid short" : view);

/** What can be chosen by itself. The two with detached claims come with Finalized. */
export const statuses = ["Unprocessed", "Partial", "NotFinalized", "Finalized"] as const satisfies readonly Status[];
export type Choosable = (typeof statuses)[number];

const words: Record<Status, string> = {
  None: "",
  Unprocessed: "Unprocessed",
  Partial: "Partial",
  NotFinalized: "NotFinalized",
  FinalizedSomeDetached: "Finalized*",
  FinalizedAllDetached: "Finalized*",
  Finalized: "Finalized",
};
export const statusText = (status: Status | undefined): string => words[status ?? "None"] ?? status ?? "";

export const isFinalized = (status: Status | undefined): boolean => statusText(status).startsWith("Finalized");

export interface Filter {
  from: Day;
  to: Day;
  view: View;
  /** Single ones out of the view; null for all of it. */
  only: readonly Choosable[] | null;
  carrier: string;
  trace: string;
  controlId: string;
  amountFrom: Cents | null;
  amountTo: Cents | null;
  /** Null: of every clinic. */
  clinics: readonly number[] | null;
  automatableOnly: boolean;
}

/** The last week, and what is still to do. */
export const firstFilter = (today: Day): Filter => ({
  from: addDays(today, -7),
  to: today,
  view: "Open",
  only: null,
  carrier: "",
  trace: "",
  controlId: "",
  amountFrom: null,
  amountTo: null,
  clinics: null,
  automatableOnly: false,
});

/** What another view begins with: old claims that were paid short are looked for over two years. */
export const withView = (filter: Filter, view: View, today: Day): Filter => ({
  ...filter,
  view,
  only: null,
  ...(view === "Short" && { from: addMonths(today, -24), to: today }),
  ...(filter.view === "Short" && view !== "Short" && { from: firstFilter(today).from, to: today }),
});

const inView: Record<View, readonly Choosable[]> = {
  Open: ["Unprocessed", "Partial", "NotFinalized"],
  Finalized: ["Finalized"],
  Short: [],
  All: statuses,
};
/** Any of them together. What is just one of the views is that view; none is every status. */
export function withStatuses(chosen: ReadonlySet<Choosable>): Pick<Filter, "view" | "only"> {
  const only = statuses.filter((status) => chosen.has(status));
  if (only.length === 0) return { view: "All", only: null };
  const view = views.find(
    (one) => inView[one].length === only.length && inView[one].every((status) => chosen.has(status)),
  );
  return view ? { view, only: null } : { view: "All", only };
}

/** Undefined: of every status. */
export function statusesAsked({ view, only }: Filter): Choosable[] | undefined {
  const asked = inView[view].filter((status) => !only || only.includes(status));
  return asked.length === statuses.length ? undefined : asked;
}

/** Null: nothing that is asked for can be found, so there is nothing to ask. */
export function queryOf(filter: Filter, more: Pick<EraQuery, "ItemsBefore" | "Opened"> = {}): EraQuery | null {
  const { from, to, carrier, trace, controlId, amountFrom, amountTo, clinics, automatableOnly } = filter;
  const isShort = filter.view === "Short";
  const status = isShort ? undefined : statusesAsked(filter);
  if (status?.length === 0 || clinics?.length === 0) return null;
  return {
    DateFrom: from,
    DateTo: to,
    ...(status && { Status: status }),
    ...(isShort && { EnteredShortOnly: true }),
    ...(carrier.trim() && { CarrierName: carrier.trim() }),
    ...(trace.trim() && { TransRefNum: trace.trim() }),
    ...(controlId.trim() && { ControlId: controlId.trim() }),
    ...(amountFrom !== null && amountFrom >= 0 && { AmountFrom: toDollars(amountFrom) }),
    ...(amountTo !== null && amountTo >= 0 && { AmountTo: toDollars(amountTo) }),
    ...(clinics && { ClinicNums: [...clinics] }),
    ...(automatableOnly && { AutomatableOnly: true }),
    ...more,
  };
}

/** Whose payment it is. For several claims the API has their number in parentheses. */
export const patientText = ({ PatientName = "" }: EraRow): string =>
  PatientName.replace(/^\((\d+)\)$/, (_, count: string) => `${count} ${count === "1" ? "claim" : "claims"}`);

/** The clinics of the claims matched with it. Nothing while no claim is matched. */
export function clinicText({ ClinicNums }: EraRow, abbrOf: (clinic: number) => string): string {
  if (ClinicNums.length > 1) return "(Multiple)";
  const [only] = ClinicNums;
  if (only === undefined) return "";
  return only === 0 ? "Unassigned" : abbrOf(only);
}

export interface Together {
  count: number;
  /** Of those whose amount can be read. */
  amount: Cents;
  unread: number;
}
export function togetherOf(rows: readonly EraRow[]): Together {
  const amounts = rows.map((row) => centsOf(row, "InsPaid"));
  return {
    count: rows.length,
    amount: amounts.reduce<Cents>((sum, cents) => sum + (cents ?? 0), 0),
    unread: amounts.filter((cents) => cents === null).length,
  };
}

/** Older ones go in front: the list runs from the oldest to the newest. */
export function withOlder(rows: readonly EraRow[], older: readonly EraRow[]): EraRow[] {
  const have = new Set(rows.map(({ EtransNum }) => EtransNum));
  return [...older.filter(({ EtransNum }) => !have.has(EtransNum)), ...rows];
}

export const canBePosted = (status: Status | undefined): boolean =>
  status === "Unprocessed" || status === "Partial" || status === "NotFinalized";
export const notForPosting =
  "Only ERAs with a status of Unprocessed, Partial, or NotFinalized can be processed automatically.";

export type Posting = Operations["autoProcessEra"]["Answer"];

/** What came of one ERA that was posted by itself. */
export function postedText({ Posted, Left, ClaimPaymentNum, PaymentFinalizationError }: Posting): string {
  return [
    ...(Posted.length > 0 ? [`Claims Processed Successfully: ${Posted.length}`] : []),
    ...(Left.length > 0 ? [`Left for you: ${Left.length}`] : []),
    ...(ClaimPaymentNum ? ["Payment Finalized Successfully."] : []),
    ...(PaymentFinalizationError ? [PaymentFinalizationError] : []),
  ].join("\n");
}

/** Why a claim is left for somebody, with whose it is: the server's reasons are often the same words for several. */
export const leftLines = (left: Posting["Left"], claims: readonly EraClaim[]): string[] =>
  left.map(({ ClpSegmentIndex, Reason }) => {
    const claim = claims.find((one) => one.ClpSegmentIndex === ClpSegmentIndex);
    return [claim && nameText(claim.Patient), Reason.replace(/\s*\r?\n\s*/g, " ")].filter(Boolean).join(": ");
  });

export type Done = { era: EraRow } & ({ posting: Posting } | { refused: string });

/** What came of several: how many payments were made, and each ERA that still needs somebody. */
export function seriesOf(done: readonly Done[]): { finalized: number; left: { era: EraRow; why: string }[] } {
  const isDone = (one: Done): boolean => "posting" in one && !!one.posting.ClaimPaymentNum;
  return {
    finalized: done.filter(isDone).length,
    left: done
      .filter((one) => !isDone(one))
      .map((one) => ({ era: one.era, why: "posting" in one ? postedText(one.posting) : one.refused })),
  };
}
