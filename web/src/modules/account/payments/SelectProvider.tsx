// SPDX-License-Identifier: AGPL-3.0-or-later
// Whose merchant number a CareCredit purchase goes by, where each provider has one of their own and the payment is for several (FormPayment.GetProvNum).
import { useState } from "react";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { PickField } from "../../../ui/PickField";

export interface ProviderChoice {
  choices: readonly { value: number; text: string }[];
  /** The patient's own, when it is one of them. */
  first: number | null;
}

export function SelectProvider({
  choices,
  first,
  onChoose,
}: ProviderChoice & {
  /** `null`: nobody, and nothing is begun. */
  onChoose: (ProvNum: number | null) => void;
}) {
  const [chosen, setChosen] = useState(first);
  return (
    <Dialog
      title="Select Provider"
      onClose={() => onChoose(null)}
      buttons={
        <>
          <Button
            kind="primary"
            {...(chosen === null && { why: "Select a provider first." })}
            onPress={() => onChoose(chosen)}
          >
            OK
          </Button>
          <Button onPress={() => onChoose(null)}>Cancel</Button>
        </>
      }
    >
      <p>The purchase goes to this provider's CareCredit account.</p>
      <PickField label="Provider" value={chosen} choices={choices} onChange={setChosen} />
    </Dialog>
  );
}
