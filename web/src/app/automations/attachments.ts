// SPDX-License-Identifier: AGPL-3.0-or-later
// After a completion the provider is asked at once for what the payers want with the claim, for all procedures that were completed together, as
// ProcedureAttachmentsPromptL of the Windows app does. Only the procedure's own provider is asked: everybody else finds it in the work list, and so
// does he what he leaves for later.
import { ask, currentSession } from "../../api/client";
import type { Schemas } from "../../api/types";
import type { ListRows } from "../lists";
import { hasFeature } from "../picking/server";

/** The provider that the signed-in user is. Nobody else is asked, so nothing is read for them. */
export const ownProvNum = (users: readonly Pick<ListRows["Userods"], "UserNum" | "ProvNum">[]): number | null =>
  users.find(({ UserNum }) => UserNum === currentSession()?.User.UserNum)?.ProvNum || null;

/** Those of them that wait for this provider. Where it can't be read nobody is stopped: the work list has them too. */
export async function waitingFor(
  ProvNum: number,
  ProcNums: readonly number[],
  parts: Schemas["SystemCapabilities"]["Parts"],
): Promise<readonly number[]> {
  if (!hasFeature(parts, "/procedurelogs", "ProcedureAttachments")) return [];
  const answers = await Promise.all(
    ProcNums.map((ProcNum) =>
      ask("getProcedureAttachments", { Path: { ProcNum } }).then(
        ({ data }) => data,
        () => null,
      ),
    ),
  );
  return answers.flatMap((one) =>
    one && one.ProvNum === ProvNum && (one.State === "Needed" || one.State === "Draft") ? [one.ProcNum] : [],
  );
}
