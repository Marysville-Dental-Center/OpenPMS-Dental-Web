// SPDX-License-Identifier: AGPL-3.0-or-later
// The fields of one page of an eForm, for the staff and for a patient alike: what is asked, with room for a finger, side by side only where there is
// room. After CtrlEFormFill of the Windows app.
import { type ComponentProps, type CSSProperties, type ReactNode, useState } from "react";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { shortDate, useToday } from "../../../ui/dates";
import { CheckField, ChoiceField, NoteField, RadioField, TextField } from "../../../ui/Field";
import styles from "./EForm.module.css";
import { type Family, summaryOf } from "./family";
import { blocksOf } from "./rich";
import {
  type Answers,
  choicesOf,
  dayIn,
  type Field,
  insuranceChoice,
  insuranceItems,
  medicationsIn,
  medicationsText,
  medicationWords,
  nameOf,
  type Page,
  type Width,
} from "./rules";

export interface FieldsProps {
  page: Page;
  widths: ReadonlyMap<string, Width>;
  answers: Answers;
  /** What is missing or wrong, by key. */
  faults: ReadonlyMap<string, string>;
  /** `null`: it couldn't be read, or isn't yet. */
  family: Family | null;
  isLocked: boolean;
  /** A patient has it: what the practice has locked stays as it is, and nothing of the practice shows. */
  isInHand: boolean;
  /** Before the names of its fields, as the staff's page below a patient's has the same ones. */
  prefix: string;
  /** The box of a signature. */
  box: (field: Field) => ReactNode;
  hasNoMedication: boolean;
  onNoMedication: (isNone: boolean) => void;
  onAnswer: (key: string, answer: string) => void;
  /** What is typed there is no value yet, so nothing can be saved. */
  onWrong: (key: string, isWrong: boolean) => void;
  /** For the staff: somebody of the family who isn't there yet. */
  onAddPerson?: ((key: string) => void) | undefined;
  /** In the editor of layouts: what one does with a field as a whole, and what is said of it. What is in it can't be answered then. */
  frameOf?: ((field: Field) => { frame: ComponentProps<"div">; note?: ReactNode }) | undefined;
}

/** For the style sheet, which has another use for it on a phone. */
function wide(width: Width | undefined): CSSProperties {
  if (!width) return {};
  const style =
    "letters" in width
      ? { "--width": `${width.letters}em` }
      : {
          // With the gap behind it, so that 40-40-20 stands in line with 40-40. A hair less, as one too much would send the last to the next line.
          "--width": `calc((100% + var(--space-3)) * ${Math.floor(width.part * 9999) / 10000} - var(--space-3))`,
          "--least": `${width.least}em`,
        };
  return style as CSSProperties;
}
/** They say by themselves what is wrong. */
const hasOwn: readonly Field["FieldType"][] = ["TextField", "DateField"];

