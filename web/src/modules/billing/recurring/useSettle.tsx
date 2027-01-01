// SPDX-License-Identifier: AGPL-3.0-or-later
// A charge in doubt: a person has looked it up at the card processor and says whether the card was charged.
import { useCallback, useState } from "react";
import { ApiError } from "../../../api/client";
import { isInDoubt, useSave } from "../../../app/saving";
import { useAsk, useChoose } from "../../../ui/Dialog";
import { TextField } from "../../../ui/Field";
import { wordsFor } from "../parts";
import { doubtText } from "./due";

export type Settled = { outcome: "Charged" | "NotCharged" } | { outcome: null; wrong?: string };
const most = 100;
const gone =
  "This charge isn't in your clinics any more, so it was not settled: its card was moved to another clinic or deleted. If it isn't in the list, ask somebody who sees all clinics to settle it.";

/** It keeps what is typed itself, as the question around it stands still. */
function NumberField({ onType }: { onType: (text: string) => void }) {
  const [text, setText] = useState("");
  return (
    <TextField
      label="Transaction number"
      maxLength={most}
      value={text}
      onChange={(next) => {
        setText(next);
        onType(next);
      }}
    />
  );
}

/** `later`: what happens when it was not charged, "It is charged now with the others." */
export function useSettle() {
  const ask = useAsk();
  const choose = useChoose();
  const { save } = useSave("resolveRecurringChargeInDoubt");
  return useCallback(
    async (RecurringChargeNum: number, name: string, card: string, later: string): Promise<Settled> => {
      const answer = await choose({
        title: "Was this card charged?",
        text: (
          <>
            <p>{doubtText(name, card, RecurringChargeNum)}</p>
            <p>{`If it was not charged: ${later} Cancel leaves it as it is, and it is not charged.`}</p>
          </>
        ),
        choices: [
          { value: "Charged", label: "It was charged" },
          { value: "NotCharged", label: "It was not charged" },
        ],
        // Enter would say that it was charged, and a charge that never happened would stand as one.
        isCareful: true,
      });
      if (answer === null) return { outcome: null };
      const outcome = answer as "Charged" | "NotCharged";
      let TransactionId = "";
      if (outcome === "Charged") {
        const isGiven = await ask({
          title: "The processor's transaction number of the charge",
          text: (
            <NumberField
              onType={(text) => {
                TransactionId = text.trim();
              }}
            />
          ),
          yes: "Settle",
        });
        if (!isGiven) return { outcome: null };
        if (TransactionId === "") return { outcome: null, wrong: "Not settled: the transaction number is missing." };
      }
      const saved = await save({
        Path: { RecurringChargeNum },
        Body: { Outcome: outcome, ...(outcome === "Charged" && { TransactionId }) },
      });
      if (saved.ok) return { outcome };
      if (saved.error instanceof ApiError && saved.error.status === 404) return { outcome: null, wrong: gone };
      if (isInDoubt(saved.error))
        return {
          outcome: null,
          wrong: "No answer came, so the charge in doubt may be settled by now. Refresh before you settle it again.",
        };
      return { outcome: null, wrong: `${name}: ${wordsFor(saved.error)} The charge stays in doubt.` };
    },
    [ask, choose, save],
  );
}
