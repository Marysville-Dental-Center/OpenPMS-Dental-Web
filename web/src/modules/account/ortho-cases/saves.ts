// SPDX-License-Identifier: AGPL-3.0-or-later
// The saves of ortho cases. None charges anything: a case says what each procedure of the treatment costs once it is completed.
import { useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import type { Operations } from "../../../api/types";
import { screensNow, useSave } from "../../../app/saving";
import { screensOf } from "../claims/saves";

export function useCaseSaves() {
  const memory = useQueryClient();
  const { save } = useSave("saveOrthoCase", { record: "the ortho case" });
  const { save: activate } = useSave("activateOrthoCase");
  const { save: remove } = useSave("deleteOrthoCase");
  return useMemo(() => {
    const options = (etag?: string) => ({ ...(etag && { etag }), screens: screensOf(memory, "getAccountModule") });
    const then = <Result extends { ok: boolean }>(
      saved: Result,
      names: readonly string[] = ["getOrthoCaseEdit", "getAccountModule"],
    ): Result => {
      if (saved.ok) for (const name of names) void memory.invalidateQueries({ queryKey: [name] });
      return saved;
    };
    return {
      save: async (Body: Operations["saveOrthoCase"]["Body"], etag: string | undefined) =>
        then(await save({ Body }, options(etag))),
      activate: async (OrthoCaseNum: number) => then(await activate({ Path: { OrthoCaseNum } }, options())),
      remove: async (OrthoCaseNum: number, etag: string) =>
        then(
          await remove(
            { Path: { OrthoCaseNum } },
            { ...options(etag), deletes: screensNow(memory, ["getOrthoCaseEdit"]) },
          ),
          ["getAccountModule"],
        ),
    };
  }, [memory, save, activate, remove]);
}
