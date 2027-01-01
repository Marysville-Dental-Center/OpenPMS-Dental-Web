// SPDX-License-Identifier: AGPL-3.0-or-later
// What these pages print once the web server draws it. Until then each button stands in its place and says where it is. They all ask here, so
// that they begin to work together.
import type { MenuEntry } from "../../ui/Menu";

export type Paper =
  "claim" | "blank claim" | "labels" | "era" | "message" | "billing list" | "deposit slip" | "accounts";

const notYet = "In the Windows app.";
/** Why it can't be printed here yet. */
export const paperOff = (_kind: Paper): string => notYet;
export const paperEntry = (kind: Paper, text: string): MenuEntry => ({
  text,
  icon: "print",
  why: paperOff(kind),
  onSelect: () => {},
});
