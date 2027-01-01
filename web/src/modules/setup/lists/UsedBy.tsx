// SPDX-License-Identifier: AGPL-3.0-or-later
// The patients who have a carrier, a medication or a referral source.
import { useState } from "react";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { Button } from "../../../ui/Button";
import { faultText } from "../asking";
import styles from "./Lists.module.css";

/** What is shown of each, in this order. */
const useWords: Readonly<
  Record<"Carrier" | "Medication" | "Referral", Partial<Record<Schemas["RecordUseKind"], string>>>
> = {
  Carrier: { Subscribers: "Ins Plan Subscribers" },
  Medication: { Patients: "Patients", Allergies: "Patients with the allergy to it" },
  Referral: {
    ReferredTo: "Patients referred TO this referral",
    ReferredFrom: "Patients referred FROM this referral",
    Custom: "Patients with it as a custom referral",
  },
};

/** Who has it: how many, and their names when one asks. */
export function UsedBy({
  Kind,
  Num,
  title = "In Use By",
}: {
  Kind: keyof typeof useWords;
  Num: number;
  title?: string;
}) {
  const [isOpen, setOpen] = useState(false);
  const answer = useApi("listRecordUses", { Query: { Kind, Num } }, { old: { types: [] } });
  const few = 3;
  const uses = answer.data?.data.Uses.filter(({ Use }) => useWords[Kind][Use]) ?? [];
  return (
    <section aria-label={title}>
      <h3>{title}</h3>
      {answer.error && <p>{faultText(answer.error)}</p>}
      {uses.map(({ Use, Count, Items, HasMore }) => {
        const names = Items.map(
          ({ LName, FName, CarrierName }) => `${LName}, ${FName}${CarrierName ? ` (${CarrierName})` : ""}`,
        );
        const shown = isOpen ? names : names.slice(0, few);
        return (
          <div key={Use}>
            <p>{`${useWords[Kind][Use]}: ${Count}`}</p>
            {shown.length > 0 && (
              <ul className={styles.users}>
                {shown.map((name, at) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: two patients can have the same name
                  <li key={`${name} ${at}`}>{name}</li>
                ))}
              </ul>
            )}
            {isOpen && HasMore && <p>{`The first ${names.length} are here.`}</p>}
          </div>
        );
      })}
      {uses.some(({ Items }) => Items.length > few) && (
        <Button kind="link" onPress={() => setOpen(!isOpen)}>
          {isOpen ? "Show fewer" : "Show all"}
        </Button>
      )}
    </section>
  );
}
