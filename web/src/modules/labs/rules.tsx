// SPDX-License-Identifier: AGPL-3.0-or-later
// Decision support for results: the practice's rules about them, shown to those who are to see them before anything is saved.
import { ask as askApi } from "../../api/client";
import { useApi } from "../../app/data";
import { useAsk } from "../../ui/Dialog";
import styles from "./Labs.module.css";
import type { Result } from "./results";

/** `if (await mayGoOn(results)) ...`: true at once for who sees no rules, and when none holds. */
export function useRules(PatNum: number): (entered: readonly Partial<Result>[]) => Promise<boolean> {
  const ask = useAsk();
  const UserNum = useApi("getAuthMe", {}).data?.data.User?.UserNum;
  const { data, refetch } = useApi(
    "listCDSPermissions",
    { Query: { UserNum: UserNum ?? 0 } },
    { isOn: UserNum !== undefined, old: { types: ["cdspermission.*"] } },
  );
  return async (entered) => {
    const yes = "Save";
    const no = "Go back";
    if (entered.length === 0) return true;
    try {
      // Nobody is passed over because they were quicker than the answer.
      const answered = data ?? (await refetch({ cancelRefetch: false, throwOnError: true })).data;
      const own = answered?.data.Items[0];
      if (!own?.ShowCDS || !own.LabTestCDS) return true;
      const Items = entered.map((one) => ({
        Kind: "LabResult" as const,
        IsNew: true,
        ObservationIdentifierID: one.ObservationIdentifierID ?? "",
        ObservationIdentifierIDAlt: one.ObservationIdentifierIDAlt ?? "",
        ObservationIdentifierText: one.ObservationIdentifierText ?? "",
        ObservationIdentifierTextAlt: one.ObservationIdentifierTextAlt ?? "",
        ObservationIdentifierTextOriginal: one.ObservationIdentifierTextOriginal ?? "",
      }));
      const { data: answer } = await askApi("matchEhrTriggers", { Body: { PatNum, Items } });
      const rules = new Map(
        answer.Items.flatMap(({ Rules }) => Rules).map((rule) => [rule.EhrTrigger.EhrTriggerNum, rule]),
      );
      if (rules.size === 0) return true;
      return await ask({
        title: "Decision support",
        text: [...rules.values()].map(({ EhrTrigger, InterventionMessage }) => (
          <div key={EhrTrigger.EhrTriggerNum} className={styles.rule}>
            <strong>{InterventionMessage}</strong>
            <p>{EhrTrigger.Instructions}</p>
            {EhrTrigger.Bibliography && <small>{EhrTrigger.Bibliography}</small>}
          </div>
        )),
        yes,
        no,
      });
    } catch {
      return await ask({
        title: "The decision support rules couldn't be asked",
        text: "Nobody knows now whether one of the practice's rules holds for these results.",
        yes,
        no,
        isCareful: true,
      });
    }
  };
}
