// SPDX-License-Identifier: AGPL-3.0-or-later
// What these pages can't print yet. Each button stands in its place and says where it is. What the web server draws already (claims, statements,
// deposit slips) goes by `useOpenPaper`.
import type { MenuEntry } from "../../ui/Menu";

export type Paper = "blank claim" | "labels" | "era" | "message" | "billing list" | "deposit slip" | "accounts";

const notYet = "In the Windows app.";
/** Why it can't be printed here yet. */
export const paperOff = (_kind: Paper): string => notYet;
export const paperEntry = (kind: Paper, text: string): MenuEntry => ({
  text,
  icon: "print",
  why: paperOff(kind),
  onSelect: () => {},
});
