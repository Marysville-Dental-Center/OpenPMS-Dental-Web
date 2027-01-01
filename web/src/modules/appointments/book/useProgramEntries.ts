// SPDX-License-Identifier: AGPL-3.0-or-later
// The program links that the practice has put on the toolbar of the appointments, and Rapid Call (ControlAppt.LayoutToolBar).
import { useLists } from "../../../app/lists";
import { usePatient } from "../../../app/patient";
import { programLinks, webAddress } from "../../../app/program-links";
import type { MenuEntries } from "../../../ui/Menu";

const needed = ["ToolButItems", "Programs"] as const;

/** Nothing while the lists are on their way: the book doesn't wait for them. */
export function useProgramEntries(): MenuEntries {
  const { lists } = useLists(...needed);
  const { PatNum } = usePatient();
  if (!lists) return [];
  // An address that names the patient opens for nobody else.
  const wantsPatient = new Set(
    lists.Programs.filter((one) => webAddress(one, 1) !== undefined && /\[PatNum\]/.test(one.Path ?? "")).flatMap(
      ({ ProgramNum }) =>
        lists.ToolButItems.filter((item) => item.ProgramNum === ProgramNum).map(({ ButtonText }) => ButtonText),
    ),
  );
  const links = programLinks(lists, "ApptModule", PatNum ?? 0).map((entry) =>
    PatNum === null && "text" in entry && wantsPatient.has(entry.text)
      ? { ...entry, why: "Please select a patient first." }
      : entry,
  );
  const hasRapidCall = lists.Programs.some((one) => one.ProgName === "RapidCall" && one.Enabled);
  const entries = [
    ...links,
    ...(hasRapidCall ? [{ text: "Rapid Call", why: "Opens only from the Windows app", onSelect: () => {} }] : []),
  ];
  return entries.length > 0 ? ["line", ...entries] : [];
}
