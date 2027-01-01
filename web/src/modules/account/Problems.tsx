// SPDX-License-Identifier: AGPL-3.0-or-later
// Procedures that stand on a claim and aren't completed. The bar stays as long as there are some.
import type { Schemas } from "../../api/types";
import { useOpenPanel } from "../../app/panels";
import { toothShown } from "../../app/teeth";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import styles from "./Account.module.css";
import { procedureName } from "./entry-words";
import type { Lists } from "./lists";
import { date } from "./words";

type Procs = NonNullable<Schemas["AccountModule"]["ProblemProcs"]>;

export function Problems({ procedures = [], lists }: { procedures: Procs | undefined; lists: Lists }) {
  const openPanel = useOpenPanel();
  if (procedures.length === 0) return null;
  return (
    <Bar kind="warning">
      <div className={styles.problems}>
        <p>
          The following procedure(s) are incomplete and attached to claim(s). It is recommended that all procedures
          attached to claims be completed:
        </p>
        <ul>
          {procedures.map((one) => {
            const tooth = toothShown(one.ToothNum, lists.numbering);
            const words = [date(one.ProcDate), tooth && `#${tooth}`, procedureName(one, lists)]
              .filter(Boolean)
              .join(" ");
            return (
              <li key={`${one.ClaimNum} ${one.ProcNum}`}>
                <Button kind="subtle" onPress={() => void openPanel("procedure", { ProcNum: one.ProcNum })}>
                  {words}
                </Button>
              </li>
            );
          })}
        </ul>
      </div>
    </Bar>
  );
}
