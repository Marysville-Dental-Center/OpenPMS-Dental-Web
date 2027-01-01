// SPDX-License-Identifier: AGPL-3.0-or-later
// A word in brackets for what stood in a field of the patient's last exam: "[ExamSheet:New patient;Race]" (FormSheetFieldExam.cs).
import { useState } from "react";
import { useLists } from "../../../../app/lists";
import { NotRead } from "../../../../app/NotRead";
import { Button } from "../../../../ui/Button";
import { ChoiceField } from "../../../../ui/Field";
import { Loading } from "../../../../ui/States";
import { nameOf } from "../sheets";
import type { FieldDef } from "./draft";
import styles from "./Editor.module.css";

/** What a letter can ask of an exam: a value of the program's by its name, a group of boxes by the group's, all else by its name for reports. */
export const examFields = (fields: readonly FieldDef[]): readonly string[] =>
  [
    ...new Set(
      fields.flatMap(({ FieldType, FieldName = "", ReportableName = "", RadioButtonGroup = "" }) => {
        if (FieldType === "ComboBox") return ReportableName || [];
        if (FieldType !== "CheckBox" && FieldType !== "OutputText" && FieldType !== "InputField") return [];
        return (FieldName === "misc" ? RadioButtonGroup || ReportableName : FieldName) || [];
      }),
    ),
  ].toSorted((one, other) => one.localeCompare(other));

export function ExamWord({ onInsert, onClose }: { onInsert: (word: string) => void; onClose: () => void }) {
  const { lists, error, refetch } = useLists("SheetDefs", "SheetFieldDefs");
  const [chosen, setChosen] = useState<number | null>(null);
  const [name, setName] = useState("");
  if (!lists) return error ? <NotRead error={error} onRetry={refetch} /> : <Loading>Reading the exam sheets</Loading>;
  const exams = lists.SheetDefs.filter(({ SheetType }) => SheetType === "ExamSheet").toSorted((one, other) =>
    nameOf(one).localeCompare(nameOf(other)),
  );
  const exam = exams.find(({ SheetDefNum }) => SheetDefNum === chosen) ?? exams[0];
  const names = examFields(lists.SheetFieldDefs.filter(({ SheetDefNum }) => SheetDefNum === exam?.SheetDefNum));
  return (
    // biome-ignore lint/a11y/useSemanticElements: it belongs to the words above, and is no form of its own
    <div role="group" aria-label="A field of an exam sheet" className={styles.ticks}>
      {exam ? (
        <>
          <ChoiceField
            label="Exam sheet"
            value={exam.SheetDefNum}
            choices={exams.map((one) => ({ value: one.SheetDefNum, text: nameOf(one) }))}
            onChange={(next) => {
              setChosen(next);
              setName("");
            }}
          />
          <ChoiceField
            label="Its field"
            none="Choose one"
            hint="What the patient's last exam of this kind has there"
            value={name}
            choices={names.map((value) => ({ value, text: value }))}
            onChange={setName}
          />
        </>
      ) : (
        <p className={styles.quiet}>The practice has no exam sheets of its own.</p>
      )}
      <div className={styles.insert}>
        <Button
          {...(!name && { why: exam && names.length === 0 ? "This exam has no such field." : "Choose a field first." })}
          onPress={() => exam && onInsert(`ExamSheet:${exam.Description};${name}`)}
        >
          Insert
        </Button>
        <Button onPress={onClose}>Cancel</Button>
      </div>
    </div>
  );
}
