// SPDX-License-Identifier: AGPL-3.0-or-later
// All that the API wants to know before it enters anything, in one panel: a card for each procedure. Nothing is entered as long as one is open.
import { useState } from "react";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { ChoiceField } from "../../../ui/Field";
import { Status } from "../../../ui/Mark";
import { Panel, Section } from "../../../ui/Panel";
import type { Lists } from "../lists";
import { EntryPanel } from "../procedure/EntryPanel";
import { counted } from "../saves";
import {
  type Numbering,
  numberingOf,
  showRange,
  showSextant,
  showSurfaces,
  showTooth,
  teethInDrawingOrder,
} from "../teeth";
import { type Asking, answered, type Card, countOpen, edited, filled, isAsked, isDone, leftOut } from "./asking";
import styles from "./Enter.module.css";
import { RangeField, SurfacesField } from "./PlaceFields";
import { statusName } from "./picks";
import type { Entry, Lacking } from "./server";
import type { Entered } from "./useEntering";

const questions: Readonly<Record<Lacking["Kind"], string>> = {
  Tooth: "Which tooth?",
  Surfaces: "Which surfaces?",
  Quadrant: "Which quadrant?",
  Arch: "Which arch?",
  Sextant: "Which sextant?",
  ToothRange: "Which teeth?",
};
const arches: Readonly<Record<string, string>> = { U: "Upper", L: "Lower" };

/** "Sample filling 12 MO, EX001" */
export function entryWords(entry: Entry, lists: Lists): string {
  const code = entry.CodeNum ? lists.code(entry.CodeNum) : lists.codes.find((one) => one.ProcCode === entry.ProcCode);
  const numbering = numberingOf(lists.pref("UseInternationalToothNumbers"));
  const tooth = entry.ToothNum ?? "";
  const where = entry.ToothRange ? showRange(entry.ToothRange, numbering) : showTooth(tooth, numbering);
  const surfaces =
    code?.TreatArea === "Surf" && entry.Surf
      ? showSurfaces(entry.Surf, tooth, Boolean(entry.IsLingualClassV))
      : (entry.Surf ?? "");
  const name = [code?.LaymanTerm || code?.Descript, where, surfaces].filter(Boolean).join(" ");
  return [name, code?.ProcCode].filter(Boolean).join(", ");
}

export function Questions({
  PatNum,
  lists,
  what,
  start,
  send,
  onEntered,
  onClose,
}: {
  PatNum: number;
  lists: Lists;
  /** What was typed or picked. */
  what: string;
  start: Asking;
  send: (asking: Asking) => Promise<Entered>;
  onEntered: (codes: readonly string[]) => void;
  onClose: () => void;
}) {
  const [asking, setAsking] = useState(start);
  const [isSaving, setSaving] = useState(false);
  /** The entry that is open in Edit Procedure, by its place. */
  const [editing, setEditing] = useState<number | null>(null);
  const open = countOpen(asking);
  const count = counted(asking.entries.length, "Procedure");
  const teeth = asking.entries.flatMap((entry, at) =>
    !isDone(asking, at) && entry.ToothNum
      ? [showTooth(entry.ToothNum, numberingOf(lists.pref("UseInternationalToothNumbers")))]
      : [],
  );
  const where = teeth.length > 0 ? `: ${teeth.length > 1 ? "teeth" : "tooth"} ${teeth.join(", ")}` : "";
  const missing = `${counted(open, "answer")} ${open === 1 ? "is" : "are"} missing${where}.`;
  const enter = async () => {
    setSaving(true);
    const entered = await send(asking);
    setSaving(false);
    if (entered.kind === "asked") setAsking(entered.asking);
    if (entered.kind !== "entered") return;
    onClose();
    onEntered(entered.codes);
  };
  const leave = (at: number) => {
    const next = leftOut(asking, at);
    if (next) setAsking(next);
    else onClose();
  };
  const own = editing === null ? undefined : asking.entries[editing];
  if (own && editing !== null)
    return (
      <EntryPanel
        PatNum={PatNum}
        lists={lists}
        entry={own}
        common={asking.common}
        onBack={() => setEditing(null)}
        onDone={(change) => {
          setAsking(edited(asking, editing, change));
          setEditing(null);
        }}
      />
    );
  return (
    <Panel
      title={open > 0 ? `${counted(open, "question")} before entering` : "Before entering"}
      about={`${what}, ${statusName(asking.common.ProcStatus)}. Nothing is entered before all of it is answered.`}
      onClose={onClose}
      buttons={
        <>
          <Button kind="primary" busy={isSaving} onPress={() => void enter()} {...(open > 0 && { why: missing })}>
            {`Enter ${count}`}
          </Button>
          <Button onPress={onClose}>Cancel</Button>
          {open > 0 && <span className={styles.missing}>{missing}</span>}
        </>
      }
    >
      {asking.entries.map((entry, at) => (
        <EntryCard
          // biome-ignore lint/suspicious/noArrayIndexKey: an entry has nothing else to be known by
          key={at}
          lists={lists}
          entry={entry}
          card={asking.cards[at] as Card}
          isDone={isDone(asking, at)}
          onFill={(member, value, isLingualClassV) => setAsking(filled(asking, at, member, value, isLingualClassV))}
          onAnswer={(answer) => setAsking(answered(asking, at, answer))}
          onLeaveOut={() => leave(at)}
          onEdit={() => setEditing(at)}
        />
      ))}
    </Panel>
  );
}

