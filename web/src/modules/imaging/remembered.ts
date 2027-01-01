// SPDX-License-Identifier: AGPL-3.0-or-later
// What stays when one goes to another patient or module and comes back, as long as this person is signed in: only numbers of categories, a width,
// how one looks at images, and how one scans.
import { currentSession } from "../../api/client";
import type { ScanColor, ScanWanted } from "../../api/scans";
import { type AidsInUse, SPOT_RADIUS } from "../../ui/image-viewer/aids";
import { AT_FIRST, type ShownLayers } from "./changes/layers";
import type { FolderHandle } from "./watching/folder";

interface Remembered {
  session: string | undefined;
  category: number | null;
  /** What was opened or closed here; the rest is as the person has it in the Windows app. */
  opened: ReadonlyMap<number, boolean>;
  /** How wide the list was made here. */
  width: number | null;
  /** The magnifying glass and the spotlight. */
  aids: Pick<AidsInUse, "magnifier" | "hasSpot" | "radius">;
  /** The color of the next drawing on an image. */
  drawColor: number | null;
  /** Behind its texts. Without one it goes by their color. */
  drawGround: number | null;
  /** Which drawings show. */
  layers: ShownLayers;
  /** The practice's setting for it was looked at. After that it is as the person has it. */
  hasLayers: boolean;
  /** The folder of Import Automatically. Not where it is: the browser doesn't say that. */
  folder: FolderHandle | null;
  /** How one scanned last: the scanner, which of its ways, and what was asked of it. */
  scan: { scanner?: string; source?: number; color?: ScanColor; resolution?: number; size: ScanWanted["Size"] };
}

const nothing: Omit<Remembered, "session"> = {
  category: null,
  opened: new Map(),
  width: null,
  aids: { magnifier: 0, hasSpot: false, radius: SPOT_RADIUS },
  drawColor: null,
  drawGround: null,
  layers: AT_FIRST,
  hasLayers: false,
  folder: null,
  scan: { size: "Letter" },
};
let kept: Remembered = { session: undefined, ...nothing };

export function remembered(): Remembered {
  const session = currentSession()?.SessionId;
  if (kept.session !== session) kept = { session, ...nothing };
  return kept;
}

export function remember(what: Partial<Omit<Remembered, "session">>): void {
  kept = { ...remembered(), ...what };
}
