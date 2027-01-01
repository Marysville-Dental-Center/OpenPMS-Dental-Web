// SPDX-License-Identifier: AGPL-3.0-or-later
// What can be done with the marked rows: the entries of the right-click menu in their old order and by their old names
// (menuProgRight_Popup, NoteRow_MenuPopup and ChartLetters_MenuPopup in the Windows app). An entry is there if it fits one of the marked
// rows at least, and grey with its reason unless it fits all. This goes by what stands in the rows and by the person's permissions. The rest
// (payments, claims, settings) is the API's to judge when it is asked, and it judges the permissions again.
import { hasPrompts } from "../../app/autoNotes";
import type { Rights } from "../../app/rights";
import type { Blocked } from "../../ui/Button";
import { completeIsOff } from "./enter/useEntering";
import type { Lists } from "./lists";
import type { Line } from "./rows";

export type ActionId =
  | "open"
  | "groupNote"
  | "autoNote"
  | "editAutoNote"
  | "append"
  | "addProcedure"
  | "sign"
  | "delete"
  | "setComplete"
  | "setExistingCurrent"
  | "setExistingOther"
  | "editAll"
  | "printNotes"
  | "printDay"
  | "detachLabFee"
  | "attachLabFee"
  | "printRoutingSlip"
  | "groupVisits"
  | "viewVisits"
  | "newLetter"
  | "editLetter"
  | "letterProperties"
  | "deleteLetter";

/** Grey where there is a reason or a permission is missing, and never simply gone for want of one. */
export interface Action extends Blocked {
  id: ActionId;
  /** As it is called in the Windows app. */
  text: string;
  /** For a button, where there is little room: the old name is its hint then. */
  short: string;
  /** For several rows too, and so in the bar that comes with them. */
  isForMany: boolean;
}

export interface About {
  lists: Lists;
  isAudit: boolean;
  missing: Rights["missing"];
  missingAny: Rights["missingAny"];
  /** Whether this user may sign notes at all. */
  maySign: boolean;
  /** All rows that show, for what goes by the day. */
  shown: readonly Line[];
}

const inAudit = "Not allowed in audit mode.";
const onlyOne = "Mark only one row.";

const isProcedure = ({ row }: Line) => row.Procedure !== undefined;
const isLocked = ({ row }: Line) => Boolean(row.Procedure?.IsLocked);
const isKind =
  (...kinds: readonly Line["row"]["ObjectType"][]) =>
  ({ row }: Line) =>
    kinds.includes(row.ObjectType);

const shorter: Partial<Record<ActionId, string>> = {
  open: "Open",
  autoNote: "Auto Note",
  append: "Append",
  addProcedure: "Add",
  sign: "Sign",
  setComplete: "Complete",
  setExistingCurrent: "Existing Current",
  setExistingOther: "Existing Other",
  printNotes: "Print",
  printDay: "Print Day",
  printRoutingSlip: "Routing Slip",
  groupVisits: "Group Visits",
  viewVisits: "View Visits",
  newLetter: "New Letter",
};

/** A group note marked alone. Its procedures are marked with it and don't count. */
export function groupNoteOf(lines: readonly Line[]): Line | undefined {
  const notes = lines.filter((line) => line.isGroupNote);
  const note = notes.length === 1 ? notes[0] : undefined;
  const own = note?.row.Procedure?.GroupProcNums ?? [];
  return note && lines.every((line) => line === note || own.includes(line.row.ObjectNum)) ? note : undefined;
}

const isPlainProcedure = (line: Line) => isProcedure(line) && !line.isGroupNote;

/** Completed, existing and locked ones stay, and what is on an ortho case or was paid for. */
function isDeletable({ row }: Line): boolean {
  const { Procedure: procedure } = row;
  if (procedure)
    return (
      !["C", "EC", "EO"].includes(procedure.ProcStatus) &&
      !procedure.IsLocked &&
      !procedure.IsOnOrthoCase &&
      !procedure.HasPaySplits
    );
  // A look into a monitoring program is never deleted.
  return row.ObjectType === "Sheet" || (row.ObjectType === "Rx" && (row.Rx?.RxType ?? "Rx") === "Rx");
}

const mayBecome = (status: "C" | "EC" | "EO") => (line: Line) => {
  const now = line.row.Procedure?.ProcStatus;
  return isPlainProcedure(line) && !isLocked(line) && now !== "D" && now !== status;
};

