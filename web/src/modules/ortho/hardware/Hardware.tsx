// SPDX-License-Identifier: AGPL-3.0-or-later
// The teeth with the brackets, wires and elastics of one exam day, and beside them the same as a list.
import { type ReactNode, useMemo, useState } from "react";
import { chartColors, colorAt, hardwareOn, statesOf } from "../../../app/picking/marks";
import { troubleOf } from "../../../app/problems";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { type Day, shortDate } from "../../../ui/dates";
import { CheckField, ChoiceField } from "../../../ui/Field";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import type { Key } from "../../../ui/grid/select";
import { Status } from "../../../ui/Mark";
import { MenuButton, type MenuEntries } from "../../../ui/Menu";
import { Segments } from "../../../ui/Segments";
import { Failed, Loading, Nothing } from "../../../ui/States";
import { ToothChart, type ToothId } from "../../../ui/tooth-chart";
import type { Lists } from "../lists";
import styles from "../Ortho.module.css";
import { AddPrescriptions, AddSingle, copyWords, EditPiece } from "./Forms";
import { examsOf, type Item, itemsOn, type Piece, piecesOf } from "./pieces";
import { type Adding, useHardware } from "./useHardware";

const noKeys: ReadonlySet<Key> = new Set();
const noTeeth: readonly ToothId[] = [];
const rowKey = (piece: Piece) => piece.key;

function columnsOf(lists: Lists): readonly Column<Piece>[] {
  const kindOf = (piece: Piece) => lists.kind(piece.items[0]?.OrthoHardwareSpecNum);
  return [
    {
      id: "type",
      head: "Type",
      width: 84,
      text: (piece) => piece.kind,
      show: (piece) => <Status color={colorAt(kindOf(piece)?.ItemColor, "#808080")}>{piece.kind}</Status>,
    },
    { id: "teeth", head: "Teeth", width: 92, isWrapped: true, text: (piece) => piece.teeth },
    {
      id: "description",
      head: "Description",
      width: 96,
      grow: 1,
      isWrapped: true,
      text: (piece) => kindOf(piece)?.Description ?? "",
    },
    { id: "note", head: "Note", width: 88, grow: 1, isWrapped: true, text: (piece) => piece.note },
  ];
}

const itemsIn = (pieces: readonly Piece[]): readonly Item[] => pieces.flatMap(({ items }) => items);

type Mode = { kind: "list" | "single" | "rx" } | { kind: "edit"; OrthoHardwareNum: number };

