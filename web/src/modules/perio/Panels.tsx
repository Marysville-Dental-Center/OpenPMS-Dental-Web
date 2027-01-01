// SPDX-License-Identifier: AGPL-3.0-or-later
// Beside the perio chart: date, provider and note of an exam (the old window Edit Perio Date), and the limits for red numbers.
import { useState, useSyncExternalStore } from "react";
import { useSidePanel, useUnsaved } from "../../app/panel";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { DateField } from "../../ui/DateField";
import { ChoiceField, Fields, NoteField } from "../../ui/Field";
import { Panel } from "../../ui/Panel";
import { describeTrouble, kindName } from "./Cards";
import styles from "./Cards.module.css";
import { changesOf, type Described, describedOf, type Exam, numberOf } from "./exams";
import { type Kind, toothName } from "./places";
import { isDownward, limitKinds, redTeeth } from "./red";
import type { Keeper } from "./saving";
import type { Settings } from "./settings";
import { type Perio, useLimits } from "./usePerio";
import { termOf } from "./view";

export function EditPerioDate({
  exam,
  settings,
  describe,
}: {
  exam: Exam;
  settings: Settings;
  describe: Perio["describe"];
}) {
  const { close } = useSidePanel();
  const [before, setBefore] = useState<Described>(() => describedOf(exam));
  const [mine, setMine] = useState(before);
  const [fault, setFault] = useState<string | null>(null);
  const [trouble, setTrouble] = useState("");
  const [isSaving, setSaving] = useState(false);
  const isUnsaved = changesOf(before, mine) !== null || fault !== null;
  useUnsaved(isUnsaved);
  const choices = settings.providersFor(exam.ProvNum).map(({ ProvNum, name }) => ({ value: ProvNum, text: name }));
  const save = async () => {
    if (fault !== null || !mine.ExamDate) {
      setTrouble("Please fix data entry errors first.");
      return false;
    }
    setSaving(true);
    const done = await describe(numberOf(exam), before, mine);
    setSaving(false);
    setTrouble(describeTrouble(done));
    if (done.ok) setBefore(mine);
    else if (done.theirs) {
      const { theirs } = done;
      setBefore(theirs);
      setMine((now) => ({ ...theirs, ...changesOf(before, now) }));
    }
    return done.ok;
  };
  return (
    <Panel
      title="Edit Perio Date"
      message={trouble && <Bar kind="danger">{trouble}</Bar>}
      onSave={save}
      isSaving={isSaving}
      isUnsaved={isUnsaved}
      onClose={close}
    >
      <Fields>
        <DateField
          label="Exam Date"
          required
          value={mine.ExamDate ?? null}
          fault={mine.ExamDate || fault ? null : "Enter a date."}
          onChange={(ExamDate, wrong) => {
            setMine((now) => ({ ...now, ExamDate }));
            setFault(wrong);
          }}
        />
        <ChoiceField
          label="Provider"
          value={mine.ProvNum ?? null}
          choices={choices}
          none="None"
          onChange={(ProvNum) => setMine((now) => ({ ...now, ProvNum }))}
        />
        <NoteField
          kind="Procedure"
          label="Notes"
          rows={6}
          value={mine.Note ?? ""}
          onChange={(Note) => setMine((now) => ({ ...now, Note }))}
        />
      </Fields>
    </Panel>
  );
}

/** Count Teeth, and the arrows of the old window. It goes along with what is typed beside it. */
export function RedPanel({ keeper }: { keeper: Keeper }) {
  const { close } = useSidePanel();
  const blocked = useRights().missing("Setup");
  const { settings, changeLimit } = useLimits();
  const [trouble, setTrouble] = useState("");
  const chart = useSyncExternalStore(keeper.watch, () => keeper.now).entering?.chart;
  if (!settings || !chart) return null;
  const { limits, numbering, usesRecession } = settings;
  const term = termOf(chart, usesRecession);
  const change = async (kind: Kind, isUp: boolean) => {
    const done = await changeLimit(kind, isUp);
    setTrouble(done.ok ? "" : troubleOf(done.error).title);
  };
  return (
    <Panel
      title="Numbers in red"
      about="The limits hold for the whole practice."
      message={trouble && <Bar kind="danger">{trouble}</Bar>}
      onClose={close}
    >
      {limitKinds.map((kind) => {
        const name = kindName(kind, term);
        const limit = limits[kind];
        const teeth = redTeeth(chart, kind, limits).map((tooth) => toothName(tooth, numbering));
        return (
          <div key={kind} className={styles.step}>
            <span>{`${name}, red if ${isDownward(kind) ? "at most" : "at least"}`}</span>
            <Button icon="remove" iconOnly {...blocked} onPress={() => void change(kind, false)}>
              {`Lower the limit for ${name}`}
            </Button>
            <output>{limit ?? "never"}</output>
            <Button icon="add" iconOnly {...blocked} onPress={() => void change(kind, true)}>
              {`Raise the limit for ${name}`}
            </Button>
            <p>{limit === null ? "No number is red here." : `Teeth: ${teeth.join(", ") || "none"}`}</p>
          </div>
        );
      })}
    </Panel>
  );
}
