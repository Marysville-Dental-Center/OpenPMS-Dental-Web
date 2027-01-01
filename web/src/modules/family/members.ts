// SPDX-License-Identifier: AGPL-3.0-or-later
// The rows of Family Members.
import type { Schemas } from "../../api/types";
import type { Day } from "../../ui/dates";
import type { Lists } from "./lists";
import { recallDue } from "./recalls";
import { age, isPast, nameLF } from "./words";

export interface MemberRow {
  PatNum: number;
  name: string;
  position: string;
  gender: string;
  status: string;
  age: string;
  years: number | null;
  recall: Day | null;
  isOverdue: boolean;
  isGuarantor: boolean;
  isShown: boolean;
}

/** In the order of the answer, without who is deleted, and without who was merged unless it is the one on the page. */
export function memberRows(answer: Schemas["FamilyModule"], lists: Lists, today: Day): readonly MemberRow[] {
  return answer.Family.Members.flatMap((member) => {
    const { PatNum = 0 } = member;
    const facts = answer.MemberFacts.find((one) => one.PatNum === PatNum);
    const isShown = PatNum === answer.PatNum;
    if (member.PatStatus === "Deleted" || (facts?.IsMerged && !isShown)) return [];
    const recall = recallDue(answer.Recalls ?? [], PatNum, lists);
    return {
      PatNum,
      name: nameLF(member),
      position: member.Position ?? "",
      gender: member.Gender ?? "",
      status: member.PatStatus ?? "",
      age: facts ? age(facts) : "",
      years: facts?.AgeYears ?? null,
      recall,
      isOverdue: isPast(recall, today),
      isGuarantor: PatNum === answer.Family.Guarantor,
      isShown,
    };
  });
}