export function Hardware({
  PatNum,
  lists,
  today,
  head,
  bar,
}: {
  PatNum: number;
  lists: Lists;
  today: Day;
  /** The page's head, with what one can do here. */
  head: (actions: ReactNode) => ReactNode;
  bar: ReactNode;
}) {
  const acts = useHardware(PatNum);
  const ask = useAsk();
  const [chosenDay, setDay] = useState<Day | null>(null);
  const [teeth, setTeeth] = useState(noTeeth);
  const [showsGraphics, setShowsGraphics] = useState(true);
  const [showsHidden, setShowsHidden] = useState(false);
  const [isEach, setEach] = useState(false);
  const [marked, setMarked] = useState(noKeys);
  const [mode, setMode] = useState<Mode>({ kind: "list" });
  const columns = useMemo(() => columnsOf(lists), [lists]);

  const chart = acts.answer.data?.data;
  const all = chart?.OrthoHardwares;
  const exams = useMemo(() => examsOf(all ?? []), [all]);
  const day = chosenDay && exams.includes(chosenDay) ? chosenDay : (exams[0] ?? null);
  const items = useMemo(() => itemsOn(all ?? [], day, showsHidden), [all, day, showsHidden]);
  const pieces = useMemo(() => piecesOf(items, lists.numbering, isEach), [items, lists, isEach]);
  const content = useMemo(() => {
    const { brackets, wires } = hardwareOn(showsGraphics ? items : [], (spec) => lists.kind(spec)?.ItemColor);
    return {
      teeth: statesOf(chart?.ToothInitials ?? []),
      treatments: brackets,
      wires,
      numbering: lists.numbering,
      isOrtho: true,
      colors: chartColors(lists.chartColors),
    };
  }, [chart?.ToothInitials, items, showsGraphics, lists]);

  if (!all) {
    const trouble = acts.answer.error ? troubleOf(acts.answer.error) : null;
    return (
      <>
        {head(null)}
        {trouble ? (
          <Failed title={trouble.title} request={trouble.request} onRetry={() => void acts.answer.refetch()}>
            <p>{trouble.text}</p>
          </Failed>
        ) : (
          <Loading>Reading the hardware</Loading>
        )}
      </>
    );
  }

  const hasToday = exams.includes(today);
  const chosen = pieces.filter(({ key }) => marked.has(key));
  const toCopy = itemsIn(chosen.length > 0 ? chosen : pieces);
  const done = () => {
    setMode({ kind: "list" });
    setMarked(noKeys);
  };

  /** What the practice would normally do first. */
  const isMeant = async (): Promise<boolean> => {
    if (exams.length === 0 || (hasToday && day === today)) return true;
    return ask({
      title: hasToday ? "Another day is shown" : "Nothing was copied yet",
      text: hasToday
        ? "Normally, you would show today's exam date before adding more hardware."
        : "Normally, you would make a copy of a previous exam date before adding more hardware.",
      yes: "Continue anyway",
      no: "Cancel",
    });
  };
  const add = async (what: Adding) => {
    if (!(await isMeant()) || !(await acts.add(what))) return;
    setDay(today);
    setTeeth(noTeeth);
    done();
  };
  const copy = async () => {
    if (!day) return;
    const isSure = await ask({
      title: chosen.length > 0 ? "Copy selected items to today's date?" : "Copy all hardware showing to today's date?",
      text: copyWords(toCopy.length, day, hasToday),
      yes: "Copy to Today",
    });
    const CopyFrom = toCopy.flatMap(({ OrthoHardwareNum }) => OrthoHardwareNum ?? []);
    if (!isSure || !(await acts.add({ CopyFrom }, "copied to today"))) return;
    setDay(today);
    done();
  };
  const remove = async (gone: readonly Item[]) => {
    const isSure = await ask({
      title: "Delete selected?",
      text: `${gone.length} ${gone.length === 1 ? "piece" : "pieces"} of ${shortDate(day)}. Hide keeps them, for what is no longer in the mouth.`,
      yes: "Delete",
      isDanger: true,
    });
    if (isSure && (await acts.remove(gone))) done();
  };
  const edit = ({ items: own }: Piece) => {
    const [only] = own;
    if (own.length === 1 && only?.OrthoHardwareNum) setMode({ kind: "edit", OrthoHardwareNum: only.OrthoHardwareNum });
    // Several like brackets in one row: then each by itself, to choose one.
    else setEach(true);
  };
  const menu = (some: readonly Piece[]): MenuEntries => {
    const own = itemsIn(some);
    const [only] = some;
    return [
      ...(only && some.length === 1
        ? [
            {
              text: only.items.length > 1 ? "Show Each Bracket" : "Edit",
              icon: "edit" as const,
              onSelect: () => edit(only),
            },
          ]
        : []),
      {
        text: "Hide",
        onSelect: () => void acts.setHidden(own, true),
        why: own.every(({ IsHidden }) => IsHidden) ? "It is hidden already." : undefined,
      },
      {
        text: "Unhide",
        onSelect: () => void acts.setHidden(own, false),
        why: own.some(({ IsHidden }) => IsHidden) ? undefined : "It isn't hidden.",
      },
      { text: "Delete", icon: "delete", isDanger: true, onSelect: () => void remove(own) },
    ];
  };

  const actions = (
    <>
      <Button
        busy={acts.isSaving}
        onPress={() => void copy()}
        why={
          toCopy.length === 0
            ? "There are no existing hardware items to copy."
            : day === today
              ? "Choose an exam day other than today first."
              : undefined
        }
      >
        Copy to Today
      </Button>
      <MenuButton
        kind="primary"
        icon="add"
        entries={[
          { text: "Add Single", onSelect: () => setMode({ kind: "single" }) },
          { text: "Prescriptions", onSelect: () => setMode({ kind: "rx" }) },
        ]}
      >
        Add
      </MenuButton>
    </>
  );
  const isList = mode.kind === "list" || mode.kind === "edit";
  return (
    <>
      {head(actions)}
      {bar}
      <div className={styles.hardware}>
        <Card
          title={day ? shortDate(day) : "No exam yet"}
          actions={
            exams.length > 1 && (
              <>
                <Segments
                  label="Exam day"
                  value={day ?? ""}
                  segments={exams
                    .slice(0, 3)
                    .toReversed()
                    .map((one) => ({ value: one, text: shortDate(one).slice(0, 5), hint: shortDate(one) }))}
                  onChange={setDay}
                />
                {exams.length > 3 && (
                  <ChoiceField
                    label="All exam days"
                    labelHidden
                    value={day ?? ""}
                    onChange={setDay}
                    choices={exams.map((one) => ({ value: one, text: shortDate(one) }))}
                  />
                )}
              </>
            )
          }
        >
          <div className={styles.teeth}>
            <ToothChart label="Teeth with ortho hardware" content={content} selected={teeth} onSelect={setTeeth} />
          </div>
          <div className={styles.line}>
            <CheckField label="Show Graphics" checked={showsGraphics} onChange={setShowsGraphics} />
            <CheckField label="Show Hidden" checked={showsHidden} onChange={setShowsHidden} />
            {teeth.length > 0 && (
              <Button iconAfter="close" onPress={() => setTeeth(noTeeth)}>
                {`${teeth.length} ${teeth.length === 1 ? "tooth" : "teeth"} selected`}
              </Button>
            )}
          </div>
        </Card>
        <div className={styles.cards}>
          {mode.kind === "single" && (
            <AddSingle
              lists={lists}
              teeth={teeth}
              isSaving={acts.isSaving}
              onAdd={(what) => void add(what)}
              onClose={done}
            />
          )}
          {mode.kind === "rx" && (
            <AddPrescriptions lists={lists} isSaving={acts.isSaving} onAdd={(what) => void add(what)} onClose={done} />
          )}
          {mode.kind === "edit" && (
            <EditPiece
              key={mode.OrthoHardwareNum}
              OrthoHardwareNum={mode.OrthoHardwareNum}
              lists={lists}
              acts={acts}
              onClose={done}
            />
          )}
          {isList && (
            <Card
              title={day ? `Hardware on ${shortDate(day)}` : "Hardware"}
              isFlush
              actions={
                items.filter(({ OrthoHardwareType }) => OrthoHardwareType === "Bracket").length > 1 && (
                  <CheckField label="Each bracket" checked={isEach} onChange={setEach} />
                )
              }
            >
              <div className={styles.list}>
                <Grid
                  label="Hardware"
                  rows={pieces}
                  columns={columns}
                  rowKey={rowKey}
                  selection="many"
                  selected={marked}
                  onSelect={setMarked}
                  onOpen={edit}
                  menu={menu}
                  keepsOrder
                  empty={
                    <Nothing>{day ? "All of this day is hidden." : "Select teeth and press Add to begin."}</Nothing>
                  }
                />
              </div>
            </Card>
          )}
          {isList && !hasToday && exams.length > 0 && (
            <Card title="Nothing for today yet">
              <p className={styles.quiet}>
                Copy to Today takes the hardware of this day over. Then change only what is new.
              </p>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
