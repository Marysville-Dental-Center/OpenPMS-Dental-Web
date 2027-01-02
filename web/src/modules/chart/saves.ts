// SPDX-License-Identifier: AGPL-3.0-or-later
// What all saves of the Chart share: the screen that comes back with them, and the words for what went wrong.
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { useTell } from "../../app/notice";
import { troubleOf } from "../../app/problems";
import { isCancelled } from "../../app/questions";
import { isInDoubt, type Screen } from "../../app/saving";

/** What the API says was left undone, one sentence behind the other. */
export const withWarnings = (text: string, warnings: readonly string[] = []): string => [text, ...warnings].join(" ");

/** "1 procedure", "3 procedures". */
export const counted = (count: number, one: string, many = `${one}s`): string => `${count} ${count === 1 ? one : many}`;

export function useChartSaves() {
  const memory = useQueryClient();
  const tell = useTell();

  /** The Chart as it is asked for now. It comes with the answer of a save, so the page shows what was saved without another request. */
  const screens = useCallback(
    (): Screen[] =>
      memory
        .getQueryCache()
        .findAll({ queryKey: ["getChartModule"], type: "active" })
        // The older rows have a key of their own. What changed in them, the stream of events says.
        .filter(({ queryKey }) => queryKey.length === 2 && typeof queryKey[1] === "object")
        .map(({ queryKey }) => ({ name: "getChartModule", inputs: queryKey[1] }) as Screen),
    [memory],
  );

  /** And the group note that is open beside it. */
  const withNote = useCallback(
    (ProcNum: number): Screen[] => [...screens(), { name: "getProcedureGroupNote", inputs: { Path: { ProcNum } } }],
    [screens],
  );

  /** Everything of the Chart is read again. */
  const readAgain = useCallback(() => void memory.invalidateQueries({ queryKey: ["getChartModule"] }), [memory]);

  /** Says what went wrong with `what`, and shows the Chart as it is now. Nothing for what the person has cancelled. */
  const refused = useCallback(
    (what: string, error: unknown) => {
      if (isCancelled(error)) return;
      readAgain();
      const { title, text } = troubleOf(error);
      const head = isInDoubt(error) ? what : `${what}: nothing was saved`;
      tell({ kind: "danger", text: `${head}. ${title}. ${text}`.replaceAll("..", ".").trim() });
    },
    [readAgain, tell],
  );

  const done = useCallback(
    /** `isPartly`: something of it was not done. */
    (text: string, warnings: readonly string[] = [], isPartly = warnings.length > 0) =>
      tell({ kind: isPartly ? "warning" : "done", text: withWarnings(text, warnings) }),
    [tell],
  );

  return useMemo(
    () => ({ screens, withNote, readAgain, refused, done }),
    [screens, withNote, readAgain, refused, done],
  );
}
