// SPDX-License-Identifier: AGPL-3.0-or-later
// What the server can do beside what every one can. An earlier one doesn't list it, and then the page says so and sends nothing.
import { useApi } from "../../app/data";
import { canPick, hasFeature } from "../../app/picking/server";

export interface Can {
  /** The server has said what it can. */
  isKnown: boolean;
  /** Add Procs: the server makes the procedures of what was picked. */
  addsPicked: boolean;
  /** Save TP as of another day, or without maximum and deductible. */
  savesAsShown: boolean;
  /** Print TP, and the paper in Sign TP: the web server draws what the API has filled. */
  drawsPaper: boolean;
}

/** The web server draws the paper of what the API has filled. Off until it does; then this goes. */
const isPaperDrawn: boolean = false;

/** As long as it isn't known nothing is promised. */
export function useCan(): Can {
  const { data } = useApi("getCapabilities", {});
  const parts = data?.data.Parts ?? [];
  return {
    isKnown: data !== undefined,
    addsPicked: canPick(parts),
    savesAsShown: hasFeature(parts, "/treatplans", "SaveAsShown"),
    drawsPaper: isPaperDrawn && hasFeature(parts, "/sheets/Fill", "TreatPlanPaper"),
  };
}
