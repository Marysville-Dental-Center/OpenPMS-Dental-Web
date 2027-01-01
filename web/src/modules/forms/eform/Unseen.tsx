// SPDX-License-Identifier: AGPL-3.0-or-later
// For the staff: answers that a form has, though their questions don't show any more. None of them is stored or left out without a word.
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { type Answers, type Field, medicationsIn, nameOf } from "./rules";

function wordsOf(field: Field, answers: Answers): string {
  const answer = answers.get(field.key) ?? "";
  const said =
    field.FieldType === "CheckBox"
      ? "checked"
      : field.FieldType === "MedicationList"
        ? medicationsIn(answer)
            .map(({ MedName }) => MedName)
            .join(", ")
        : answer;
  return `${nameOf(field) || "Answer"}: ${said}`;
}

export function Unseen({
  kept,
  ofMinors,
  answers,
  onClear,
}: {
  /** They stay in the form. */
  kept: readonly Field[];
  /** Only the guardian of a minor is asked for them: the API empties them. */
  ofMinors: readonly Field[];
  answers: Answers;
  /** Left out where nothing can be changed. */
  onClear: (() => void) | undefined;
}) {
  const named = (fields: readonly Field[]) => fields.map((field) => wordsOf(field, answers)).join("; ");
  const isOne = kept.length === 1;
  return (
    <>
      {kept.length > 0 && (
        <Bar kind="warning" actions={onClear && <Button onPress={onClear}>{isOne ? "Clear it" : "Clear them"}</Button>}>
          {`${isOne ? "One answer stays in the form, though its question doesn't" : `${kept.length} answers stay in the form, though their questions don't`} show any more. Nothing of ${isOne ? "it" : "them"} goes into the chart by itself. ${named(kept)}`}
        </Bar>
      )}
      {ofMinors.length > 0 && (
        <Bar kind="warning">
          {`Only the guardian of a minor is asked for this, so it goes when a changed answer is saved. ${named(ofMinors)}`}
        </Bar>
      )}
    </>
  );
}
