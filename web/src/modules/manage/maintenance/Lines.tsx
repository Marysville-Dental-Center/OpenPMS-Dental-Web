// SPDX-License-Identifier: AGPL-3.0-or-later
// The checklist and the results of a completion, while it is recorded or corrected (FormMaintRecordEdit). Each is entered in its line.
import { useRef, useState } from "react";
import { Button } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { useToday } from "../../../ui/dates";
import { CheckField, ChoiceField, TextField } from "../../../ui/Field";
import { Status } from "../../../ui/Mark";
import { Section } from "../../../ui/Panel";
import styles from "./Maintenance.module.css";
import { StepPicture } from "./StepPicture";
import { flagText, isLineFlagged, isStep, type Line, limitsText, stored } from "./values";

export interface Entry {
  lines: readonly Line[];
  /** What is wrong with what stands in a line, by its key: what is typed and can't be kept, or what lacks. */
  faults: Readonly<Record<string, string>>;
  /** Files that are chosen and not stored yet, by the key of their line. */
  files: ReadonlyMap<string, File>;
}

export function Lines({
  entry: { lines, faults, files },
  onValue,
  onFile,
  onTickAll,
}: {
  entry: Entry;
  onValue: (key: string, value: string, fault: string | null) => void;
  /** `null`: none any more. */
  onFile: (key: string, file: File | null) => void;
  onTickAll: () => void;
}) {
  const [shown, setShown] = useState<string | null>(null);
  const steps = lines.filter(isStep);
  const results = lines.filter((line) => !isStep(line));
  return (
    <>
      {steps.length > 0 && (
        <Section title="Checklist">
          <ol className={styles.steps}>
            {steps.map((line, index) => (
              <li key={line.key}>
                <CheckField
                  label={`${index + 1}. ${line.label}`}
                  checked={line.value === "1"}
                  onChange={(is) => onValue(line.key, is ? "1" : "0", null)}
                />
                {line.step?.ImageFileName && line.step.MaintStepNum && (
                  <Button
                    kind="subtle"
                    icon="imaging"
                    iconOnly
                    pressed={shown === line.key}
                    onPress={() => setShown(shown === line.key ? null : line.key)}
                  >
                    {`Picture of step ${index + 1}`}
                  </Button>
                )}
                {shown === line.key && line.step?.MaintStepNum && (
                  <StepPicture MaintStepNum={line.step.MaintStepNum} label={`Step ${index + 1}: ${line.label}`} />
                )}
              </li>
            ))}
          </ol>
          <div>
            <Button kind="link" onPress={onTickAll}>
              Tick All
            </Button>
          </div>
        </Section>
      )}
      {results.length > 0 && (
        <Section title="Results">
          {results.map((line) => (
            <Result
              key={line.key}
              line={line}
              fault={faults[line.key]}
              file={files.get(line.key)}
              onValue={(value, fault) => onValue(line.key, value, fault)}
              onFile={(file) => onFile(line.key, file)}
            />
          ))}
        </Section>
      )}
    </>
  );
}

const passes = [
  { value: "1", text: "Pass" },
  { value: "0", text: "Fail" },
];
const answers = [
  { value: "1", text: "Yes" },
  { value: "0", text: "No" },
];
const blank = { value: "", text: "(blank)" };

function Result({
  line,
  fault,
  file,
  onValue,
  onFile,
}: {
  line: Line;
  fault: string | undefined;
  file: File | undefined;
  onValue: (value: string, fault: string | null) => void;
  onFile: (file: File | null) => void;
}) {
  const field = line.field ?? {};
  const limits = limitsText(field);
  const common = {
    label: field.Unit ? `${line.label} (${field.Unit})` : line.label,
    required: field.IsRequired,
    hint: limits || undefined,
    fault,
  };
  const type = field.FieldType;
  return (
    <div className={styles.result}>
      {type === "PassFail" || type === "YesNo" ? (
        <ChoiceField
          {...common}
          value={line.value}
          choices={[...(type === "PassFail" ? passes : answers), ...(field.IsRequired ? [] : [blank])]}
          onChange={(value) => onValue(value, null)}
        />
      ) : type === "Date" ? (
        <DateField {...common} value={line.value || null} onChange={(day, wrong) => onValue(day ?? "", wrong)} />
      ) : type === "Attachment" ? (
        <Attachment line={line} fault={fault} file={file} onFile={onFile} isRequired={Boolean(field.IsRequired)} />
      ) : (
        <Typed {...common} type={type} value={line.value} onValue={onValue} />
      )}
      {isLineFlagged(line) && <Status kind="danger">{flagText(field)}</Status>}
    </div>
  );
}

/** A number or a text. What can't be kept stays as it was typed. */
function Typed({
  type,
  value,
  onValue,
  ...rest
}: {
  label: string;
  type: NonNullable<Line["field"]>["FieldType"];
  value: string;
  onValue: (value: string, fault: string | null) => void;
  required?: boolean | undefined;
  hint?: string | undefined;
  fault?: string | undefined;
}) {
  const today = useToday();
  const [typed, setTyped] = useState(value);
  return (
    <TextField
      {...rest}
      {...(type === "Number" && { inputMode: "decimal" as const })}
      value={typed}
      onChange={(next) => {
        setTyped(next);
        const read = stored(type, next, today);
        if ("fault" in read) onValue("", read.fault);
        else onValue(read.value, null);
      }}
    />
  );
}

function Attachment({
  line,
  fault,
  file,
  isRequired,
  onFile,
}: {
  line: Line;
  fault: string | undefined;
  file: File | undefined;
  isRequired: boolean;
  onFile: (file: File | null) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const name = file?.name ?? line.value;
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset would draw a frame, and the label of a file is read out with its buttons
    <div role="group" aria-label={line.label} className={styles.attachment}>
      <span className={styles.label}>{isRequired ? `${line.label} *` : line.label}</span>
      {name && <span className={styles.file}>{name}</span>}
      <div className={styles.buttons}>
        <Button icon="attach" onPress={() => input.current?.click()}>
          {name ? "Attach another file instead" : "Attach a file"}
        </Button>
        {name && <Button onPress={() => onFile(null)}>Remove the attachment</Button>}
      </div>
      <input
        ref={input}
        type="file"
        hidden
        aria-label={`File for ${line.label}`}
        onChange={(event) => {
          const [chosen] = event.target.files ?? [];
          if (chosen) onFile(chosen);
          // So that the same file can be chosen again.
          event.target.value = "";
        }}
      />
      {fault && <p role="alert">{fault}</p>}
    </div>
  );
}
