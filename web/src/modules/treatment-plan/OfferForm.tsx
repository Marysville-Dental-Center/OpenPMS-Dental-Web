// SPDX-License-Identifier: AGPL-3.0-or-later
// Before the tablet goes to the patient: among which plans they may choose.
import { useState } from "react";
import { mostHanded } from "../../api/client";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { CheckField } from "../../ui/Field";
import { dollars } from "../../ui/money";
import { headingOf, type Option } from "./HandedPlan";
import styles from "./Sign.module.css";

export type Offered = readonly [Option, ...Option[]];

/** Not one whose rows the page hasn't read: nobody could see what it is. The one that is open comes first, and always goes along. */
export const canBeOffered = ([own, ...others]: Offered): Offered => [
  own,
  ...others.filter(({ plan }) => !plan.IsRowsLeftOut),
];

export function OfferForm({
  options,
  onHand,
  onClose,
}: {
  options: Offered;
  onHand: (offered: Offered) => void;
  onClose: () => void;
}) {
  const all = canBeOffered(options);
  const [own, ...others] = all;
  const [chosen, setChosen] = useState<ReadonlySet<number>>(
    () => new Set(all.slice(0, mostHanded).map(({ plan }) => plan.TreatPlanNum)),
  );
  const change = (number: number) => {
    const next = new Set(chosen);
    if (!next.delete(number)) next.add(number);
    setChosen(next);
  };
  const isFull = chosen.size >= mostHanded;
  const offered: Offered = [own, ...others.filter(({ plan }) => chosen.has(plan.TreatPlanNum))];
  return (
    <Dialog
      title="Hand to patient"
      onClose={onClose}
      buttons={
        <>
          <Button kind="primary" onPress={() => onHand(offered)}>
            Hand over
          </Button>
          <Button onPress={onClose}>Cancel</Button>
        </>
      }
    >
      <p>Among which plans may the patient choose?</p>
      <div className={styles.offers}>
        {all.map((one) => {
          const { TreatPlanNum } = one.plan;
          const isOn = chosen.has(TreatPlanNum);
          return (
            <CheckField
              key={TreatPlanNum}
              label={`${headingOf(one)}, ${dollars(one.estimate.patient / 100)}${one === own ? " (open now)" : ""}`}
              checked={isOn}
              readOnly={one === own || (isFull && !isOn)}
              onChange={() => change(TreatPlanNum)}
            />
          );
        })}
      </div>
      {all.length > mostHanded && <p>Five at most.</p>}
      {all.length < options.length && <p>Plans that aren't read here are left out. Open one of them to offer it.</p>}
      <p className={styles.quiet}>
        The patient's signature on one marks all other open saved plans as declined, also those that aren't offered
        here.
      </p>
    </Dialog>
  );
}
