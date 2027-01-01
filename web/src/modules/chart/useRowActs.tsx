// SPDX-License-Identifier: AGPL-3.0-or-later
// From an entry of the menu to what it does: a save, a question, or a panel. The same entries stand behind "..." of a row, behind the right
// click, and the first of them in the bar for marked rows.
import { type ReactNode, useCallback, useRef } from "react";
import { useSidePanel } from "../../app/panel";
import { useOpenPanel } from "../../app/panels";
import { useOpenPaper } from "../../app/paper";
import { useRights } from "../../app/rights";
import { useSession } from "../../app/session";
import { Button } from "../../ui/Button";
import { type Day, useToday } from "../../ui/dates";
import { MenuButton, type MenuEntries } from "../../ui/Menu";
import { EditAllPanel } from "./acts/EditAllPanel";
import { useActs } from "./acts/useActs";
import { VisitsPanel } from "./acts/VisitsPanel";
import type { Step } from "./automations/steps";
import { useBeforeAfter } from "./beforeAfter";
import { codesOf } from "./enter/useEntering";
import type { Lists } from "./lists";
import type { Live } from "./live";
import { GroupNotePanel, NewGroupNote } from "./note/GroupNotePanel";
import { maySignNotes } from "./note/rights";
import { SignPanel } from "./note/SignPanel";
import type { Wanted } from "./paper/body";
import { type Action, type ActionId, groupNoteOf, rowMenu } from "./rowMenu";
import type { Line } from "./rows";

