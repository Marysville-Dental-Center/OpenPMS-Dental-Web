// SPDX-License-Identifier: AGPL-3.0-or-later
// One result of an order. It is stored with the order, so "Take over" goes back to the order and saves nothing yet.
import { useState } from "react";
import { useUnsaved } from "../../app/panel";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { useAsk } from "../../ui/Dialog";
import { Fields, NoteField, TextField } from "../../ui/Field";
import { Panel, Section } from "../../ui/Panel";
import { PickField, PickManyField } from "../../ui/PickField";
import { observationStatuses, valueTypes } from "./codes.data";
import { FindCode, Group, Hl7TimeField } from "./fields";
import { codedValue, resultFields } from "./fields.data";
import styles from "./Labs.module.css";
import { commentsIn, nameOfResult, orderFlags, type Result, withoutSigns } from "./results";
import type { ResultEdit } from "./useOrder";

/** `undefined`: that is no number. */
const numberIn = (text: string) => (/^-?\d+(?:\.\d+)?$/.test(text.trim()) ? Number(text) : undefined);
const choicesOf = (names: Readonly<Record<string, string>>) =>
  Object.entries(names).map(([value, text]) => ({ value, text }));
const flagChoices = Object.entries(orderFlags).map(([value, { text }]) => ({ value, text }));
/** `H,AA` in the order of the list. */
const flagsText = (flags: ReadonlySet<string>) =>
  Object.keys(orderFlags)
    .filter((one) => flags.has(one))
    .join(",");

const numbers = ["ObservationValueNumeric", "ObservationValueNumber1", "ObservationValueNumber2"] as const;
type NumberField = (typeof numbers)[number];

