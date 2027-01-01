// SPDX-License-Identifier: AGPL-3.0-or-later
// Beside the teeth: what to add to the chosen ones, a prescription, or one piece to change. The teeth stay in view and can be chosen meanwhile.
import { useState } from "react";
import { useApi } from "../../../app/data";
import { useUnsaved } from "../../../app/panel";
import { troubleOf } from "../../../app/problems";
import { toothShown } from "../../../app/teeth";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { DateField } from "../../../ui/DateField";
import { type Day, shortDate } from "../../../ui/dates";
import { CheckField, Fields, NoteField, TextField } from "../../../ui/Field";
import { Loading, Nothing, Unread } from "../../../ui/States";
import type { ToothId } from "../../../ui/tooth-chart";
import type { Lists } from "../lists";
import styles from "../Ortho.module.css";
import { additionWords, type Item, inMouth, readTeeth, teethText } from "./pieces";
import type { Adding, HardwareActs } from "./useHardware";

const kinds = ["Bracket", "Wire", "Elastic"] as const;

/** With one click more or less, without the order in which they were ticked. */
const toggled = (all: ReadonlySet<number>, one: number, is: boolean): ReadonlySet<number> => {
  const next = new Set(all);
  if (is) next.add(one);
  else next.delete(one);
  return next;
};
const nobody: ReadonlySet<number> = new Set();

/** Add Ortho Hardware: one kind or more on the teeth that are chosen in the chart. */
export function AddSingle({
  lists,
  teeth,
  isSaving,
  onAdd,
  onClose,
}: {
  lists: Lists;
  teeth: readonly ToothId[];
  isSaving: boolean;
  onAdd: (what: Adding) => void;
  onClose: () => void;
}) {
  const [chosen, setChosen] = useState(nobody);
  const all = inMouth(teeth);
  const why =
    all.length === 0
      ? "Select teeth in the chart first."
      : chosen.size === 0
        ? "Choose one or more kinds first."
        : undefined;
  return (
    <Card title="Add Single">
      <p className={styles.quiet} role="status">
        {all.length === 0
          ? "Select the teeth in the chart."
          : `Teeth ${all.map((tooth) => toothShown(tooth, lists.numbering)).join(", ")}, with today's date.`}
      </p>
      {lists.kinds.length === 0 && <Nothing>The practice has no kinds of hardware yet.</Nothing>}
      {kinds.map((kind) => {
        const own = lists.kinds.filter((one) => one.OrthoHardwareType === kind);
        return (
          own.length > 0 && (
            <fieldset key={kind} className={styles.kinds}>
              <legend>{kind}</legend>
              {all.length > 0 && <span className={styles.quiet}>{additionWords(kind, all, lists.numbering)}</span>}
              {own.map(({ OrthoHardwareSpecNum, Description }) => (
                <CheckField
                  key={OrthoHardwareSpecNum}
                  label={Description}
                  checked={chosen.has(OrthoHardwareSpecNum)}
                  onChange={(is) => setChosen((before) => toggled(before, OrthoHardwareSpecNum, is))}
                />
              ))}
            </fieldset>
          )
        );
      })}
      <div className={styles.buttons}>
        <Button
          kind="primary"
          busy={isSaving}
          why={why}
          onPress={() => onAdd({ Teeth: [...all], OrthoHardwareSpecNums: [...chosen] })}
        >
          Add
        </Button>
        <Button onPress={onClose}>Cancel</Button>
      </div>
    </Card>
  );
}

/** Select Ortho Prescription: the practice's own sets, each with its teeth. */
export function AddPrescriptions({
  lists,
  isSaving,
  onAdd,
  onClose,
}: {
  lists: Lists;
  isSaving: boolean;
  onAdd: (what: Adding) => void;
  onClose: () => void;
}) {
  const [chosen, setChosen] = useState(nobody);
  return (
    <Card title="Prescriptions">
      {lists.prescriptions.length === 0 ? (
        <Nothing>The practice has no ortho prescriptions yet.</Nothing>
      ) : (
        <fieldset className={styles.kinds}>
          <legend>They bring their own teeth</legend>
          {lists.prescriptions.map(({ OrthoRxNum, Description, OrthoHardwareSpecNum, ToothRange }) => {
            const kind = lists.kind(OrthoHardwareSpecNum);
            const teeth = teethText(
              { OrthoHardwareType: kind?.OrthoHardwareType ?? "Bracket", ToothRange },
              lists.numbering,
            );
            return (
              <div key={OrthoRxNum}>
                <CheckField
                  label={Description}
                  checked={chosen.has(OrthoRxNum)}
                  onChange={(is) => setChosen((before) => toggled(before, OrthoRxNum, is))}
                />
                <p className={styles.quiet}>
                  {[kind?.OrthoHardwareType, kind?.Description, teeth].filter(Boolean).join(", ")}
                </p>
              </div>
            );
          })}
        </fieldset>
      )}
      <div className={styles.buttons}>
        <Button
          kind="primary"
          busy={isSaving}
          why={chosen.size === 0 ? "Choose one or more prescriptions first." : undefined}
          onPress={() => onAdd({ OrthoRxNums: [...chosen] })}
        >
          Add
        </Button>
        <Button onPress={onClose}>Cancel</Button>
      </div>
    </Card>
  );
}

