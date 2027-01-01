// SPDX-License-Identifier: AGPL-3.0-or-later
// The saves of the family's two notes. Each stands in a record with much else, so its version says little: the text that somebody began with is
// compared with the one that is stored, and the save goes with the version of that reading.
import { useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { ask } from "../../api/client";
import { changedElsewhere } from "../../app/begun";
import { useSave } from "../../app/saving";
import { screensOf } from "./claims/saves";
import { withLines } from "./words";

/** `urgent`: FamFinUrgNote of the guarantor. `financial`: FamFinancial of the guarantor's note. */
export type FamilyNote = "urgent" | "financial";

export function useNoteSaves() {
  const memory = useQueryClient();
  const { save: writePatient } = useSave("updatePatient");
  const { save: writeNote } = useSave("setPatientNoteFamilyFinancial");
  return useMemo(
    () =>
      async (
        of: FamilyNote,
        PatNum: number,
        { text, before }: { text: string; before: string },
      ): Promise<{ ok: true } | { ok: false; error: unknown; theirs?: string }> => {
        const Path = { PatNum };
        const screens = screensOf(memory, "getAccountModule");
        const old = (theirs: string) => {
          void memory.invalidateQueries({ queryKey: ["getAccountModule"] });
          // It says so already, as after one's own save whose answer got lost.
          if (theirs === withLines(text)) return { ok: true as const };
          return { ok: false as const, error: changedElsewhere, theirs };
        };
        try {
          if (of === "urgent") {
            const { data, etag } = await ask("getPatient", { Path });
            const stored = withLines(data.FamFinUrgNote ?? "");
            if (stored !== before) return old(stored);
            return await writePatient({ Path, Body: { FamFinUrgNote: text } }, { ...(etag && { etag }), screens });
          }
          const { data, etag } = await ask("getPatientNote", { Path });
          const stored = withLines(data.FamFinancial ?? "");
          if (stored !== before) return old(stored);
          return await writeNote({ Path, Body: { FamFinancial: text } }, { ...(etag && { etag }), screens });
        } catch (error) {
          return { ok: false, error };
        }
      },
    [memory, writePatient, writeNote],
  );
}
