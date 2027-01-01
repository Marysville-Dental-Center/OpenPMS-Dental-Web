// SPDX-License-Identifier: AGPL-3.0-or-later
import { useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { ask } from "../../../api/client";
import type { Operations } from "../../../api/types";
import { useSave } from "../../../app/saving";
import { screensOf } from "../claims/saves";

export function useAutoOrthoSaves() {
  const memory = useQueryClient();
  const { save: writeNote } = useSave("updatePatientNote");
  const { save: writePlan } = useSave("updatePatPlan");
  return useMemo(() => {
    const options = (etag: string | undefined) => ({
      ...(etag && { etag }),
      screens: screensOf(memory, "getAccountModule"),
    });
    const note = async (PatNum: number, Body: Operations["updatePatientNote"]["Body"], etag: string | undefined) => {
      const saved = await writeNote({ Path: { PatNum }, Body }, options(etag));
      if (saved.ok) void memory.invalidateQueries({ queryKey: ["getPatientNote"] });
      return saved;
    };
    return {
      note,
      /** Default, which asks for nothing: whatever stands there now. */
      noteNow: async (PatNum: number, Body: Operations["updatePatientNote"]["Body"]) => {
        try {
          const { etag } = await ask("getPatientNote", { Path: { PatNum } });
          return await note(PatNum, Body, etag ?? undefined);
        } catch (error) {
          return { ok: false as const, error };
        }
      },
      plan: async (PatPlanNum: number, Body: Operations["updatePatPlan"]["Body"], etag: string | undefined) => {
        const saved = await writePlan({ Path: { PatPlanNum }, Body }, options(etag));
        // Family shows the coverage too, and the API says so itself to the pages that are open.
        if (saved.ok) void memory.invalidateQueries({ queryKey: ["getPatPlan"] });
        return saved;
      },
    };
  }, [memory, writeNote, writePlan]);
}
