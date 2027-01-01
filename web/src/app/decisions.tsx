// SPDX-License-Identifier: AGPL-3.0-or-later
// Decision support: the practice's rules about problems, medications, allergies and vital signs. The API says which rules hold; here they
// are shown before something is saved, to those who are to see them.
import { useCallback } from "react";
import { ask as askApi } from "../api/client";
import type { Schemas } from "../api/types";
import { useAsk } from "../ui/Dialog";
import { useApi } from "./data";
import styles from "./decisions.module.css";

type Entered = Schemas["EnteredForRules"];
type Rule = Schemas["MatchedRule"];
const switches = {
  Problem: "ProblemCDS",
  Medication: "MedicationCDS",
  RxNorm: "MedicationCDS",
  Allergy: "AllergyCDS",
  LabResult: "LabTestCDS",
  VitalSign: "VitalCDS",
} as const;

/** Each rule once, though it may hold for several of the things that are entered. */
const rulesIn = (answer: Schemas["MatchedRules"]): Rule[] => [
  ...new Map(answer.Items.flatMap(({ Rules }) => Rules).map((rule) => [rule.EhrTrigger.EhrTriggerNum, rule])).values(),
];

export function Rules({ rules }: { rules: readonly Rule[] }) {
  return (
    <dl className={styles.rules}>
      {rules.map(({ EhrTrigger, InterventionMessage }) => (
        <div key={EhrTrigger.EhrTriggerNum}>
          <dt>{InterventionMessage}</dt>
          <dd>{EhrTrigger.Instructions}</dd>
          {EhrTrigger.Bibliography && <dd className={styles.quiet}>{EhrTrigger.Bibliography}</dd>}
        </div>
      ))}
    </dl>
  );
}

/** `if (await mayGoOn([{ Kind: "Problem", DiseaseDefNum, IsNew: true }], "Add")) ...`: true at once for who sees no rules, and when none holds. */
export function useDecisions(PatNum: number): (entered: readonly Entered[], yes: string) => Promise<boolean> {
  const ask = useAsk();
  const UserNum = useApi("getAuthMe", {}).data?.data.User?.UserNum;
  const { data, refetch } = useApi(
    "listCDSPermissions",
    { Query: { UserNum: UserNum ?? 0 } },
    { isOn: UserNum !== undefined, old: { types: ["cdspermission.*"] } },
  );
  return useCallback(
    async (entered, yes) => {
      try {
        // Nobody is passed over because they were quicker than the answer.
        const answered = data ?? (await refetch({ cancelRefetch: false, throwOnError: true })).data;
        const own = answered?.data.Items[0];
        const Items = entered.filter(({ Kind }) => own?.ShowCDS && Kind in switches && own[switches[Kind as never]]);
        if (Items.length === 0) return true;
        const { data: answer } = await askApi("matchEhrTriggers", { Body: { PatNum, Items } });
        const rules = rulesIn(answer);
        if (rules.length === 0) return true;
        return await ask({ title: "Decision support", text: <Rules rules={rules} />, yes, no: "Cancel" });
      } catch {
        return await ask({
          title: "The decision support rules couldn't be asked",
          text: "Nobody knows now whether one of the practice's rules holds for this.",
          yes,
          no: "Cancel",
          isCareful: true,
        });
      }
    },
    [PatNum, data, refetch, ask],
  );
}
