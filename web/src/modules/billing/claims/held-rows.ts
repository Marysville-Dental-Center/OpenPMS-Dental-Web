// SPDX-License-Identifier: AGPL-3.0-or-later
// The four kinds of claims held in one list, with the patient and the carrier beside each.
import { type Delivery, type Hold, type Mailing, packetText, reasonText, type View, waysOf } from "./held";
import type { Claim } from "./waiting";

interface Common {
  /** One row is one work: the same number means another thing in another kind. */
  key: string;
  claimNum: number | null;
  patNum: number | null;
  patient: string;
  carrier: string;
  /** The day it was made, for the order. */
  since: string;
}
export type HeldRow = Common &
  (
    | { view: "Held" | "Failed"; delivery: Delivery }
    | { view: "To mail"; mailing: Mailing }
    | { view: "Waiting for Seat"; hold: Hold }
  );

export interface HeldAnswers {
  held: readonly Delivery[];
  /** Only each claim's newest delivery. */
  failed: readonly Delivery[];
  mailings: readonly Mailing[];
  holds: readonly Hold[];
  /** The claims of all of them, for names and clinics. */
  claims: readonly Claim[];
}

/** The claims whose names have to be asked for, a thousand at a time. */
export function claimNumsOf({ held, failed, mailings, holds }: Omit<HeldAnswers, "claims">, most = 1000): number[][] {
  const nums = [...held, ...failed, ...mailings, ...holds].flatMap(({ ClaimNum }) => (ClaimNum ? [ClaimNum] : []));
  const all = [...new Set(nums)].toSorted((a, b) => a - b);
  return Array.from({ length: Math.ceil(all.length / most) }, (_, at) => all.slice(at * most, (at + 1) * most));
}

const nameIn = ({ References = [] }: Hold, kind: string, num: number): string =>
  References.find(({ Kind, Num }) => Kind === kind && Num === num)?.Name ?? "";

export function heldRows({ held, failed, mailings, holds, claims }: HeldAnswers): HeldRow[] {
  const byNum = new Map(claims.map((claim) => [claim.ClaimNum, claim]));
  const common = (
    key: string,
    {
      ClaimNum,
      PatNum,
      ClaimIdentifier,
    }: { ClaimNum?: number | null; PatNum?: number | null; ClaimIdentifier?: string },
    since: string | undefined,
  ): Common => {
    const claim = byNum.get(ClaimNum ?? 0);
    return {
      key,
      claimNum: ClaimNum ?? null,
      patNum: PatNum ?? claim?.PatNum ?? null,
      patient: claim?.PatName || `Claim ${ClaimIdentifier ?? ClaimNum ?? ""}`.trim(),
      carrier: claim?.CarrierName ?? "",
      since: since ?? "",
    };
  };
  const ofDelivery =
    (view: "Held" | "Failed") =>
    (delivery: Delivery): HeldRow => ({
      ...common(`delivery-${delivery.DeliveryNum}`, delivery, delivery.DateTimeCreated),
      view,
      delivery,
    });
  return [
    ...held.map(ofDelivery("Held")),
    ...mailings.map(
      (mailing): HeldRow => ({
        ...common(`mailing-${mailing.MailingNum}`, mailing, mailing.DateTimeCreated),
        view: "To mail",
        mailing,
      }),
    ),
    ...failed.map(ofDelivery("Failed")),
    ...holds.map((hold): HeldRow => {
      const row = common(`hold-${hold.Hold.HoldNum}`, hold, hold.Hold.DateTimeCreated);
      const name = nameIn(hold, "Patient", hold.PatNum);
      return { ...row, patient: name || row.patient, view: "Waiting for Seat", hold };
    }),
  ].toSorted((a, b) => b.since.localeCompare(a.since));
}

export interface ClinicChoice {
  /** The clinics that the person works in, when limited to some. Claims without a clinic are everybody's. */
  mine?: readonly number[] | undefined;
  /** The clinics chosen on the page. */
  chosen?: readonly number[] | undefined;
}

/** The clinic is the claim's own of now. A claim that is gone is in none. */
export function ofClinics(
  rows: readonly HeldRow[],
  claims: readonly Claim[],
  { mine, chosen }: ClinicChoice,
): HeldRow[] {
  const clinics = new Map(claims.map(({ ClaimNum, ClinicNum }) => [ClaimNum, ClinicNum ?? 0]));
  return rows.filter((row) => {
    const own = row.view === "Waiting for Seat" ? row.hold.ClinicNum : undefined;
    const clinic = own ?? clinics.get(row.claimNum ?? 0);
    if (mine && clinic !== 0 && (clinic === undefined || !mine.includes(clinic))) return false;
    return !chosen || chosen.length === 0 || (clinic !== undefined && chosen.includes(clinic));
  });
}
export const otherClinic = "This claim isn't in any of the clinics that you work in, so it isn't shown here.";

/** What an entry of the work list finds here when the work was done meanwhile. */
export const noLongerHere = (what: "delivery" | "mailing"): string =>
  what === "delivery"
    ? "This claim no longer waits here: it was sent, confirmed or cancelled."
    : "This mailing no longer waits here: it was mailed or cancelled.";

export const inView = (rows: readonly HeldRow[], view: View): HeldRow[] =>
  view === "All" ? [...rows] : rows.filter((row) => row.view === view);

export const countViews = (rows: readonly HeldRow[]): Record<View, number> => ({
  All: rows.length,
  Held: inView(rows, "Held").length,
  "To mail": inView(rows, "To mail").length,
  Failed: inView(rows, "Failed").length,
  "Waiting for Seat": inView(rows, "Waiting for Seat").length,
});

/** How it goes, and why it waits: the two columns that differ by kind. */
export function rowTexts(row: HeldRow): { how: string; why: string } {
  switch (row.view) {
    case "To mail":
      return { how: "Mail", why: packetText(row.mailing) };
    case "Waiting for Seat":
      return { how: "", why: row.hold.Hold.Group ?? "" };
    default:
      return { how: waysOf(row.delivery).join(", "), why: reasonText(row.delivery) };
  }
}
