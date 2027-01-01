// SPDX-License-Identifier: AGPL-3.0-or-later
// A save in Setup that the API answers with a question about what uses the thing: asked in words, and sent again with the answer.

import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { ApiError } from "../../api/client";
import type { Operations } from "../../api/types";
import type { ListName } from "../../app/lists";
import { useTell } from "../../app/notice";
import { troubleOf } from "../../app/problems";
import type { Saved } from "../../app/saving";
import { useAsk } from "../../ui/Dialog";
import { changedSince } from "./draft";

/** What the API wants to know; the same request with it among `Confirm` is the answer yes. */
const reasonOf = (error: unknown): string | null =>
  error instanceof ApiError && error.code === "confirm_required" ? (error.problem.Reason ?? "") : null;

export const faultText = (error: unknown): string => {
  const { title, text } = troubleOf(error);
  return [title, text].filter(Boolean).join(". ");
};

/** `await confirming((Confirm) => save({ Path, Query: { Confirm }, Body }, { etag }), questions)`. Nothing when somebody said no. */
export function useConfirming() {
  const ask = useAsk();
  return useCallback(
    async <N extends keyof Operations>(
      send: (confirmed: readonly string[]) => Promise<Saved<N>>,
      /** The text, or what makes one of the answer: the API names whom it is about. */
      words: Readonly<Record<string, string | ((detail: string) => string)>>,
    ): Promise<Saved<N> | null> => {
      const confirmed: string[] = [];
      for (;;) {
        const saved = await send(confirmed);
        const reason = saved.ok ? null : reasonOf(saved.error);
        const word = reason !== null && !confirmed.includes(reason) ? words[reason] : undefined;
        if (saved.ok || reason === null || !word) return saved;
        const detail = saved.error instanceof ApiError ? (saved.error.problem.detail ?? "") : "";
        const text = typeof word === "string" ? word : word(detail);
        if (!(await ask({ title: "Please confirm", text, yes: "Continue", isCareful: true }))) return null;
        confirmed.push(reason);
      }
    },
    [ask],
  );
}

/** The lists of the practice are read again after a save of one's own; what others change says the stream. */
export function useListsAgain(): (...names: readonly ListName[]) => void {
  const memory = useQueryClient();
  return useCallback(
    (...names) => {
      for (const name of names) void memory.invalidateQueries({ queryKey: ["getReferenceData", name] });
    },
    [memory],
  );
}

/** Says what went wrong, and whether it went well. */
export function useSaid(): (
  /** A text: what is wrong, in words already. */
  saved: { ok: true } | { ok: false; error: unknown } | string | null,
  done?: string,
) => boolean {
  const tell = useTell();
  return useCallback(
    (saved, done) => {
      if (!saved) return false;
      if (typeof saved === "string") {
        tell({ kind: "danger", text: saved });
        return false;
      }
      if (!saved.ok) tell({ kind: "danger", text: faultText(saved.error) });
      else if (done) tell({ kind: "done", text: done });
      return saved.ok;
    },
    [tell],
  );
}

/** For a deletion: what goes is what the question was about, so nothing of the row may be another by now. */
export const versionShown = <Row extends object>(
  read: () => Promise<{ data: Row; etag: string | null }>,
  shown: Row,
): Promise<{ etag: string | null; fault: string | null }> => versionFor(read, shown, shown);

/**
 * A row's version just before it is saved, as the lists have none. What is about to be changed has to be still as it was shown: a colleague's
 * newer word isn't written over.
 */
export async function versionFor<Row extends object>(
  read: () => Promise<{ data: Row; etag: string | null }>,
  shown: Row,
  change: object,
): Promise<{ etag: string | null; fault: string | null }> {
  try {
    const { data, etag } = await read();
    const isOld = (Object.keys(change) as (keyof Row)[]).some(
      // A list may say more of a row than the row itself.
      (name) => name in data && JSON.stringify(data[name] ?? null) !== JSON.stringify(shown[name] ?? null),
    );
    return { etag, fault: isOld ? changedSince : null };
  } catch (error) {
    return { etag: null, fault: faultText(error) };
  }
}
