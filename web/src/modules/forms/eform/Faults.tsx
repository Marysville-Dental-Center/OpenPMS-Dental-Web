// SPDX-License-Identifier: AGPL-3.0-or-later
// What is missing on a form, each with a way to it.
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import styles from "./EForm.module.css";
import type { Fault } from "./rules";

export function Faults({ faults, onGo }: { faults: readonly Fault[]; onGo: (fault: Fault) => void }) {
  if (faults.length === 0) return null;
  return (
    <Bar kind="danger">
      {faults.length === 1
        ? "One answer is missing or isn't right yet:"
        : `${faults.length} answers are missing or aren't right yet:`}
      <ul className={styles.faults}>
        {faults.map((fault) => (
          <li key={fault.key}>
            <Button kind="link" onPress={() => onGo(fault)}>
              {fault.text}
            </Button>
          </li>
        ))}
      </ul>
    </Bar>
  );
}
