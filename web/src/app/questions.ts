// SPDX-License-Identifier: AGPL-3.0-or-later
// A save that the API answers with a question: it is asked, and the save sent again with the answer, until there are no more.
import { useCallback } from "react";
import { ApiError } from "../api/client";
import type { Operations } from "../api/types";
import { useAsk } from "../ui/Dialog";
import { questionOf, type Saved } from "./saving";

export type Answers = Record<string, "Yes" | "No">;

/** More than any operation asks. It ends also when a server asks the same thing again and again. */
const most = 20;

/**
 * `const { saved, answers } = await saveAsking((Answers) => save({ Path, Body: { ...body, Answers } }, options))`. Who answered "No" to
 * something that the save depends on gets a refusal with the code `cancelled`: nothing was saved, and there is nothing to say about it.
 */
export function useSaveAsking() {
  const ask = useAsk();
  return useCallback(
    async <N extends keyof Operations>(
      send: (answers: Answers) => Promise<Saved<N>>,
    ): Promise<{ saved: Saved<N>; answers: Answers }> => {
      const answers: Answers = {};
      for (let count = 0; ; count++) {
        const saved = await send({ ...answers });
        const question = saved.ok ? undefined : questionOf(saved.error);
        if (!question || question.code in answers || count >= most) return { saved, answers };
        const label = (value: string, otherwise: string) =>
          question.choices.find((one) => one.value === value)?.label ?? otherwise;
        const isYes = await ask({
          title: "One question",
          text: question.text,
          yes: label("Yes", "Yes"),
          no: label("No", "No"),
        });
        answers[question.code] = isYes ? "Yes" : "No";
      }
    },
    [ask],
  );
}

export const isCancelled = (error: unknown): boolean => error instanceof ApiError && error.code === "cancelled";
