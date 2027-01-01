// SPDX-License-Identifier: AGPL-3.0-or-later
// Files that somebody has put into the patient's folder outside of the program become documents, and what lies in a category that is gone comes
// into the first one. After ControlImages.cs (ModuleSelected) and ImageStore.cs (AddMissingFilesToDatabase), which do it as somebody opens the images.
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { ask } from "../../api/client";
import { listOf } from "./changes/shown";
import { giveWindows, needsWindow } from "./firstWindows";

/** Once for each opening of the page, when its list is there. Nobody waits for it: the API looks through a folder, which can take long. */
export function useAdopted(patNum: number): void {
  const memory = useQueryClient();
  const isAsked = useRef(false);
  useEffect(() => {
    if (isAsked.current) return;
    isAsked.current = true;
    // It goes on when somebody leaves the page: what it files is filed.
    ask("adoptPatientFiles", { Body: { PatNum: patNum } }, { background: true, idempotencyKey: crypto.randomUUID() })
      .then(async ({ data }) => {
        if (data.Items.length === 0 && data.CountRecategorized === 0) return;
        const { name, inputs } = listOf(patNum);
        const readAgain = () => memory.invalidateQueries({ queryKey: [name, inputs], exact: true });
        await readAgain();
        // Another look is another small picture.
        if (await giveWindows(data.Items.filter(needsWindow).map(({ DocNum = 0 }) => DocNum))) await readAgain();
      })
      // Nobody has asked for it, and the next opening does it again.
      .catch(() => {});
  }, [memory, patNum]);
}
