// SPDX-License-Identifier: AGPL-3.0-or-later
// What the server can do beside what every one can. An earlier one doesn't list it, and then the page says so and sends nothing.
import { useApi } from "../../app/data";
import { canPick, hasFeature } from "../../app/picking/server";

export interface Can {
  /** Add Procs: the server makes the procedures of what was picked. */
  addsPicked: boolean;
  /** Save TP as of another day, or without maximum and deductible. */
  savesAsShown: boolean;
  /** Print TP, and the paper in Sign TP: the web server draws what the API has filled. */
  drawsPaper: boolean;
}

/**
 * The feature by which the server says that `fillSheet` fills the paper of a treatment plan, on `/sheets`. The specification has no name for it
 * yet; until it stands here, the page offers no such paper.
 */
const paperFeature: string | null = null;

/** As long as it isn't known nothing is promised. */
export function useCan(): Can {
  const parts = useApi("getCapabilities", {}).data?.data.Parts ?? [];
  return {
    addsPicked: canPick(parts),
    savesAsShown: hasFeature(parts, "/treatplans", "SaveAsShown"),
    drawsPaper: paperFeature !== null && hasFeature(parts, "/sheets", paperFeature),
  };
}
