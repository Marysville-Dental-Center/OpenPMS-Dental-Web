// SPDX-License-Identifier: AGPL-3.0-or-later
// Deletes what was just brought in, as Cancel in its details does.
import { useQueryClient } from "@tanstack/react-query";
import { type Answer, ApiError, ask } from "../../api/client";
import type { Schemas } from "../../api/types";
import { useSave } from "../../app/saving";
import { listOf, viewOf } from "./changes/shown";

/** Null: it is gone. `mountNum`: it lies in a mount. */
export function useTakeBack(patNum: number): (docNum: number, mountNum?: number) => Promise<{ error: unknown } | null> {
  const memory = useQueryClient();
  const { save: remove } = useSave("deleteDocument");
  return async (docNum, mountNum) => {
    const view = viewOf({ patNum, docNum });
    const queryKey = [view.name, view.inputs];
    const shown = mountNum === undefined ? listOf(patNum) : viewOf({ patNum, mountNum });
    try {
      // As it was seen last, so that nobody's change since goes with it.
      const seen = memory.getQueryData<Answer<Schemas["DocumentView"]>>(queryKey)?.data.ETag;
      const etag = seen ?? (await ask("getDocumentView", { Path: { DocNum: docNum } })).data.ETag;
      const gone = await remove(
        { Path: { DocNum: docNum }, Query: { Reason: "Cancelled" } },
        { etag, screens: [shown], deletes: [view] },
      );
      if (!gone.ok) throw gone.error;
    } catch (error) {
      // Somebody else was faster.
      if (error instanceof ApiError && error.status === 404) return null;
      // So that the next try goes by what is stored then.
      void memory.invalidateQueries({ queryKey, exact: true });
      return { error };
    }
    return null;
  };
}
