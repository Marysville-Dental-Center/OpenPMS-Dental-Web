// SPDX-License-Identifier: AGPL-3.0-or-later
// The program links that the practice has put on a page. A web address opens from here as well; the helper opens no programs.
import type { Blocked } from "../ui/Button";
import type { MenuEntry } from "../ui/Menu";
import type { ListRows } from "./lists";

const startsProgram: Blocked = { why: "Opens only from the Windows app" };

/** Of a link that the practice has made itself. Nothing when it is a program, or wants more of the patient than the number. */
export function webAddress({ ProgName, Path = "" }: Partial<ListRows["Programs"]>, PatNum: number): string | undefined {
  if (ProgName || !/^(?:https?:\/\/|www\.)/i.test(Path.trim())) return undefined;
  const address = Path.trim()
    .replace(/^www\./i, "http://$&")
    .replaceAll("[PatNum]", String(PatNum));
  return /\[\w+\]/.test(address) || !URL.canParse(address) ? undefined : address;
}

/** Of one toolbar of the Windows app, in its order. Those that are turned off aren't there. */
export const programLinks = (
  {
    ToolButItems,
    Programs,
  }: { ToolButItems: readonly ListRows["ToolButItems"][]; Programs: readonly ListRows["Programs"][] },
  toolbar: ListRows["ToolButItems"]["ToolBar"],
  PatNum: number,
): readonly MenuEntry[] =>
  ToolButItems.flatMap((item): readonly MenuEntry[] => {
    const program = Programs.find((one) => one.ProgramNum === item.ProgramNum);
    if (item.ToolBar !== toolbar || !program?.Enabled) return [];
    const address = webAddress(program, PatNum);
    const entry = { text: item.ButtonText, icon: "open" } as const;
    return address
      ? [{ ...entry, onSelect: () => window.open(address, "_blank", "noopener,noreferrer") }]
      : [{ ...entry, ...startsProgram, onSelect: () => {} }];
  });
