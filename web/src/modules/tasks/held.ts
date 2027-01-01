// SPDX-License-Identifier: AGPL-3.0-or-later
// What was cut or copied, as long as one is on the page, and putting it where one is now.
import { useState } from "react";
import { useTell } from "../../app/notice";
import { troubleOf } from "../../app/problems";
import { type Screen, useSave } from "../../app/saving";
import { useAsk } from "../../ui/Dialog";
import type { Practice, Tree } from "./answers";
import { practiceFilter } from "./filter";
import { afterPaste, asksForFilters, copyFault, filtersQuestion, type Held, pasteAt } from "./paste";
import type { Place } from "./question";
import { ask, codeOf } from "./reading";
import { allowsMultiple } from "./use";

export function useHeld({
  practice,
  tree,
  place,
  screens,
  isFiltered,
}: {
  practice: Practice;
  tree: Tree;
  place: Place;
  screens: readonly Screen[];
  isFiltered: boolean;
}) {
  const [held, setHeld] = useState<Held | null>(null);
  const tell = useTell();
  const sure = useAsk();
  const change = useSave("updateTask");
  const copy = useSave("copyTask");
  const move = useSave("moveTaskList");
  const many = allowsMultiple(practice);

  const hold = (next: Held): void => {
    const isCopy = "task" in next && !next.isCut;
    const fault = isCopy ? copyFault(next.task, many) : null;
    if (fault) tell({ kind: "warning", text: fault });
    else {
      setHeld(next);
      tell({ kind: "info", text: `${isCopy ? "Copied" : "Cut"}. Open a list and choose Paste.` });
    }
  };
  const paste = async (): Promise<void> => {
    if (!held) return;
    const pasting = pasteAt(held, place);
    if (pasting.kind === "no") return tell({ kind: "warning", text: pasting.why });
    if (pasting.kind === "nothing") return;
    let saved: { ok: true } | { ok: false; error: unknown };
    if (pasting.kind === "moveList") {
      const { TaskListNum } = pasting.inputs.Path;
      const filtering = { isPracticeFiltering: practiceFilter(practice.Prefs) !== "Disabled", isFiltered };
      const asks = asksForFilters(tree, TaskListNum, place.list, filtering);
      if (asks && !(await sure({ title: "Paste here?", text: filtersQuestion, yes: "Paste" }))) return;
      let { etag } = pasting;
      if (!etag) {
        const read = await ask("getTaskList", { Path: { TaskListNum } }).catch(() => null);
        etag = read?.etag ?? "";
      }
      const others: readonly Screen[] = [...screens, { name: "getTaskListTree", inputs: {} }];
      saved = await move.save(pasting.inputs, { etag, screens: others });
    } else
      saved =
        pasting.kind === "copy"
          ? await copy.save(pasting.inputs, { screens })
          : await change.save(pasting.inputs, { etag: pasting.etag, screens });
    if (saved.ok) return setHeld(afterPaste(held, many));
    const { title, text } = troubleOf(saved.error);
    const isAltered = pasting.kind === "move" && codeOf(saved.error) === "precondition_failed";
    tell({
      kind: "danger",
      text: isAltered
        ? "Not allowed to move because the task has been altered by someone else."
        : [title, text].filter(Boolean).join(". "),
    });
  };
  return { held, hold, paste };
}
