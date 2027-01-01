// SPDX-License-Identifier: AGPL-3.0-or-later
// What the address of the page names: numbers only. `/forms/7812?PatNum=912` is a stored form; `/forms/0?...` a new one, by its layout or by
// the form that it is copied from.
import type { Schemas } from "../../../api/types";
import type { InAddress } from "../../../app/address";
import { numberIn } from "./numberIn";

export type Wanted =
  | { is: "sheet"; SheetNum: number }
  /** `body`: by which the text of the letter is found that somebody has written for it (app/letters/body.ts). */
  | { is: "new sheet"; fill: Schemas["SheetFill"]; body?: string }
  /** `SheetDefNum`: the layout that somebody has chosen, as the one it was made from is gone. */
  | { is: "copied sheet"; SheetNum: number; isPreFill: boolean; SheetDefNum?: number }
  | { is: "eForm"; EFormNum: number }
  | { is: "new eForm"; EFormDefNum: number }
  | null;

/** Whose form it is, where the address says so; of a stored one the form itself knows better. */
export const patientIn = ({ PatNum }: InAddress): number | null => numberIn(PatNum);

export function wantedIn(number: number | undefined, address: InAddress): Wanted {
  if (number) return address.Is === "eForm" ? { is: "eForm", EFormNum: number } : { is: "sheet", SheetNum: number };
  const PatNum = patientIn(address);
  // Somebody is screened without a name too.
  const ScreenGroupNum = numberIn(address.ScreenGroupNum);
  if (!PatNum && !ScreenGroupNum) return null;
  const from = PatNum && numberIn(address.From);
  if (from) {
    const isPreFill = address.How === "prefill";
    const chosen = isPreFill && numberIn(address.SheetDefNum);
    return { is: "copied sheet", SheetNum: from, isPreFill, ...(chosen && { SheetDefNum: chosen }) };
  }
  const EFormDefNum = numberIn(address.EFormDefNum);
  if (address.Is === "eForm") return PatNum && EFormDefNum ? { is: "new eForm", EFormDefNum } : null;
  const SheetDefNum = numberIn(address.SheetDefNum);
  const BuiltIn = /^[A-Za-z0-9]+$/.test(address.BuiltIn ?? "") ? address.BuiltIn : undefined;
  if (!SheetDefNum && !BuiltIn) return null;
  const AptNum = numberIn(address.AptNum);
  // Whom a letter goes to, and the case that a lab slip is for.
  const ReferralNum = numberIn(address.ReferralNum);
  const LabCaseNum = numberIn(address.LabCaseNum);
  // Who screens, or who refers with a slip.
  const ProvNum = (ScreenGroupNum || ReferralNum) && numberIn(address.ProvNum);
  const numbers = (given?: string) => given?.split(".").flatMap((one) => numberIn(one) ?? []);
  const ProcNums = numbers(address.ProcNums);
  const TreatmentPlanProcNums = numbers(address.TreatmentPlanProcNums);
  return {
    is: "new sheet",
    ...(numberIn(address.Body) && { body: address.Body as string }),
    fill: {
      // The API says so when it knows none of that name.
      ...(SheetDefNum ? { SheetDefNum } : { BuiltIn: BuiltIn as NonNullable<Schemas["SheetFill"]["BuiltIn"]> }),
      ...(PatNum && { PatNum }),
      ...(ScreenGroupNum && { ScreenGroupNum }),
      ...(ProvNum && { ProvNum }),
      ...(AptNum && { AptNum }),
      ...(ReferralNum && { ReferralNum }),
      ...(LabCaseNum && { LabCaseNum }),
      ...(ProcNums && { ProcNums }),
      ...(TreatmentPlanProcNums?.length && { TreatmentPlanProcNums }),
    },
  };
}
