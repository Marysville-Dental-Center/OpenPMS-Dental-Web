// SPDX-License-Identifier: AGPL-3.0-or-later
// The patient's plans as one chooses among them: beside each other, or as a menu when there are more than five.
import { shortDate } from "../../ui/dates";
import type { Plan } from "./answers";
import { chosenInstead, dayOf } from "./plans";

/** More than these are a menu. */
const most = 5;

export interface PlanChoice {
  TreatPlanNum: number;
  /** The plan's own heading. With its day where two have the same. */
  title: string;
  mark: "signed" | "declined" | null;
  /** What the list of plans had in its columns, for the hint and the menu: status, date, signed, declined and what was chosen instead. */
  about: string;
}
export interface PlanChoices {
  isMenu: boolean;
  /** In the old order: active, inactive, saved. */
  plans: readonly PlanChoice[];
}

/** `nameOf` writes the name of the one who is responsible. */
export function planChoices(
  plans: readonly Plan[],
  nameOf: (names: NonNullable<Plan["ResponsPartyName"]>) => string,
): PlanChoices {
  const heading = (plan: Plan) => plan.Heading.trim() || plan.TPStatus;
  const count = (title: string) => plans.filter((plan) => heading(plan) === title).length;
  const seen = new Map<string, number>();
  return {
    isMenu: plans.length > most,
    plans: plans.map((plan) => {
      const day = plan.TPStatus === "Saved" ? shortDate(plan.DateTP) : "";
      let title = heading(plan);
      if (count(title) > 1 && day) title = `${title} ${day}`;
      // Saved twice on one day, or two inactive ones with one name.
      const before = seen.get(title) ?? 0;
      seen.set(title, before + 1);
      if (before > 0) title = `${title} (${before + 1})`;
      const isDeclined = plan.DateTDeclined !== null;
      const instead = chosenInstead(plan, plans);
      const about = [
        plan.IsUnassigned ? `${plan.TPStatus}, for procedures on no other plan` : plan.TPStatus,
        day,
        plan.IsSignedByPatient && "signed by the patient",
        plan.IsSignedByPractice && "signed by the practice",
        isDeclined && `declined ${shortDate(dayOf(plan.DateTDeclined))}${instead && `, chose ${instead}`}`,
        plan.ResponsPartyName && `Resp Party ${nameOf(plan.ResponsPartyName)}`,
      ];
      return {
        TreatPlanNum: plan.TreatPlanNum,
        title,
        // As in the old list, only the patient's signature counts.
        mark: isDeclined ? "declined" : plan.IsSignedByPatient ? "signed" : null,
        about: about.filter(Boolean).join(", "),
      };
    }),
  };
}
