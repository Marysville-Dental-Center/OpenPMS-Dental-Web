// SPDX-License-Identifier: AGPL-3.0-or-later
// A save that the API answers with a question: it is asked, and the save sent again with the answer, until there are no more.
import { createElement, Fragment, type ReactNode, useCallback } from "react";
import { ApiError } from "../api/client";
import type { Operations } from "../api/types";
import { useAsk, useChoose } from "../ui/Dialog";
import { givenBefore, isInDoubt, type Question, questionOf, rememberGiven, type Saved } from "./saving";

/** By the code of the question, the value of the choice. Most know only Yes and No; some have more, such as "WaitingToSend" or "Print". */
export type Answers<Value extends string = "Yes" | "No"> = Record<string, Value>;

/**
 * Where Yes does something a second time that was done already, or may have been, or takes money off an account for good: No is the usual answer, and
 * Enter gives it. Only these: where there are too many, nobody reads them.
 */
const careful: ReadonlySet<string> = new Set([
  // A claim goes to the payer.
  "may_be_with_payer",
  "sent_today",
  // A payment of an insurance is posted.
  "era_claim_already_entered",
  "era_same_payment_other_era",
  // The two above know only what was entered from an ERA. A payment that somebody typed from the payer's paper has no link to one, so when its ERA
  // comes later these are the only warnings before the same money is entered again: that it is a supplemental payment, and that the sums differ.
  "era_supplemental",
  "era_eob_totals",
  // A drug is prescribed or printed that the patient is allergic to.
  "rx_allergy",
  // A card is charged.
  "same_amount_today",
  "page_may_be_paid",
  "terminal_clear",
  "procedure_on_other_card",
  // Sales tax, and the finance charges of all accounts, are added.
  "sales_tax_exists",
  "charged_recently",
  // A payment goes though its card stays charged, or a procedure loses its adjustments.
  "card_transaction",
  "adjustments_deleted",
]);

/** More than any operation asks. It ends also when a server asks the same thing again and again. */
const most = 20;

const isYesOrNo = (values: readonly string[]) => values.every((value) => value === "Yes" || value === "No");

/**
 * `const { saved, answers } = await saveAsking((Answers) => save({ Path, Body: { ...body, Answers } }, options))`. Who answered "No" to
 * something that the save depends on gets a refusal with the code `cancelled`: nothing was saved, and there is nothing to say about it. So
 * it is for a question with more choices (`saveAsking<"sendClaims", "Send" | "Print" | ...>`) that somebody closed without one.
 * `above`: what the page knows to the question, or shows of its amounts. It is read before the server's words.
 *
 * Without an answer at the end, it remembers what was said: exactly the same save once more, with the same version, goes with the same answers, and
 * nobody is asked a second time about what may be done already.
 */
export function useSaveAsking() {
  const ask = useAsk();
  const choose = useChoose();
  return useCallback(
    async <N extends keyof Operations, Value extends string = "Yes" | "No">(
      send: (answers: Answers<Value>) => Promise<Saved<N>>,
      above?: (question: Question) => ReactNode,
    ): Promise<{ saved: Saved<N>; answers: Answers<Value> }> => {
      const answers: Answers<Value> = {};
      /** The answer to the first try: by that the save is known again. */
      let first: Saved<N> | undefined;
      for (let count = 0; ; count++) {
        let saved = await send({ ...answers });
        first ??= saved;
        // The very same, whose answer got lost: with the same answers it has the same key, and the server says what became of the first.
        const before = saved.ok ? undefined : givenBefore(saved.error);
        if (before) {
          saved = await send({ ...(before as Answers<Value>) });
          // When it asks, it wasn't done: then everything is asked anew.
          if (saved.ok || !questionOf(saved.error)) Object.assign(answers, before);
          else continue;
        }
        if (!saved.ok && isInDoubt(saved.error) && Object.keys(answers).length > 0) rememberGiven(first, answers);
        const question = saved.ok ? undefined : questionOf(saved.error);
        if (!question || question.code in answers || count >= most) return { saved, answers };
        const { code, choices } = question;
        const text = withAbove(above?.(question), question.text);
        const title = "One question";
        if (isYesOrNo(choices.map((one) => one.value))) {
          const label = (value: string) => choices.find((one) => one.value === value)?.label ?? value;
          const isYes = await ask({ title, text, yes: label("Yes"), no: label("No"), isCareful: careful.has(code) });
          answers[code] = (isYes ? "Yes" : "No") as Value;
          continue;
        }
        const chosen = await choose({
          title,
          text,
          // The dialog has a Cancel of its own, and where one has to be careful "No" is the same: nothing is done.
          choices: choices.filter(({ value, label }) => label !== "Cancel" && !(value === "No" && careful.has(code))),
          isCareful: careful.has(code),
        });
        // Nothing was written before the question, so leaving it leaves all as it was.
        if (chosen === null) return { saved: { ok: false, error: cancelled() }, answers };
        answers[code] = chosen as Value;
      }
    },
    [ask, choose],
  );
}

const withAbove = (above: ReactNode, text: string): ReactNode =>
  above
    ? createElement(
        Fragment,
        null,
        createElement(typeof above === "string" ? "p" : "div", null, above),
        createElement("p", null, text),
      )
    : text;

const cancelled = () => new ApiError({ type: "", title: "Canceled", status: 409, code: "cancelled" }, null);
export const isCancelled = (error: unknown): boolean => error instanceof ApiError && error.code === "cancelled";
