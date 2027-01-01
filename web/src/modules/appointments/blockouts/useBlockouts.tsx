// SPDX-License-Identifier: AGPL-3.0-or-later
// What one can do at a time in the book: the old menu of blockouts, in its order (ControlAppt.ContrApptPanel_ApptMainAreaRightClicked).
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { wordsFor } from "../../../app/form";
import { isPrefOn, useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { isCancelled, useSaveAsking } from "../../../app/questions";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { type Blocked, blockedText } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { type Day, longDate, timeText } from "../../../ui/dates";
import type { MenuEntries, MenuEntry } from "../../../ui/Menu";
import { type Block, type BookLists, bookLists, minutesOf, type Operatory } from "../book/answers";
import { stepOf } from "../book/Book";
import type { Held } from "../book/useHold";
import { screensOf } from "../saved";
import { BlockoutPanel, NewBlockoutPanel } from "./BlockoutPanel";
import { CopyPanel } from "./CopyPanel";
import {
  type Action,
  asapSlotAt,
  blockoutsAt,
  blocksScheduling,
  clinicName,
  clinicsOf,
  hourFrom,
  isNeverCopied,
  keep,
  outsideOf,
  type Spot,
  timeOf,
  typeOf,
  typesFor,
  useCopied,
  whyNone,
  whyNot,
  whyNotOpen,
} from "./rules";

const midnight = 24 * 60;
const empty = Object.fromEntries(bookLists.map((name) => [name, []])) as unknown as BookLists;
const lengthOf = (one: Pick<Block, "StartTime" | "StopTime">) => minutesOf(one.StopTime) - minutesOf(one.StartTime);

/** Every blockout of a day, of a clinic or of one operatory is taken away, as far as this person may. */
export function useClearing() {
  const memory = useQueryClient();
  const tell = useTell();
  const ask = useAsk();
  const clearing = useSave("clearBlockouts");
  const clear = async (
    question: string,
    text: string,
    Body: { SchedDate: Day; OperatoryNum?: number; ClinicNum?: number },
  ) => {
    if (!(await ask({ title: question, text, yes: "Clear", isDanger: true }))) return;
    const saved = await clearing.save({ Body }, { screens: screensOf(memory) });
    if (!saved.ok) {
      tell({ kind: "danger", text: wordsFor(saved.error) });
      return;
    }
    const { CountSkipped = 0 } = saved.data;
    tell(
      CountSkipped > 0
        ? {
            kind: "warning",
            text: `${CountSkipped} ${CountSkipped === 1 ? "blockout was" : "blockouts were"} not cleared because you do not have permission for their blockout type.`,
          }
        : { kind: "done", text: "The blockouts are cleared" },
    );
  };
  const outside = "This may include blockouts not shown in the current appointment view.";
  return {
    ofDay: (day: Day) => clear("Clear all blockouts for day?", `${longDate(day)}. ${outside}`, { SchedDate: day }),
    ofClinic: (day: Day, ClinicNum: number, name: string) =>
      clear(`Clear all blockouts for day for clinic: ${name}?`, `${longDate(day)}. ${outside}`, {
        SchedDate: day,
        ClinicNum,
      }),
    ofOperatory: (day: Day, OperatoryNum: number, name: string) =>
      clear("Clear all blockouts for day, this operatory only?", `${longDate(day)}, ${name}.`, {
        SchedDate: day,
        OperatoryNum,
      }),
  };
}
export type Clearing = ReturnType<typeof useClearing>;

type MovedTo = Pick<Held, "kind" | "day" | "operatory" | "start" | "length">;
export interface BlockoutsOptions {
  blocks: readonly Block[];
  /** Not yet while they are read: then there is nothing to do. */
  lists: BookLists | undefined;
  view: number;
  /** The operatories that it shows. */
  shown: readonly Operatory[];
  /** Operatories in which this person sees nothing. */
  notShown: readonly number[];
}

export function useBlockouts({ blocks, lists: given, view, shown, notShown }: BlockoutsOptions) {
  const memory = useQueryClient();
  const tell = useTell();
  const ask = useAsk();
  const router = useRouter();
  const saveAsking = useSaveAsking();
  const { open } = useSidePanel();
  const { missing } = useRights();
  const copied = useCopied().one;
  const clearing = useClearing();
  const creating = useSave("createBlockout");
  const deleting = useSave("deleteBlockout");
  const logging = useSave("logBlockoutCopied");
  const moving = useSave("moveBlockout");
  const lists = given ?? empty;
  const step = stepOf(lists);
  const hasClinics = !isPrefOn(lists.Prefs, "EasyNoClinics");
  const { lists: more } = useLists("Clinics");

  const nameOf = (one: Pick<Block, "BlockoutType">) => typeOf(lists, one.BlockoutType)?.ItemName ?? "Blockout";
  const opName = (number: number) => lists.Operatories.find((one) => one.OperatoryNum === number)?.OpName ?? "";
  const refused = (error: unknown) => {
    if (!isCancelled(error)) tell({ kind: "danger", text: wordsFor(error) });
  };

  const edit = ({ ScheduleNum }: Pick<Block, "ScheduleNum">) =>
    void open(<BlockoutPanel ScheduleNum={ScheduleNum} notShown={notShown} />, { name: `blockout ${ScheduleNum}` });
  const add = ({ day, operatory, minutes }: Spot) =>
    void open(<NewBlockoutPanel at={{ day, operatory, ...hourFrom(minutes, step) }} notShown={notShown} />);
  const copy = async (one: Block) => {
    const saved = await logging.save({ Path: { ScheduleNum: one.ScheduleNum } });
    if (!saved.ok) {
      refused(saved.error);
      return;
    }
    keep({ one });
    tell({ kind: "done", text: `${nameOf(one)} is copied. Paste it from the menu of a free time.` });
  };
  const remove = async (one: Block, Source: "Cut" | "Delete") => {
    const isCut = Source === "Cut";
    const outside = outsideOf([one], shown, lists.Operatories);
    const gone = isCut
      ? "Cut takes it out of those too, and Paste puts it in one operatory only."
      : "Delete takes it out of those too.";
    const where =
      outside.length === 0
        ? "It is deleted in all of its operatories."
        : `This blockout is also in operatories that this view does not show: ${outside.join(", ")}. ${gone}`;
    const isSure =
      (isCut && outside.length === 0) ||
      (await ask({
        title: isCut ? "Cut Blockout?" : "Delete Blockout?",
        text: `${nameOf(one)}, ${timeText(minutesOf(one.StartTime))}. ${where}`,
        yes: isCut ? "Cut" : "Delete",
        isDanger: true,
      }));
    if (!isSure) return;
    const saved = await deleting.save(
      { Path: { ScheduleNum: one.ScheduleNum }, Body: { Source } },
      { etag: one.ETag, screens: screensOf(memory) },
    );
    if (!saved.ok) {
      refused(saved.error);
      return;
    }
    if (Source === "Cut") keep({ one });
    tell({
      kind: "done",
      text: `${nameOf(one)} is ${Source === "Cut" ? "cut. Paste it from the menu of a free time." : "deleted"}`,
    });
  };
  const removeSlot = async (one: Block) => {
    const isSure = await ask({
      title: "Delete Online Scheduling ASAP Blockout?",
      text: "This could cause messages to not be sent. Are you sure?",
      yes: "Delete",
      isDanger: true,
    });
    if (!isSure) return;
    const saved = await deleting.save(
      { Path: { ScheduleNum: one.ScheduleNum }, Body: { Source: "Delete" } },
      { etag: one.ETag, screens: screensOf(memory) },
    );
    if (saved.ok) tell({ kind: "done", text: "The Online Scheduling ASAP Blockout is deleted" });
    else refused(saved.error);
  };
  /**
   * Where the practice lets a new one take the place of others, these are deleted in all of their operatories. The server asks about that, but
   * doesn't know what is shown here.
   */
  const outsideInTheWay = (
    one: Pick<Block, "BlockoutType"> & { ScheduleNum?: number },
    to: { day: Day; start: number; stop: number; operatories: readonly number[] },
  ): string | null => {
    if (!isPrefOn(lists.Prefs, "ReplaceExistingBlockout") || !blocksScheduling(typeOf(lists, one.BlockoutType)))
      return null;
    const names = outsideOf(
      blocks.filter(
        (other) =>
          other.SchedType === "Blockout" &&
          other.ScheduleNum !== one.ScheduleNum &&
          other.SchedDate === to.day &&
          other.OperatoryNums.some((number) => to.operatories.includes(number)) &&
          minutesOf(other.StartTime) < to.stop &&
          to.start < minutesOf(other.StopTime),
      ),
      shown,
      lists.Operatories,
    ).join(", ");
    return names && `A blockout in the way is also in operatories that this view does not show: ${names}.`;
  };
  const paste = async ({ day, operatory, minutes }: Spot) => {
    if (!copied) return;
    const start = Math.floor(minutes / step) * step;
    const stop = start + lengthOf(copied);
    if (stop >= midnight) {
      tell({ kind: "warning", text: "This Blockout would go past midnight." });
      return;
    }
    const outside = outsideInTheWay(
      { BlockoutType: copied.BlockoutType },
      { day, start, stop, operatories: [operatory] },
    );
    if (outside) {
      tell({ kind: "warning", text: `${outside} Nothing was pasted.` });
      return;
    }
    const Body = {
      SchedDate: day,
      StartTime: timeOf(start),
      StopTime: timeOf(stop),
      BlockoutType: copied.BlockoutType ?? 0,
      OperatoryNums: [operatory],
      Note: copied.Note,
      Source: "Paste" as const,
    };
    const { saved } = await saveAsking<"createBlockout">((Answers) =>
      creating.save({ Body: { ...Body, Answers } }, { screens: screensOf(memory) }),
    );
    if (saved.ok) tell({ kind: "done", text: `${nameOf(copied)}: ${timeText(start)}, ${opName(operatory)}` });
    else refused(saved.error);
  };

  const whyNotMove = (one: Block): string | null =>
    blockedText(whyNot("edit", typeOf(lists, one.BlockoutType), missing)) ?? null;
  /** It was dragged, or its lower edge. What it covers then, and what it would delete, the API asks. */
  const move = async (one: Block, from: number, to: MovedTo) => {
    const ofPlace = (day: Day, start: number, operatory: number, by: number) => ({
      Kind: "Move" as const,
      SchedDate: day,
      StartTime: timeOf(start),
      ...(operatory !== by && { OperatoryNumFrom: by, OperatoryNumTo: operatory }),
    });
    const ofLength = (StopTime: string) => ({ Kind: "Resize" as const, StopTime });
    const isLength = to.kind === "length";
    const Path = { ScheduleNum: one.ScheduleNum };
    const outside = outsideInTheWay(one, {
      day: to.day,
      start: to.start,
      stop: to.start + to.length,
      operatories: isLength
        ? one.OperatoryNums
        : one.OperatoryNums.map((number) => (number === from ? to.operatory : number)),
    });
    if (outside) {
      const isAgreed = await ask({
        title: "Delete the blockouts in the way?",
        text: `${outside} It is deleted there too. Moving this blockout will cause blockouts to overlap. Continuing will delete the existing blockout(s). Continue?`,
        yes: "Delete",
        isDanger: true,
      });
      if (!isAgreed) return;
    }
    const agreed = outside ? { BlockoutReplace: "Yes" as const } : {};
    const { saved, answers } = await saveAsking<"moveBlockout">((Answers) =>
      moving.save(
        {
          Path,
          Body: {
            ...(isLength ? ofLength(timeOf(to.start + to.length)) : ofPlace(to.day, to.start, to.operatory, from)),
            Answers: { ...Answers, ...agreed },
          },
        },
        { etag: one.ETag, screens: screensOf(memory) },
      ),
    );
    if (!saved.ok) {
      refused(saved.error);
      return;
    }
    const undo = async () => {
      const again = await moving.save(
        {
          Path,
          Body: isLength
            ? ofLength(one.StopTime)
            : ofPlace(one.SchedDate ?? "", minutesOf(one.StartTime), from, to.operatory),
        },
        { etag: saved.etag, screens: screensOf(memory) },
      );
      if (again.ok) tell({ kind: "done", text: `${nameOf(one)} is back where it was` });
      else refused(again.error);
    };
    tell({
      kind: "done",
      text: `${nameOf(one)}: ${isLength ? `until ${timeText(to.start + to.length)}` : `${timeText(to.start)}, ${opName(to.operatory)}`}`,
      // What was deleted for it wouldn't come back.
      ...(!outside && Object.keys(answers).length === 0 && saved.etag && { undo: () => void undo() }),
    });
  };

  const ofOne = (one: Block | undefined, action: Action, isCopy = false): Blocked => {
    if (!one) return { why: "There is no blockout at this time." };
    const type = typeOf(lists, one.BlockoutType);
    if (isCopy && isNeverCopied(type)) return { why: "Blockouts of this type are never cut or copied." };
    return whyNot(action, type, missing);
  };
  const adding: Blocked = (() => {
    const why = whyNone("add", missing);
    if (why.needs || why.why) return why;
    return typesFor("add", lists, missing).length > 0
      ? {}
      : { why: "There are no blockout types that you have permission to add." };
  })();
  const typesEntry: MenuEntry = {
    text: "Edit Blockout Types",
    ...missing("DefEdit"),
    onSelect: () => router.history.push("/setup/definitions/blockout-types"),
  };
  const copyEntry: MenuEntry = {
    text: "Blockout Cut-Copy-Paste",
    ...whyNotOpen(missing),
    onSelect: () => void open(<CopyPanel view={view} clearing={clearing} />, { name: "blockouts copy" }),
  };
  const clearEntry = (day: Day, ClinicNum: number): MenuEntry => {
    const text = `Clear All Blockouts for Day${hasClinics ? ", Clinic only" : ""}`;
    const right = whyNone("delete", missing);
    if (!hasClinics) return { text, ...right, onSelect: () => void clearing.ofDay(day) };
    if (!more) return { text, why: "The clinics are still being read.", onSelect: () => {} };
    const name = clinicName(ClinicNum, more);
    return { text, note: name, ...right, onSelect: () => void clearing.ofClinic(day, ClinicNum, name) };
  };

  const menuAt = (spot: Spot): MenuEntries => {
    const all = blockoutsAt(blocks, spot);
    const [one] = all;
    const slot = asapSlotAt(blocks, spot);
    const op = opName(spot.operatory);
    const { start } = hourFrom(spot.minutes, step);
    const pasting: Blocked = !copied
      ? { why: "No blockout was copied yet." }
      : one
        ? { why: "There is a blockout at this time already." }
        : whyNot("add", typeOf(lists, copied.BlockoutType), missing);
    return [
      ...(all.length > 1
        ? [{ heading: "There are multiple blockouts in this slot. You should try to delete or move one of them." }]
        : []),
      { text: "Edit Blockout", ...ofOne(one, "edit"), onSelect: () => one && edit(one) },
      { text: "Cut Blockout", ...ofOne(one, "delete", true), onSelect: () => one && void remove(one, "Cut") },
      { text: "Copy Blockout", ...ofOne(one, "add", true), onSelect: () => one && void copy(one) },
      {
        text: "Paste Blockout",
        ...(copied && { note: `${nameOf(copied)}, ${lengthOf(copied)} min` }),
        ...pasting,
        onSelect: () => void paste(spot),
      },
      { text: "Delete Blockout", ...ofOne(one, "delete"), onSelect: () => one && void remove(one, "Delete") },
      // Nothing makes them any more; an old one can be taken away.
      ...(slot
        ? [
            {
              text: "Delete Online Scheduling ASAP Blockout",
              ...missing("BlockoutDelete"),
              onSelect: () => void removeSlot(slot),
            },
          ]
        : []),
      "line",
      { text: "Add Blockout", note: `${timeText(start)}, ${op}`, ...adding, onSelect: () => add(spot) },
      copyEntry,
      "line",
      clearEntry(spot.day, lists.Operatories.find((each) => each.OperatoryNum === spot.operatory)?.ClinicNum ?? 0),
      {
        text: "Clear All Blockouts for Day, Op only",
        note: op,
        ...whyNone("delete", missing),
        onSelect: () => void clearing.ofOperatory(spot.day, spot.operatory, op),
      },
      "line",
      typesEntry,
    ];
  };
  /** The same without a place, for whoever works by keyboard: with every blockout of the day. */
  const menuOf = (day: Day, operatories: readonly BookLists["Operatories"][number][]): MenuEntries => {
    const [first] = operatories;
    const here = new Set(operatories.map((one) => one.OperatoryNum));
    const ofDay = blocks
      .filter(
        (one) =>
          one.SchedType === "Blockout" && one.SchedDate === day && one.OperatoryNums.some((number) => here.has(number)),
      )
      .toSorted((one, other) => minutesOf(one.StartTime) - minutesOf(other.StartTime));
    return [
      {
        text: "Add Blockout",
        ...(first ? adding : { why: "No operatory is shown." }),
        onSelect: () => first && add({ day, operatory: first.OperatoryNum, minutes: 8 * 60 }),
      },
      copyEntry,
      "line",
      ...ofDay.map((one) => ({
        text: `${nameOf(one)}, ${timeText(minutesOf(one.StartTime))} to ${timeText(minutesOf(one.StopTime))}, ${one.OperatoryNums.filter(
          (number) => here.has(number),
        )
          .map(opName)
          .join(", ")}`,
        onSelect: () => edit(one),
      })),
      ...(ofDay.length > 0 ? (["line"] as const) : []),
      ...(hasClinics ? clinicsOf(operatories) : [0]).map((ClinicNum) => clearEntry(day, ClinicNum)),
      typesEntry,
    ];
  };
  return { menuAt, menuOf, edit, move, whyNotMove };
}
export type Blockouts = ReturnType<typeof useBlockouts>;