/** Edit Ortho Hardware. It is read right before, so that nothing newer is written over. */
export function EditPiece({
  OrthoHardwareNum,
  lists,
  acts,
  onClose,
}: {
  OrthoHardwareNum: number;
  lists: Lists;
  acts: HardwareActs;
  onClose: () => void;
}) {
  const answer = useApi("getOrthoHardware", { Path: { OrthoHardwareNum } }, { old: { types: ["orthohardware.*"] } });
  const item = answer.data?.data;
  if (item)
    return <EditForm item={item} etag={answer.data?.etag ?? null} lists={lists} acts={acts} onClose={onClose} />;
  return (
    <Card title="Edit Hardware" actions={<Button onPress={onClose}>Cancel</Button>}>
      {answer.error ? (
        <Unread onRetry={() => void answer.refetch()}>{troubleOf(answer.error).title}</Unread>
      ) : (
        <Loading />
      )}
    </Card>
  );
}

const examples = { Bracket: "7", Elastic: "6,27,28", Wire: "3-14" } as const;

function EditForm({
  item,
  etag: read,
  lists,
  acts,
  onClose,
}: {
  item: Item;
  etag: string | null;
  lists: Lists;
  acts: HardwareActs;
  onClose: () => void;
}) {
  const { numbering } = lists;
  const kind = item.OrthoHardwareType ?? "Bracket";
  // As it was when one began: a colleague's change meanwhile is refused, and not written over.
  const [etag] = useState(read);
  const [began] = useState(() => ({
    day: item.DateExam?.slice(0, 10) ?? null,
    teeth: teethText(item, numbering),
    Note: item.Note ?? "",
    IsHidden: item.IsHidden ?? false,
  }));
  const [now, setNow] = useState(began);
  const [dateFault, setDateFault] = useState<string | null>(null);
  const [isTried, setTried] = useState(false);
  const teeth = readTeeth(now.teeth, kind, numbering);
  const isChanged = JSON.stringify(now) !== JSON.stringify(began);
  useUnsaved(isChanged);
  const save = async () => {
    setTried(true);
    if (teeth.value === null || dateFault || !now.day) return;
    if (!isChanged) return onClose();
    const isSaved = await acts.update(
      item.OrthoHardwareNum ?? 0,
      {
        ...(now.day !== began.day && { DateExam: now.day as Day }),
        ...(now.teeth !== began.teeth && { ToothRange: teeth.value }),
        ...(now.Note !== began.Note && { Note: now.Note }),
        ...(now.IsHidden !== began.IsHidden && { IsHidden: now.IsHidden }),
      },
      etag,
    );
    if (isSaved) onClose();
  };
  return (
    <Card title={`Edit ${kind}`}>
      <p className={styles.quiet}>{lists.kind(item.OrthoHardwareSpecNum)?.Description}</p>
      <Fields>
        <DateField
          label="Date"
          value={now.day}
          fault={dateFault ?? (isTried && !now.day ? "Please enter a date." : null)}
          onChange={(day, wrong) => {
            setNow({ ...now, day });
            setDateFault(wrong);
          }}
        />
        <TextField
          label={kind === "Bracket" ? "Tooth" : kind === "Wire" ? "Tooth Range" : "Teeth"}
          value={now.teeth}
          hint={`Example: ${teethText({ OrthoHardwareType: kind, ToothRange: examples[kind] }, numbering)}`}
          fault={isTried ? (teeth.fault ?? undefined) : undefined}
          onChange={(text) => setNow({ ...now, teeth: text })}
        />
        <NoteField label="Note" rows={3} value={now.Note} onChange={(Note) => setNow({ ...now, Note })} />
      </Fields>
      <CheckField label="Hidden" checked={now.IsHidden} onChange={(IsHidden) => setNow({ ...now, IsHidden })} />
      <div className={styles.buttons}>
        <Button
          kind="primary"
          busy={acts.isSaving}
          why={isChanged ? undefined : "Nothing was changed."}
          onPress={() => void save()}
        >
          Save
        </Button>
        <Button onPress={onClose}>Cancel</Button>
      </div>
    </Card>
  );
}

/** In the same words as in the Windows app. `isOfMarked`: only what is marked goes, and not all that shows. */
export function copyQuestion(count: number, day: Day, isOfMarked: boolean): string {
  const what = isOfMarked
    ? count === 1
      ? "the selected item"
      : `the ${count} selected items`
    : count === 1
      ? "the one item shown"
      : `the ${count} items shown`;
  return `Copy ${what} for ${shortDate(day)} to today?`;
}
export const copyWords = (day: Day, hasToday: boolean): string =>
  [
    `${shortDate(day)} stays as it is.`,
    hasToday &&
      "There are already hardware items for today's date. Normally, there would be no existing items with today's date.",
  ]
    .filter(Boolean)
    .join(" ");