/** Those that stand in the bar themselves, in the old order of the buttons above the list. */
const inBar: readonly ActionId[] = ["setComplete", "groupNote", "sign", "editAll", "delete"];
export function useRowActs({
  live,
  lists,
  PatNum,
  isAudit,
  shown,
  day,
  onOpen,
  onCompleted,
  onGone,
  onPrint,
  onAddProcedure,
}: {
  live: Live;
  lists: Lists;
  PatNum: number;
  isAudit: boolean;
  shown: readonly Line[];
  /** The date that is chosen in Enter Treatment. Null: today. */
  day: Day | null;
  onOpen: (line: Line) => void;
  /** Something was completed: what the practice has set up for that happens now. */
  onCompleted: (steps: readonly Step[]) => void;
  /** The marked rows may not be there any more. */
  onGone: () => void;
  onPrint: (wanted: Wanted) => Promise<void>;
  /** The list of all codes, for what is chosen in Enter Treatment. */
  onAddProcedure: () => void;
}) {
  const acts = useActs();
  const { open } = useSidePanel();
  const { missing, missingAny } = useRights();
  const { User } = useSession().session;
  const openPaper = useOpenPaper();
  const openPanel = useOpenPanel();
  const today = useToday();

  const run = async (id: ActionId, lines: readonly Line[]) => {
    const keys = lines.map(({ key }) => key);
    const show = (panel: ReactNode, name: string) => void open(panel, { name: `${name} ${keys.join()}` });
    const [line] = lines;
    if (!line && id !== "groupNote") return;
    switch (id) {
      case "open":
      case "append":
        if (line) onOpen(groupNoteOf(lines) ?? line);
        break;
      case "autoNote":
      case "editAutoNote": {
        const note = groupNoteOf(lines);
        if (note) openGroupNote(note, id === "autoNote" ? "new" : "open");
        break;
      }
      case "groupNote":
        show(<NewGroupNote live={live} PatNum={PatNum} lines={lines} />, "new group note");
        break;
      case "printRoutingSlip": {
        const layout = lists.routingSlip ? { SheetDefNum: lists.routingSlip.SheetDefNum } : { BuiltIn: "RoutingSlip" };
        if (!line) break;
        // A slip for today, filled from what the records say now. Nothing of it is stored.
        openPaper({
          paper: { Sheet: { ...layout, PatNum, AptNum: line.row.ObjectNum } },
          title: "Routing Slip",
          log: [
            {
              Kind: "Sheet",
              PatNum,
              Date: today,
              ...(lists.routingSlip ? { SheetDefNum: lists.routingSlip.SheetDefNum } : { Name: "Routing Slip" }),
            },
          ],
        });
        break;
      }
      case "printNotes":
        await onPrint({ kind: "ProgressNotes" });
        break;
      case "printDay":
        if (line?.day) await onPrint({ kind: "HospitalDayReport", day: line.day });
        break;
      case "newLetter":
        void openPanel("letters", { PatNum, tab: "merge" });
        break;
      // All three are in its properties: the file goes out to Word from there, and comes back as the next version.
      case "editLetter":
      case "letterProperties":
      case "deleteLetter":
        if (line) void openPanel("letters", { DocNum: line.row.ObjectNum });
        break;
      case "sign":
        show(<SignPanel live={live} keys={keys} isAudit={isAudit} />, "sign");
        break;
      case "editAll":
        show(<EditAllPanel live={live} keys={keys} />, "edit all");
        break;
      case "viewVisits":
        show(<VisitsPanel live={live} keys={keys} isAudit={isAudit} />, "visits");
        break;
      case "setComplete":
        if (line?.row.ObjectType === "Appointment") {
          // All that is on it, as before, also what was completed already.
          const on = [...live.get().lines.values()].flatMap(({ row }) =>
            row.Procedure?.AptNum === line.row.ObjectNum ? [row.Procedure] : [],
          );
          if (await acts.completeAppointment(line))
            onCompleted([
              { Trigger: "ApptComplete" },
              {
                Trigger: "ProcedureComplete",
                ProcCodes: codesOf(on, lists),
                ProcNums: [...live.get().lines.values()].flatMap(({ row }) =>
                  row.Procedure?.AptNum === line.row.ObjectNum ? row.ObjectNum : [],
                ),
              },
            ]);
        } else if (line?.row.ObjectType === "Task") await acts.finishTask(line);
        else {
          const completed = await acts.setStatus(lines, "C", day, lists);
          if (completed)
            onCompleted([
              {
                Trigger: "ProcedureComplete",
                ProcCodes: codesOf(completed, lists),
                ProcNums: completed.flatMap(({ ProcNum }) => ProcNum ?? []),
              },
            ]);
        }
        break;
      case "setExistingCurrent":
        await acts.setStatus(lines, "EC", day, lists);
        break;
      case "setExistingOther":
        await acts.setStatus(lines, "EO", day, lists);
        break;
      case "addProcedure":
        onAddProcedure();
        break;
      case "attachLabFee":
        await acts.attachLabFee(lines, lists);
        break;
      case "detachLabFee":
        if (line) await acts.detachLabFee(line);
        break;
      case "groupVisits":
        await acts.groupVisits(lines);
        break;
      case "delete":
        if (await acts.remove(lines)) onGone();
        break;
      default:
        break;
    }
  };

  const entriesOf = (lines: readonly Line[]): readonly (Action | "line")[] =>
    rowMenu(lines, { lists, isAudit, missing, missingAny, maySign: maySignNotes(lists, User.UserNum), shown });
  const withBeforeAfter = useBeforeAfter(PatNum);
  const inMenu = (entries: readonly (Action | "line")[], lines: readonly Line[]): MenuEntries => {
    const own = entries.map((entry) =>
      entry === "line"
        ? entry
        : {
            text: entry.text,
            needs: entry.needs,
            why: entry.why,
            isDanger: entry.id === "delete",
            ...(entry.id === "open" && { keys: "Enter" }),
            onSelect: () => void run(entry.id, lines),
          },
    );
    return withBeforeAfter(own, lines);
  };

  // The list keeps what it is given, so it gets one function for good, which asks the one of now.
  const now = useRef({ entriesOf, inMenu });
  now.current = { entriesOf, inMenu };
  const menu = useCallback(
    (lines: readonly Line[]): MenuEntries => now.current.inMenu(now.current.entriesOf(lines), lines),
    [],
  );

  const bar = (lines: readonly Line[]): ReactNode => {
    const entries = entriesOf(lines);
    const isOwn = (entry: Action | "line"): entry is Action => entry !== "line" && inBar.includes(entry.id);
    const own = entries.filter(isOwn).toSorted((one, other) => inBar.indexOf(one.id) - inBar.indexOf(other.id));
    // A permission that is missing is said in the menu, where there is room for its name.
    const buttons = own.filter(({ needs }) => !needs);
    return (
      <>
        {buttons.map(({ id, text, why }) => (
          <Button key={id} busy={acts.isSaving} onPress={() => void run(id, lines)} {...(why && { why })}>
            {text}
          </Button>
        ))}
        <MenuButton
          icon="more"
          iconOnly
          entries={inMenu(
            entries.filter((entry) => entry === "line" || !buttons.includes(entry)),
            lines,
          )}
        >
          More for the selected rows
        </MenuButton>
      </>
    );
  };

  const openGroupNote = (line: Line, composes?: "new" | "open") => {
    const { ObjectNum } = line.row;
    void open(
      <GroupNotePanel live={live} PatNum={PatNum} ProcNum={ObjectNum} isAudit={isAudit} composes={composes} />,
      { name: `chart ${line.key} ${composes ?? ""}` },
    );
  };
  return { menu, bar, openGroupNote, newGroupNote: () => void run("groupNote", []) };
}
