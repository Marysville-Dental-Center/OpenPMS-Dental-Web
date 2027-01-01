// SPDX-License-Identifier: AGPL-3.0-or-later
// The program links that the practice has put on this page. A web address opens from here as well; the helper opens no programs.
import type { ListRows } from "../../app/lists";
import type { MenuEntry } from "../../ui/Menu";
import { startsProgram } from "./later";
import type { Lists } from "./lists";

/** Of a link that the practice has made itself. Nothing when it is a program, or wants more of the patient than the number. */
export function webAddress({ ProgName, Path = "" }: Partial<ListRows["Programs"]>, PatNum: number): string | undefined {
  if (ProgName || !/^(?:https?:\/\/|www\.)/i.test(Path.trim())) return undefined;
  const address = Path.trim()
    .replace(/^www\./i, "http://$&")
    .replaceAll("[PatNum]", String(PatNum));
  return /\[\w+\]/.test(address) || !URL.canParse(address) ? undefined : address;
}

export const programLinks = (lists: Lists, PatNum: number): readonly MenuEntry[] =>
  lists.all("ToolButItems").flatMap((item): readonly MenuEntry[] => {
    const program = lists.find("Programs", "ProgramNum", item.ProgramNum);
    if (item.ToolBar !== "FamilyModule" || !program?.Enabled) return [];
    const address = webAddress(program, PatNum);
    const entry = { text: item.ButtonText, icon: "open" } as const;
    return address
      ? [{ ...entry, onSelect: () => window.open(address, "_blank", "noopener,noreferrer") }]
      : [{ ...entry, ...startsProgram, onSelect: () => {} }];
  });