export function FormFields(props: FieldsProps) {
  const { page, widths, faults, prefix, frameOf } = props;
  return (
    <div className={styles.rows}>
      {page.rows.map((row) => (
        <div key={row[0]?.key} className={styles.row}>
          {row.map((field) => {
            const fault = hasOwn.includes(field.FieldType) ? undefined : faults.get(field.key);
            const framed = frameOf?.(field);
            if (framed)
              return (
                <div
                  key={field.key}
                  {...framed.frame}
                  className={`${styles.answer} ${framed.frame.className ?? ""}`}
                  style={wide(widths.get(field.key))}
                >
                  <div inert className={styles.still}>
                    <OneField {...props} field={field} />
                  </div>
                  {framed.note}
                </div>
              );
            return (
              <div
                key={field.key}
                id={`${prefix}-${field.key}`}
                className={styles.answer}
                style={wide(widths.get(field.key))}
              >
                <OneField {...props} field={field} />
                {fault && <p className={styles.fault}>{fault}</p>}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function Rich({ label }: { label: string }) {
  return (
    <div className={styles.rich}>
      {blocksOf(label).map(({ align, indent, left, marker, pieces }, at) => (
        <p
          // biome-ignore lint/suspicious/noArrayIndexKey: the paragraphs of one label never change their order
          key={at}
          style={{
            textAlign: align,
            textIndent: indent ? `${indent}em` : undefined,
            marginLeft: left ? `${left}em` : undefined,
          }}
        >
          {marker && <span className={styles.marker}>{marker}</span>}
          {pieces.map(({ text, isBold, isItalic, isUnderlined, size, color, back }, index) => (
            <span
              // biome-ignore lint/suspicious/noArrayIndexKey: as above
              key={index}
              style={{
                fontWeight: isBold ? 700 : undefined,
                fontStyle: isItalic ? "italic" : undefined,
                textDecoration: isUnderlined ? "underline" : undefined,
                fontSize: size === 1 ? undefined : `${size}em`,
                color,
                backgroundColor: back,
              }}
            >
              {text}
            </span>
          ))}
          {pieces.length === 0 && "\u00a0"}
        </p>
      ))}
    </div>
  );
}

/** Which keyboard a tablet shows. */
function keyboardFor({ DbLink }: Field): "tel" | "email" | "numeric" | undefined {
  if (/Phone/.test(DbLink)) return "tel";
  if (/^Email/.test(DbLink)) return "email";
  return DbLink === "SSN" || DbLink === "Zip" ? "numeric" : undefined;
}

function OneField(props: FieldsProps & { field: Field }) {
  const { field, answers, faults, isInHand, box, onAnswer } = props;
  const { key, FieldType, IsRequired, IsTextWrap } = field;
  const name = nameOf(field);
  const inner = {
    ...props,
    answer: answers.get(key) ?? "",
    label: name || "Answer",
    isLocked: props.isLocked || (isInHand && field.IsLocked),
  };
  const { answer, label } = inner;
  const shared = {
    label,
    labelHidden: !name,
    required: IsRequired,
    fault: faults.get(key),
    readOnly: inner.isLocked,
    value: answer,
    onChange: (value: string) => onAnswer(key, value),
  };
  switch (FieldType) {
    case "Label":
      return <Rich label={field.ValueLabel} />;
    case "TextField":
      return IsTextWrap ? (
        <NoteField kind={null} {...shared} />
      ) : (
        <TextField {...shared} inputMode={keyboardFor(field)} />
      );
    case "DateField":
      return <DateAnswer {...shared} onWrong={(isWrong) => props.onWrong(key, isWrong)} />;
    case "CheckBox":
      return (
        <CheckField
          label={IsRequired ? `${label} *` : label}
          checked={answer === "X"}
          readOnly={inner.isLocked}
          onChange={(isChecked) => onAnswer(key, isChecked ? "X" : "")}
        />
      );
    case "RadioButtons":
      return <Choices {...inner} />;
    case "SigBox":
      return <>{box(field)}</>;
    case "MedicationList":
      return <Medications {...inner} />;
    case "PatientList":
      return <PersonOfFamily {...inner} />;
    case "InsPick":
      return <InsuranceOfFamily {...inner} />;
    default:
      // From a newer program. Nothing of it is ever sent back changed.
      return isInHand ? null : (
        <Bar kind="info">{`${name || "A field"} is of a kind that this page doesn't know (${FieldType}). It stays as it is.`}</Bar>
      );
  }
}

type Inner = FieldsProps & { field: Field; answer: string; label: string };

function DateAnswer({
  onWrong,
  ...shared
}: {
  label: string;
  labelHidden: boolean;
  required: boolean;
  fault: string | undefined;
  readOnly: boolean;
  value: string;
  onChange: (value: string) => void;
  onWrong: (isWrong: boolean) => void;
}) {
  const today = useToday();
  const { value, onChange, ...rest } = shared;
  const day = dayIn(value, today);
  // What was typed elsewhere and is no date stays to be read.
  const [isText] = useState(value.trim() !== "" && !day);
  if (isText) return <TextField {...shared} hint="What stands here was no date when the form was opened." />;
  return (
    <DateField
      {...rest}
      value={day}
      onChange={(next, fault) => {
        onWrong(fault !== null);
        if (fault === null && next !== day) onChange(next ? shortDate(next) : "");
      }}
    />
  );
}

function Choices({ field, answer, label, isLocked, onAnswer }: Inner) {
  const choices = choicesOf(field);
  // Two that are stored alike (Other, Nonbinary) are still two for who chooses.
  const [at, setAt] = useState<number | null>(null);
  const isIt = (index: number) => answer !== "" && choices[index]?.stored === answer;
  const now = at !== null && isIt(at) ? at : choices.findIndex((_, index) => isIt(index));
  return (
    <>
      <RadioField
        label={field.IsRequired ? `${label} *` : label}
        value={now < 0 ? null : now}
        choices={choices.map(({ text }, index) => ({
          value: index,
          text: text || `Choice ${index + 1}`,
          ...(isLocked && index !== now && { why: "" }),
        }))}
        onChange={(index) => {
          if (isLocked) return;
          setAt(index);
          onAnswer(field.key, choices[index]?.stored ?? "");
        }}
      />
      {answer !== "" && now < 0 && <p className={styles.quiet}>{`Answered: ${answer}`}</p>}
      {answer !== "" && !field.IsRequired && !isLocked && (
        <Button kind="subtle" onPress={() => onAnswer(field.key, "")}>
          Take the answer back
        </Button>
      )}
    </>
  );
}

function Medications({ field, answer, isLocked, hasNoMedication, onNoMedication, onAnswer }: Inner) {
  const words = medicationWords(field.ValueLabel);
  const [lines, setLines] = useState(() => medicationsIn(answer));
  // What the page itself has sent comes back to it as it was; something else takes its place.
  const [given, setGiven] = useState(answer);
  if (answer !== given) {
    setGiven(answer);
    setLines(medicationsIn(answer));
  }
  const change = (next: typeof lines) => {
    const text = medicationsText(next);
    setLines(next);
    if (next.length > 0) onNoMedication(false);
    // A list that nobody has changed stays as it is stored, however another program has written it.
    if (text === medicationsText(medicationsIn(answer))) return;
    setGiven(text);
    onAnswer(field.key, text);
  };
  const withLine = (at: number, what: Partial<(typeof lines)[number]>) =>
    change(lines.map((line, index) => (index === at ? { ...line, ...what } : line)));
  return (
    <fieldset className={styles.medications}>
      <legend>{field.IsRequired ? `${words.title} *` : words.title}</legend>
      {lines.map((line, at) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a line has nothing else, and each shows only what it is given
        <div key={at} className={styles.medication}>
          <TextField
            label={`${words.name} ${at + 1}`}
            value={line.MedName}
            readOnly={isLocked}
            onChange={(MedName) => withLine(at, { MedName })}
          />
          {words.hasStrength && (
            <TextField
              label={`${words.strength} ${at + 1}`}
              value={line.StrengthFreq}
              readOnly={isLocked}
              onChange={(StrengthFreq) => withLine(at, { StrengthFreq })}
            />
          )}
          {!isLocked && (
            <Button icon="delete" onPress={() => change(lines.filter((_, index) => index !== at))}>
              {words.remove}
            </Button>
          )}
        </div>
      ))}
      <div className={styles.line}>
        {!isLocked && (
          <Button icon="add" onPress={() => change([...lines, { MedName: "", StrengthFreq: "" }])}>
            {words.add}
          </Button>
        )}
        {lines.length === 0 && (
          <CheckField label={words.none} checked={hasNoMedication} readOnly={isLocked} onChange={onNoMedication} />
        )}
      </div>
    </fieldset>
  );
}

function PersonOfFamily({ field, answer, label, family, isLocked, isInHand, onAnswer, onAddPerson }: Inner) {
  const PatNum = Number(answer) || null;
  const people = family?.people ?? [];
  const isGone = family !== null && PatNum !== null && !people.some((one) => one.PatNum === PatNum);
  return (
    <>
      <ChoiceField
        label={label}
        required={field.IsRequired}
        value={PatNum}
        none="Nobody is chosen"
        readOnly={isLocked || !family}
        choices={[
          ...people.map((one) => ({ value: one.PatNum, text: one.name })),
          ...(isGone ? [{ value: PatNum, text: "Somebody who is no longer in the family" }] : []),
        ]}
        onChange={(next) => onAnswer(field.key, String(next))}
      />
      {!family && !isInHand && (
        <p className={styles.quiet}>The family couldn't be read, so nobody can be chosen now.</p>
      )}
      {onAddPerson && family && !isLocked && (
        <Button icon="add" onPress={() => onAddPerson(field.key)}>
          Add family member
        </Button>
      )}
    </>
  );
}

function InsuranceOfFamily({ field, answer, label, family, isLocked, onAnswer }: Inner) {
  const stored = insuranceChoice(answer);
  /** "Existing" was chosen, and no insurance yet. */
  const [isPicking, setPicking] = useState(false);
  const now = isPicking ? 2 : stored;
  const insurances = family?.insurances ?? [];
  const chosen = insurances.find(({ value }) => value === answer);
  return (
    <>
      <RadioField
        label={label}
        value={now}
        choices={insuranceItems(field.PickListVis).map((text, value) => ({
          value,
          text,
          ...(isLocked && value !== now && { why: "" }),
        }))}
        onChange={(choice) => {
          if (isLocked) return;
          setPicking(choice === 2);
          if (choice !== 2) onAnswer(field.key, choice === 1 ? "New" : "");
        }}
      />
      {now === 2 && !isLocked && insurances.length > 0 && (
        <RadioField
          label="Pick insurance that someone in your family already has"
          value={chosen?.value ?? null}
          choices={insurances.map((one) => ({
            value: one.value,
            text: `${one.carrier} - subscriber: ${one.subscriber} - ID: ${one.SubscriberID}${one.isPending ? " (pending)" : ""}`,
          }))}
          onChange={(value) => {
            setPicking(false);
            onAnswer(field.key, value);
          }}
        />
      )}
      {now === 2 && family && insurances.length === 0 && (
        <p className={styles.quiet}>No one in your family has insurance on file. Pick New instead.</p>
      )}
      {now === 2 && !family && <p className={styles.quiet}>The insurance of the family couldn't be read.</p>}
      {isLocked && chosen && <p className={styles.quiet}>{summaryOf(chosen)}</p>}
      {stored === 2 && family && !chosen && !isPicking && (
        <p className={styles.quiet}>The insurance that was chosen is no longer on file.</p>
      )}
    </>
  );
}