function EntryCard({
  lists,
  entry,
  card,
  isDone,
  onFill,
  onAnswer,
  onLeaveOut,
  onEdit,
}: {
  lists: Lists;
  entry: Entry;
  card: Card;
  isDone: boolean;
  onFill: (member: Lacking["Member"], value: string, isLingualClassV?: boolean) => void;
  onAnswer: (answer: "Yes" | "No") => void;
  onLeaveOut: () => void;
  onEdit: () => void;
}) {
  const numbering = numberingOf(lists.pref("UseInternationalToothNumbers"));
  const state = isDone ? (isAsked(card) ? "Answered" : "Ready") : "Open";
  const suggested = lists.code(card.code?.CodeNum);
  const isRequired = lists.isOn("ProcEditRequireAutoCodes");
  return (
    <Section
      title={entryWords(entry, lists)}
      actions={
        <>
          <Status kind={isDone ? "good" : "attention"}>{state}</Status>
          <Button kind="subtle" onPress={onEdit}>
            Edit Procedure
          </Button>
          <Button kind="subtle" onPress={onLeaveOut}>
            Leave Out
          </Button>
        </>
      }
    >
      {card.refusal && <Bar kind="danger">{`${card.refusal} Leave it out to enter the others.`}</Bar>}
      {card.lacks.map((one) => (
        <Lack key={one.Member} lacking={one} entry={entry} lists={lists} numbering={numbering} onFill={onFill} />
      ))}
      {card.code && (
        <fieldset className={styles.question}>
          <legend>Change Code?</legend>
          <p>{card.code.text}</p>
          <div className={styles.row}>
            <Button pressed={card.code.answer === "Yes"} onPress={() => onAnswer("Yes")}>
              {suggested ? `Yes, ${suggested.ProcCode} ${suggested.LaymanTerm || suggested.Descript}` : "Yes"}
            </Button>
            <Button
              pressed={card.code.answer === "No"}
              onPress={() => onAnswer("No")}
              {...(isRequired && {
                why: "The practice wants the recommended code. Take it, or change tooth or surfaces with Edit Procedure.",
              })}
            >
              No
            </Button>
          </div>
        </fieldset>
      )}
    </Section>
  );
}

/** One thing that lacks, and the ways to give it. */
function Lack({
  lacking: { Member, Kind, Choices },
  entry,
  lists,
  numbering,
  onFill,
}: {
  lacking: Lacking;
  entry: Entry;
  lists: Lists;
  numbering: Numbering;
  onFill: (member: Lacking["Member"], value: string, isLingualClassV?: boolean) => void;
}) {
  const value = entry[Member] ?? "";
  const title = questions[Kind];
  if (Kind === "Surfaces") {
    return (
      <SurfacesField
        title={title}
        value={{ letters: value, isLingualClassV: Boolean(entry.IsLingualClassV) }}
        tooth={entry.ToothNum ?? ""}
        isCanada={lists.pref("LanguageAndRegion").endsWith("CA")}
        choices={Choices}
        onChange={({ letters, isLingualClassV }) => onFill(Member, letters, isLingualClassV)}
      />
    );
  }
  if (Kind === "ToothRange")
    return <RangeField title={title} value={value} numbering={numbering} onChange={(teeth) => onFill(Member, teeth)} />;
  const textOf = (one: string) =>
    Kind === "Tooth"
      ? showTooth(one, numbering)
      : Kind === "Sextant"
        ? showSextant(one, numbering)
        : (arches[one] ?? one);
  return (
    <ChoiceField
      label={title}
      value={value || null}
      none="Choose"
      choices={(Choices ?? teethInDrawingOrder).map((one) => ({ value: one, text: textOf(one) }))}
      onChange={(one) => onFill(Member, one)}
    />
  );
}