export const isLabFee = ({ row }: Line, lists: Lists): boolean =>
  Boolean(lists.code(row.Procedure?.CodeNum)?.IsCanadianLab);

const isCanada = (lists: Lists) => lists.pref("LanguageAndRegion").endsWith("CA");

/** One procedure and one or two lab fees for it. */
function isForLabFee(lines: readonly Line[], lists: Lists): boolean {
  if (lines.length < 2 || lines.length > 3 || !lines.every(isProcedure)) return false;
  return lines.filter((line) => !isLabFee(line, lists)).length === 1;
}

/** What it takes to change work that is done or existing: by its day, and for existing work by the day of its entry. */
function forChanging(
  { row }: Line,
  missing: Rights["missing"],
  ofCompleted: "ProcCompleteEdit" | "ProcCompleteStatusEdit",
): Blocked {
  const { ProcStatus, DateEntryC } = row.Procedure ?? {};
  const day = row.Date ?? undefined;
  if (ProcStatus === "C") return missing(ofCompleted, { day });
  return ProcStatus === "EC" || ProcStatus === "EO" ? missing("ProcExistingEdit", { day: DateEntryC ?? day }) : {};
}

function forDeleting({ row }: Line, missing: Rights["missing"]): Blocked {
  if (row.ObjectType === "Rx") return missing("RxEdit");
  if (row.ObjectType === "Sheet") return missing("SheetDelete");
  const { ProcStatus, DateEntryC } = row.Procedure ?? {};
  const isPlanned = ProcStatus === "TP" || ProcStatus === "TPi";
  return missing("ProcDelete", { day: (isPlanned ? DateEntryC : undefined) ?? row.Date ?? undefined });
}

const isBlocked = ({ needs, why }: Blocked) => Boolean(needs || why);
/** The first reason that there is. */
const firstOf = (...all: readonly Blocked[]): Blocked => all.find(isBlocked) ?? {};
const unless = (is: boolean, why: string): Blocked => (is ? {} : { why });

interface Fitting {
  id: ActionId;
  text: string;
  fits: (line: Line) => boolean;
  /** For which rows it is, where it doesn't fit all: "Only for ...". */
  which: string;
  staysInAudit?: boolean;
  /** The permission that it takes. */
  takes?: (line: Line) => Blocked;
}

