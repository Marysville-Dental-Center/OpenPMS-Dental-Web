// SPDX-License-Identifier: AGPL-3.0-or-later
// Family Members as cards: the guarantor first, each with one line about the person, and with what can be done for this member.
import type { Schemas } from "../../api/types";
import { elsewhere } from "../../app/otherProgram";
import type { Rights } from "../../app/rights";
import type { Blocked } from "../../ui/Button";
import type { Day } from "../../ui/dates";
import type { Lists } from "./lists";
import { type MemberRow, memberRows } from "./members";
import { date, gender, nameFL } from "./words";

type Answer = Schemas["FamilyModule"];

export interface MemberCard extends MemberRow {
  /** First name first, as one says it. */
  fullName: string;
  firstName: string;
  /** "12y 7m · Male · Child · Patient" */
  line: string;
  recallDay: string;
}

/** 49 years, and for a child 12y 7m. */
const spokenAge = ({ age, years }: MemberRow): string => (years !== null && years >= 18 ? `${age} years` : age);

export function memberCards(answer: Answer, lists: Lists, today: Day): readonly MemberCard[] {
  return memberRows(answer, lists, today)
    .toSorted((one, other) => Number(other.isGuarantor) - Number(one.isGuarantor))
    .map((row) => {
      const member = answer.Family.Members.find((one) => one.PatNum === row.PatNum) ?? {};
      return {
        ...row,
        fullName: nameFL(member),
        firstName: member.Preferred || member.FName || "",
        line: [spokenAge(row), gender(member.Gender), row.position, row.status].filter(Boolean).join(" · "),
        recallDay: date(row.recall),
      };
    });
}

export const memberActionNames = [
  "Edit patient",
  "Family relationships",
  "Set Guarantor",
  "Move to another family",
  "Delete",
] as const;
export type MemberActionName = (typeof memberActionNames)[number];
export interface MemberAction extends Blocked {
  name: MemberActionName;
}

const first = "Make another member the guarantor first.";

/** Why it can't be done for this member, whatever one may do. Each of these is also refused by the API. */
function reason(name: MemberActionName, member: MemberCard, answer: Answer, isElsewhere: boolean): string | undefined {
  if (isElsewhere && name === "Delete") return elsewhere;
  if (!member.isGuarantor) return undefined;
  const others = answer.Family.Members.filter((one) => one.PatNum !== member.PatNum && one.PatStatus !== "Deleted");
  if (name === "Set Guarantor") return `${member.firstName} is the guarantor already.`;
  if (name === "Delete") return others.length > 0 ? first : undefined;
  if (name !== "Move to another family") return undefined;
  const isHead = answer.Family.SuperFamily === member.PatNum;
  if (isHead && (answer.SuperFamilyMembers ?? []).some((one) => one.PatNum !== member.PatNum))
    return "Remove all other members from the super family first.";
  // Who was merged into another chart goes along with the guarantor.
  const isMerged = (PatNum: number | undefined) =>
    answer.MemberFacts.some((one) => one.PatNum === PatNum && one.IsMerged);
  return others.some((one) => !isMerged(one.PatNum)) ? first : undefined;
}

/** The menu of one member, always whole. A missing permission comes before the reason, as the Windows app asks. */
export function memberActions(
  member: MemberCard,
  answer: Answer,
  missing: Rights["missing"],
  isElsewhere = false,
): readonly MemberAction[] {
  const locked = missing("PatientEdit");
  const isLocked = Boolean(locked.needs || locked.why);
  return memberActionNames.map((name) => {
    if (isLocked) return { name, ...locked };
    const why = reason(name, member, answer, isElsewhere);
    return why ? { name, why } : { name };
  });
}
