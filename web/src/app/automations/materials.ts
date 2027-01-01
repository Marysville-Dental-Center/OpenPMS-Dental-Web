// SPDX-License-Identifier: AGPL-3.0-or-later
// What completed procedures took from the stock: where supplies are counted, the panel Materials Used opens once for all that wait for it, as
// MaterialsUsedL of the Windows app does after each completion. What isn't confirmed then stays on the list Awaiting Materials.
import { ask } from "../../api/client";
import type { ListRows } from "../lists";

export const countsStock = (
  settings: readonly Pick<ListRows["ForkSettings"], "SettingKey" | "SettingValue">[],
): boolean =>
  settings.some((one) => one.SettingKey.toLowerCase() === "inventorytrackingenabled" && one.SettingValue === "1");

/** Those of them that wait for their materials. */
export async function awaitingOf(ProcNums: readonly number[]): Promise<readonly number[]> {
  const { data } = await ask("getSupplyMaterials", { Query: { ProcNums: [...ProcNums] } });
  return data.Procs.filter((one) => one.IsAwaiting).map((one) => one.ProcNum);
}