export function rowMenu(
  lines: readonly Line[],
  { lists, isAudit, missing, missingAny, maySign, shown }: About,
): readonly (Action | "line")[] {
  const count = lines.length;
  const only = count === 1 ? lines[0] : undefined;
  const note = groupNoteOf(lines);
  const noAudit = unless(!isAudit, inAudit);

  const entry = (id: ActionId, text: string, blocked: Blocked = {}, isForMany = false): readonly Action[] => [
    { id, text, short: shorter[id] ?? text, isForMany, ...blocked },
  ];
  /** Nothing if it fits none of them. */
  const fitting = ({ id, text, fits, which, staysInAudit, takes }: Fitting): readonly Action[] => {
    const number = lines.filter(fits).length;
    if (number === 0) return [];
    const fitsAll = unless(number === count, `Only for ${which}.`);
    return entry(id, text, firstOf(staysInAudit ? {} : noAudit, fitsAll, ...(takes ? lines.map(takes) : [])), true);
  };

  // ---- Notes -------------------------------------------------------------------------------------------------------------------------

  /** A note is typed by who has one of the two: for all notes, or for one's own. */
  const typing = firstOf(noAudit, missingAny(["ProcedureNoteFull", "ProcedureNoteUser"]));
  const groupNote =
    count === 0
      ? entry("groupNote", "Group Note", noAudit, true)
      : fitting({
          id: "groupNote",
          text: "Group Note",
          fits: (line) => isPlainProcedure(line) && !isLocked(line) && line.row.Procedure?.ProcStatus !== "D",
          which: "procedures that aren't locked or deleted",
        });
  const signing = firstOf(
    noAudit,
    unless(maySign, "Notes can only be signed by providers."),
    unless(lines.some(isProcedure), "Mark a procedure or a group note."),
  );

  // ---- Statuses ----------------------------------------------------------------------------------------------------------------------

  const oldStatus = (line: Line) => forChanging(line, missing, "ProcCompleteStatusEdit");
  const complete = lines.some(isKind("Appointment", "Task"))
    ? entry(
        "setComplete",
        "Set Complete",
        firstOf(
          noAudit,
          unless(count === 1, "Only for procedures, or a single appointment or task."),
          only?.row.Appointment ? missing("AppointmentEdit") : {},
        ),
      )
    : fitting({
        id: "setComplete",
        text: "Set Complete",
        fits: mayBecome("C"),
        which: "procedures that aren't completed, locked or deleted",
        takes: (line) =>
          firstOf(
            unless(lists.isOn("AllowSettingProcsComplete"), completeIsOff),
            missing("ProcComplCreate"),
            oldStatus(line),
          ),
      });
  const existing = (id: ActionId, text: string, status: "EC" | "EO") =>
    fitting({
      id,
      text,
      fits: mayBecome(status),
      which: "procedures of another status that aren't locked",
      takes: oldStatus,
    });

  // ---- Printing, lab fees, visits, letters -------------------------------------------------------------------------------------------

  const doneDays = new Set(shown.filter((line) => line.row.Procedure?.ProcStatus === "C").map((line) => line.day));
  const printDay = fitting({
    id: "printDay",
    text: "Print Day for Hospital",
    fits: (line) => doneDays.has(line.day),
    which: "days with a completed procedure",
    staysInAudit: true,
  });
  const labFees = [
    ...fitting({
      id: "detachLabFee",
      text: "Detach Lab Fee",
      fits: (line) => Boolean(line.row.Procedure?.ProcNumLab),
      which: "attached lab fees",
      takes: () => unless(count === 1, onlyOne),
    }),
    ...(isForLabFee(lines, lists) ? entry("attachLabFee", "Attach Lab Fee", noAudit, true) : []),
  ];
  const groupVisits = fitting({
    id: "groupVisits",
    text: "Group for Multiple Visits",
    fits: (line) => isPlainProcedure(line) && !line.row.Procedure?.MultiVisit,
    which: "procedures that aren't in such a group",
  });
  const viewVisits = fitting({
    id: "viewVisits",
    text: "View Multivisit Group(s)",
    fits: (line) => Boolean(line.row.Procedure?.MultiVisit),
    which: "procedures in such a group",
    staysInAudit: true,
  });
  const letter = [
    ...entry("editLetter", "Edit Document", noAudit),
    ...entry("letterProperties", "Properties"),
    ...entry("deleteLetter", "Delete Chart Letter", noAudit),
  ];

  // ---- In the old order --------------------------------------------------------------------------------------------------------------

  const openText = note ? "Open Group Note..." : only && isProcedure(only) ? "Edit Procedure..." : "Open...";
  return [
    ...(only || note ? entry("open", openText, only && !note && isProcedure(only) ? noAudit : {}) : []),
    ...groupNote,
    ...(note && !isLocked(note) ? entry("autoNote", "Auto Note...", typing) : []),
    ...(note && !isLocked(note) && hasPrompts(note.note) ? entry("editAutoNote", "Edit Auto Note", typing) : []),
    ...(note && isLocked(note) ? entry("append", "Append...", typing) : []),
    ...entry("addProcedure", "Add Procedure...", noAudit),
    ...entry("sign", "Sign Note...", signing, true),
    "line",
    ...fitting({
      id: "delete",
      text: "Delete",
      fits: isDeletable,
      which: "what isn't completed, existing, locked or paid, for prescriptions and sheets",
      takes: (line) => forDeleting(line, missing),
    }),
    ...complete,
    ...existing("setExistingCurrent", "Set Existing Current", "EC"),
    ...existing("setExistingOther", "Set Existing Other", "EO"),
    ...fitting({
      id: "editAll",
      text: "Edit All",
      fits: (line) => isProcedure(line) && !isLocked(line),
      which: "procedures that aren't locked",
      takes: (line) => forChanging(line, missing, "ProcCompleteEdit"),
    }),
    ...entry("printNotes", "Print Progress Notes..."),
    ...(lists.isOn("EasyHideHospitals") ? [] : printDay),
    ...(isCanada(lists) ? labFees : []),
    ...(lines.some(isKind("Appointment"))
      ? entry("printRoutingSlip", "Print Routing Slip", firstOf(noAudit, unless(count === 1, onlyOne)))
      : []),
    ...(lines.filter(isProcedure).length > 1 ? groupVisits : []),
    ...viewVisits,
    "line",
    ...entry("newLetter", "New Chart Letter...", noAudit),
    ...(only && isKind("ChartLetter")(only) ? letter : []),
  ];
}
