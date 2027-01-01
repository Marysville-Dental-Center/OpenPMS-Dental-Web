// SPDX-License-Identifier: AGPL-3.0-or-later
// The short lines of Recall and Referrals: what it is, when, and how far it is.
import type { Schemas } from "../../api/types";
import type { ListRows } from "../../app/lists";
import type { Day } from "../../ui/dates";
import type { Lists } from "./lists";
import { recallNotes } from "./recalls";
import { date, isPast, phone } from "./words";

type Answer = Schemas["FamilyModule"];

export interface RecallLine {
  RecallNum: number;
  type: string;
  /** "6 months", "1 year 1 day" */
  every: string;
  due: string;
  isOverdue: boolean;
  scheduled: string;
  notes: string;
}

/** An interval in whole words; 6m1d in the grid of the Windows app. */
export function spokenInterval({ Years, Months, Weeks, Days }: Schemas["Interval"] = {}): string {
  const count = (many: number | undefined, word: string) => many && `${many} ${word}${many === 1 ? "" : "s"}`;
  return [count(Years, "year"), count(Months, "month"), count(Weeks, "week"), count(Days, "day")]
    .filter(Boolean)
    .join(" ");
}

export function recallLines({ PatNum, Recalls = [] }: Answer, lists: Lists, today: Day): readonly RecallLine[] {
  return Recalls.filter((recall) => recall.PatNum === PatNum).map((recall) => ({
    RecallNum: recall.RecallNum ?? 0,
    type: lists.find("RecallTypes", "RecallTypeNum", recall.RecallTypeNum)?.Description ?? "",
    every: spokenInterval(recall.RecallInterval),
    due: date(recall.DateDue),
    isOverdue: isPast(recall.DateDue, today),
    scheduled: date(recall.DateScheduled) ? `Scheduled ${date(recall.DateScheduled)}` : "Not scheduled",
    notes: recallNotes(recall, lists),
  }));
}

/** Dan Pattern, DMD */
export const sourceName = ({ FName, MName, LName, Title }: ListRows["Referrals"]): string =>
  [[FName, MName, LName].filter(Boolean).join(" "), Title].filter(Boolean).join(", ");

/** What the practice calls one who is neither "to" nor "from": the name of the field on the page. */
export const customLabel = (lists: Lists): string =>
  lists
    .fields("PatientInformation")
    .find((one) => one.InternalName === "Referrals")
    ?.Description?.trim() ?? "";

export interface ReferralLine {
  RefAttachNum: number;
  name: string;
  kind: string;
  /** How far it is, of one to whom the patient was referred. */
  status: string;
  /** Phone number and notes, each on a line. */
  about: string;
}

export const kinds: Record<Schemas["ReferralType"], string> = {
  RefTo: "Referred To",
  RefFrom: "Referred From",
  RefCustom: "Referral",
};
export const statuses: Record<Schemas["ReferralToStatus"], string> = {
  None: "",
  Declined: "Declined",
  Scheduled: "Scheduled",
  Consulted: "Consulted",
  InTreatment: "In Treatment",
  Complete: "Complete",
};

/** All of them, in the patient's own order. */
export function referralLines({ RefAttaches = [] }: Answer, lists: Lists, custom = ""): readonly ReferralLine[] {
  return RefAttaches.toSorted((one, other) => (one.ItemOrder ?? 0) - (other.ItemOrder ?? 0)).map((one) => {
    const source = lists.find("Referrals", "ReferralNum", one.ReferralNum);
    const type = one.RefType ?? "RefTo";
    return {
      RefAttachNum: one.RefAttachNum ?? 0,
      name: source ? sourceName(source) : "",
      kind: (type === "RefCustom" && custom) || kinds[type],
      status: type === "RefTo" ? statuses[one.RefToStatus ?? "None"] : "",
      about: [phone(source?.Telephone ?? ""), source?.DisplayNote?.trim(), one.Note?.trim()].filter(Boolean).join("\n"),
    };
  });
}
