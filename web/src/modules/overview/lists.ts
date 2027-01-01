// SPDX-License-Identifier: AGPL-3.0-or-later
// The practice's lists, as far as this page looks something up in them.
import { type Lists as AppLists, isPrefOn, prefOf } from "../../app/lists";
import { isToothId, type Numbering, toothLabel } from "../../ui/tooth-chart/teeth";

export const listNames = [
  "Carriers",
  "Defs",
  "Operatories",
  "Prefs",
  "ProcedureCodes",
  "Providers",
  "Userods",
] as const;

/** What the practice has tied to a status of an appointment: the time that is filled in with it. */
export const stamps = ["Arrived", "Seated", "Dismissed"] as const;
export type Stamp = (typeof stamps)[number];

export interface Lists {
  carrier: (CarrierNum: number | null | undefined) => string;
  /** The name of a definition: a status, a type of payment. */
  def: (DefNum: number | null | undefined) => string;
  operatory: (OperatoryNum: number | null | undefined) => string;
  /** As the patient knows it, where the practice has written that down. */
  procedure: (CodeNum: number) => string;
  provider: (ProvNum: number | null | undefined) => string;
  user: (UserNum: number | null | undefined) => string;
  /** The status with which the time is filled in; 0: none. */
  statusOf: Readonly<Record<Stamp, number>>;
  /** "#14", in the practice's numbers; "" for no tooth. */
  tooth: (stored: string | undefined) => string;
  writeoff: string;
  hidesInsurance: boolean;
}

const numberings: readonly Numbering[] = ["universal", "fdi", "haderup", "palmer"];

function finder<Row>(rows: readonly Row[], key: (row: Row) => number, text: (row: Row) => string) {
  const found = new Map(rows.map((row) => [key(row), text(row)]));
  return (number: number | null | undefined) => (number ? (found.get(number) ?? "") : "");
}

export function listsOf(all: AppLists<(typeof listNames)[number]>): Lists {
  const numbering = numberings[Number(prefOf(all.Prefs, "UseInternationalToothNumbers"))] ?? "universal";
  const statusOf = (stamp: Stamp) => Number(prefOf(all.Prefs, `AppointmentTime${stamp}Trigger`)) || 0;
  return {
    carrier: finder(
      all.Carriers,
      (one) => one.CarrierNum,
      (one) => one.CarrierName,
    ),
    def: finder(
      all.Defs,
      (one) => one.DefNum,
      (one) => one.ItemName,
    ),
    operatory: finder(
      all.Operatories,
      (one) => one.OperatoryNum,
      (one) => one.Abbrev || one.OpName,
    ),
    procedure: finder(
      all.ProcedureCodes,
      (one) => one.CodeNum,
      (one) => one.LaymanTerm || one.Descript,
    ),
    provider: finder(
      all.Providers,
      (one) => one.ProvNum,
      (one) => one.Abbr,
    ),
    user: finder(
      all.Userods,
      (one) => one.UserNum,
      (one) => one.UserName,
    ),
    statusOf: { Arrived: statusOf("Arrived"), Seated: statusOf("Seated"), Dismissed: statusOf("Dismissed") },
    tooth: (stored) => (stored ? `#${isToothId(stored) ? toothLabel(stored, numbering) : stored}` : ""),
    writeoff: prefOf(all.Prefs, "InsWriteoffDescript") || "Writeoff",
    hidesInsurance: isPrefOn(all.Prefs, "EasyHideInsurance"),
  };
}
