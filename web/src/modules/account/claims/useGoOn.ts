// SPDX-License-Identifier: AGPL-3.0-or-later
// What comes after a new claim was saved or taken back (making.ts): the next claim, Allocate Unearned, the claims of the other plans, and at
// last the account. The page of the claim begins it, and the page of Allocate Unearned takes it up again.
import { useQueryClient } from "@tanstack/react-query";
import { useTell } from "../../../app/notice";
import { troubleOf } from "../../../app/problems";
import { isCancelled } from "../../../app/questions";
import { asksUnearned, type Making, messagesOf, next, othersDone, unearnedDone } from "./making";
import { forgetMaking, keepMaking, useNewClaims } from "./saves";

const wordsOf = (error: unknown): string => {
  const { title, text } = troubleOf(error);
  return [title, text].filter(Boolean).join(". ");
};

/** Gives the address where one goes. `asks`: the practice wants to be asked about Unearned; `portion`: what the patient owes of the claim. */
export function useGoOn(PatNum: number) {
  const memory = useQueryClient();
  const tell = useTell();
  const { create } = useNewClaims();
  return async (from: Making, { asks = false, portion = 0 } = {}): Promise<string> => {
    let now = from;
    const heard: { kind: "danger" | "info"; text: string }[] = [];
    const go = (address: string) => {
      // One word takes the place of the one before, so all is told at once.
      if (heard.length > 0)
        tell({
          kind: heard.some(({ kind }) => kind === "danger") ? "danger" : "info",
          text: heard.map(({ text }) => text).join(" "),
        });
      return address;
    };
    for (;;) {
      const step = next(now);
      if (step.do === "open") {
        keepMaking(memory, now);
        return go(`/claims/${step.ClaimNum}`);
      }
      if (step.do === "nothing") {
        forgetMaking(memory);
        return go(`/patients/${PatNum}/account`);
      }
      if (step.do === "unearned") {
        now = unearnedDone(now);
        if (!asksUnearned(asks, now.unearned, portion)) continue;
        keepMaking(memory, now);
        return go(`/payments/new?patient=${PatNum}&allocate=1`);
      }
      const made = await create(step.body);
      if (made.ok) heard.push(...messagesOf(made.data));
      else if (!isCancelled(made.error))
        heard.push({ kind: "danger", text: `The claims of the other plans: ${wordsOf(made.error)}` });
      now = othersDone(now);
    }
  };
}
