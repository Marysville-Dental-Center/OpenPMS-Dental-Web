// SPDX-License-Identifier: AGPL-3.0-or-later
// A layout as a paper, drawn by the web server as it prints, with the name of each field in its place. It is about nobody, so the audit trail
// gets no line.
import { later } from "../../../app/later";
import { type PaperProps, useOpenPaper } from "../../../app/paper";
import type { Blocked } from "../../../ui/Button";
import { type Def, isPaper } from "./sheets";

/** On as soon as the web server answers `GET /app/papers/SheetDefs/{SheetDefNum}`. */
export const layoutPaper = { isDrawn: false };

export function usePreview(): { blockedOf: (def: Def) => Blocked; show: (def: Def) => void } {
  const open = useOpenPaper();
  return {
    blockedOf: ({ SheetType }) => {
      if (!isPaper(SheetType)) return { why: "It arranges the Chart of the Windows app, and is no paper." };
      return layoutPaper.isDrawn ? {} : { why: later };
    },
    show: ({ SheetDefNum }) =>
      open({
        paper: { SheetDef: SheetDefNum },
        title: "Layout",
        log: [],
        note: "Each field shows its name. What a field gets when it is filled can be longer.",
      } satisfies PaperProps),
  };
}
