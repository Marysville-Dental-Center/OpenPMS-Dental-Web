// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from "react";
import { useTell } from "../../../app/notice";
import { faultText } from "../insurance/FamilyPanel";
import type { Lists } from "../lists";
import { type Joined, type Offer, offerFor } from "./SuperInsurance";

/** After families have joined: the panel goes on with the insurance of the super family's head, or closes where there is nothing to offer. */
export function useOffer(lists: Lists, onClose: () => void) {
  const [offer, setOffer] = useState<Offer | null>(null);
  const tell = useTell();
  const offerThen = async (head: number | null | undefined, families: readonly Joined[]) => {
    try {
      const next = await offerFor(head, families, lists);
      if (next) return setOffer(next);
    } catch (error) {
      const text = `The super family guarantor's insurance could not be read, so it was not offered. ${faultText(error)}`;
      tell({ kind: "warning", text });
    }
    onClose();
  };
  return { offer, offerThen };
}