export function ResultPanel({
  stored,
  edit,
  readOnly,
  onTake,
  onDelete,
  onBack,
  onClose,
}: {
  /** Nothing for a new one. */
  stored: Result | undefined;
  edit: ResultEdit;
  readOnly: boolean;
  onTake: (edit: ResultEdit) => void;
  onDelete: () => void;
  onBack: () => void;
  onClose: () => void;
}) {
  const ask = useAsk();
  const [changes, setChanges] = useState(edit.changes);
  const [note, setNote] = useState("");
  const [typed, setTyped] = useState<Partial<Record<NumberField, string>>>({});
  const [faults, setFaults] = useState<Record<string, string | null>>({});
  const [trouble, setTrouble] = useState("");
  const [showsAll, setAll] = useState(false);
  const mine: Partial<Result> = { ...stored, ...changes };
  const isChanged = changes !== edit.changes || note !== "" || Object.keys(typed).length > 0;
  useUnsaved(isChanged);
  const change = (next: Partial<Result>) => setChanges((before) => ({ ...before, ...next }));
  const faultAt = (name: string) => (fault: string | null) => setFaults((before) => ({ ...before, [name]: fault }));

  const text = (field: "UnitsID" | "ReferenceRange" | "ObservationIdentifierText", label: string, isWide = false) => (
    <TextField
      label={label}
      isWide={isWide}
      maxLength={255}
      value={mine[field] ?? ""}
      readOnly={readOnly}
      onChange={(value) => change({ [field]: value })}
    />
  );
  const numeric = (field: NumberField, label: string) => (
    <TextField
      label={label}
      inputMode="decimal"
      value={typed[field] ?? String(mine[field] ?? "")}
      fault={typed[field] && numberIn(typed[field]) === undefined ? "Enter a number, like 13.9." : null}
      readOnly={readOnly}
      onChange={(value) => setTyped((before) => ({ ...before, [field]: value }))}
    />
  );
  const time = (field: "ObservationDateTime" | "AnalysisDateTime", label: string) => (
    <Hl7TimeField
      label={label}
      value={mine[field] ?? ""}
      readOnly={readOnly}
      onChange={(value) => change({ [field]: value })}
      onFault={faultAt(field)}
    />
  );
  const type = mine.ValueType ?? null;
  const take = () => {
    const given = numbers.filter((field) => typed[field] !== undefined);
    const isWrong = given.some((field) => typed[field] && numberIn(typed[field]) === undefined);
    if (isWrong || Object.values(faults).some(Boolean)) return setTrouble("Please fix data entry errors first.");
    if (nameOfResult(mine) === "Unknown test") return setTrouble("Enter which test it is.");
    const values = Object.fromEntries(given.map((field) => [field, numberIn(typed[field] ?? "") ?? 0]));
    const comment = withoutSigns(note).trim();
    onTake({ changes: { ...changes, ...values }, notes: comment ? [...edit.notes, comment] : edit.notes });
  };
  const remove = async () => {
    const isYes = await ask({
      title: "Delete Lab Result?",
      text: "It goes when the order is saved.",
      yes: "Delete",
      isDanger: true,
    });
    if (isYes) onDelete();
  };
  const notes = [...commentsIn(stored?.Notes), ...edit.notes];
  return (
    <Panel
      title={stored || edit.changes !== changes || Object.keys(changes).length > 0 ? "Lab Result" : "New Lab Result"}
      about={nameOfResult(mine) === "Unknown test" ? undefined : nameOfResult(mine)}
      isUnsaved={isChanged}
      message={trouble && <Bar kind="danger">{trouble}</Bar>}
      buttons={
        <>
          {!readOnly && (
            <Button kind="primary" onPress={take}>
              Take over
            </Button>
          )}
          <Button onPress={onBack}>Back</Button>
          <span className={styles.space} />
          {!readOnly && (
            <Button kind="subtle" icon="delete" onPress={() => void remove()}>
              Delete
            </Button>
          )}
        </>
      }
      onClose={onClose}
    >
      <div className={styles.stack}>
        <Fields>
          {text("ObservationIdentifierText", "Test Performed", true)}
          {!readOnly && (
            <FindCode
              label="Find the Test"
              system="LOINC"
              text={mine.ObservationIdentifierID ?? ""}
              readOnly={readOnly}
              onFind={({ code, text: name, original }) =>
                change({
                  ObservationIdentifierID: code,
                  ObservationIdentifierCodeSystemName: "LN",
                  ObservationIdentifierText: name,
                  ObservationIdentifierTextOriginal: original,
                })
              }
            />
          )}
          <PickField
            label="Value Type"
            value={type}
            canBeNone
            choices={choicesOf(valueTypes)}
            readOnly={readOnly}
            onChange={(value) => change({ ValueType: value as Result["ValueType"] & string })}
          />
          {type === "NM" && numeric("ObservationValueNumeric", "Value")}
          {(type === "ST" || type === "TX" || type === "FT") && (
            <NoteField
              label="Value"
              rows={2}
              value={mine.ObservationValueText ?? ""}
              readOnly={readOnly}
              onChange={(value) => change({ ObservationValueText: value })}
            />
          )}
          {(type === "DT" || type === "TS") && (
            <Hl7TimeField
              label="Value"
              value={mine.ObservationValueDateTime ?? ""}
              readOnly={readOnly}
              onChange={(value) => change({ ObservationValueDateTime: value })}
              onFault={faultAt("value")}
            />
          )}
          {type === "TM" && (
            <TextField
              label="Value"
              placeholder="13:30:00"
              value={mine.ObservationValueTime ?? ""}
              readOnly={readOnly}
              onChange={(value) => change({ ObservationValueTime: value })}
            />
          )}
          {type === "SN" && (
            <>
              <TextField
                label="Comparator"
                placeholder="<"
                value={mine.ObservationValueComparator ?? ""}
                readOnly={readOnly}
                onChange={(value) => change({ ObservationValueComparator: value })}
              />
              {numeric("ObservationValueNumber1", "First Number")}
              <TextField
                label="Separator"
                placeholder="-"
                value={mine.ObservationValueSeparatorOrSuffix ?? ""}
                readOnly={readOnly}
                onChange={(value) => change({ ObservationValueSeparatorOrSuffix: value })}
              />
              {numeric("ObservationValueNumber2", "Second Number")}
            </>
          )}
          {(type === "NM" || type === "SN") && text("UnitsID", "Units")}
          {(type === "NM" || type === "SN") && !readOnly && (
            <FindCode
              label="Find the Units"
              system="UCUM"
              text={mine.UnitsText ?? ""}
              readOnly={readOnly}
              onFind={({ code, text: name, original }) =>
                change({ UnitsID: code, UnitsCodeSystemName: "UCUM", UnitsText: name, UnitsTextOriginal: original })
              }
            />
          )}
          {text("ReferenceRange", "Reference Range")}
          <PickManyField
            label="Abnormal Flags"
            things="flags"
            values={new Set((mine.AbnormalFlags ?? "").split(",").filter(Boolean))}
            choices={flagChoices}
            readOnly={readOnly}
            onChange={(values) => change({ AbnormalFlags: flagsText(values) })}
          />
          <PickField
            label="Observation Status"
            value={mine.ObservationResultStatus ?? null}
            canBeNone
            choices={choicesOf(observationStatuses)}
            readOnly={readOnly}
            onChange={(value) =>
              change({ ObservationResultStatus: value as Result["ObservationResultStatus"] & string })
            }
          />
          {time("ObservationDateTime", "Observed")}
          {time("AnalysisDateTime", "Analyzed")}
        </Fields>
        {(type === "CE" || type === "CWE") && (
          <>
            {!readOnly && (
              <FindCode
                label="Find the Value"
                system="SNOMED CT"
                text={mine.ObservationValueCodedElementText ?? ""}
                readOnly={readOnly}
                onFind={({ code, text: name, original }) =>
                  change({
                    ObservationValueCodedElementID: code,
                    ObservationValueCodedElementText: name,
                    ObservationValueCodedElementCodeSystemName: "SCT",
                    ObservationValueCodedElementTextOriginal: original,
                  })
                }
              />
            )}
            <Group group={codedValue} value={mine} readOnly={readOnly} onChange={change} />
          </>
        )}
        <Section title="Notes">
          {notes.map((one) => (
            <p key={one} className={styles.text}>
              {one}
            </p>
          ))}
          {!readOnly && (
            <NoteField
              label="Add Note"
              rows={2}
              value={note}
              fault={
                withoutSigns(note) !== note
                  ? "The characters |, ^, ~, \\, &, and # can't be in a comment. They are left out."
                  : null
              }
              onChange={setNote}
            />
          )}
        </Section>
        <Button kind="subtle" pressed={showsAll} onPress={() => setAll(!showsAll)}>
          {showsAll ? "Hide Codes and Laboratory" : "Show Codes and Laboratory"}
        </Button>
        {showsAll &&
          resultFields.map((group) => (
            <Group key={group.title} group={group} value={mine} readOnly={readOnly} onChange={change} />
          ))}
      </div>
    </Panel>
  );
}
