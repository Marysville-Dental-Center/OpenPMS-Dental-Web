// SPDX-License-Identifier: AGPL-3.0-or-later
// What can be done on each card: its buttons, and the rest under "...". Without the permission a button goes there too and names it.
import type { Schemas } from "../../api/types";
import type { Rights } from "../../app/rights";
import type { Blocked } from "../../ui/Button";

type Answer = Schemas["FamilyModule"];

export const elsewhere = "Patients come from the other program.";

export interface CardAction extends Blocked {
  name: string;
}
export interface CardActions {
  buttons: readonly CardAction[];
  menu: readonly CardAction[];
}
export type CardName =
  "page" | "members" | "contact" | "insurance" | "information" | "super family" | "clones" | "payor types";

export interface CardSituation {
  missing: Rights["missing"];
  /** Another program sends the patients here, so none are added or deleted. */
  isElsewhere: boolean;
}

const isLocked = ({ needs }: Blocked): boolean => needs !== undefined;

function arrange(buttons: readonly CardAction[], menu: readonly CardAction[] = []): CardActions {
  return { buttons: buttons.filter((one) => !isLocked(one)), menu: [...menu, ...buttons.filter(isLocked)] };
}

/** In the order in which the Windows app has them. */
export function cardActions(answer: Answer, { missing, isElsewhere }: CardSituation): Record<CardName, CardActions> {
  const edit = missing("PatientEdit");
  // The permission comes before any other reason.
  const unless = (why: string | false | undefined, locked: Blocked = {}): Blocked =>
    locked.needs || locked.why ? locked : why ? { why } : {};
  const notHere = unless(isElsewhere && elsewhere, edit);

  const isCovered = (answer.Insurance ?? []).some((one) => one.PatNum === answer.PatNum && one.Items.length > 0);
  const hasDiscountPlan = Boolean(answer.DiscountPlanSub);
  const { SuperFamily } = answer.Family;
  const alone = !SuperFamily && "This patient is in no super family.";
  const isSingle = (answer.Clones ?? []).length < 2 && "This patient has no clones.";
  return {
    page: arrange([{ name: "Communication" }, { name: "Edit patient", ...edit }]),
    members: arrange([{ name: "Add", ...notHere }]),
    contact: arrange([{ name: "Edit", ...edit }]),
    insurance: arrange(
      [
        {
          name: "Add insurance",
          ...unless(hasDiscountPlan && "Cannot add insurance if patient has a discount plan."),
        },
      ],
      [
        { name: "Plans for Family" },
        { name: "Discount Plan", ...unless(isCovered && "Cannot add discount plan when patient has insurance.") },
        { name: "Drop Discount Plan", ...unless(!hasDiscountPlan && "This patient has no discount plan.") },
      ],
    ),
    information: arrange(
      [{ name: "Edit", ...edit }],
      [
        { name: "View SS#", ...missing("PatientSSNView") },
        { name: "View DOB", ...missing("PatientDOBView") },
        { name: "Workflow history" },
      ],
    ),
    "super family": arrange(
      [{ name: "Add", ...edit }],
      [
        {
          name: "Remove",
          ...unless(
            alone || (SuperFamily === answer.Family.Guarantor && "You cannot delete the head of a super family."),
            edit,
          ),
        },
        { name: "Disband", ...unless(alone, { ...edit, ...missing("SuperFamilyDisband") }) },
      ],
    ),
    clones: arrange(
      [{ name: "Add", ...notHere }],
      [
        { name: "Sync", ...unless(isSingle, notHere) },
        { name: "Break", ...unless(isSingle, notHere) },
      ],
    ),
    "payor types": arrange([{ name: "Add" }]),
  };
}
