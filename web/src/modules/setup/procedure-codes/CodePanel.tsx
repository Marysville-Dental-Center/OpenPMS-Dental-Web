// SPDX-License-Identifier: AGPL-3.0-or-later
// Edit Procedure Code (FormProcCodeEdit.cs), in three parts: what it is, what goes to insurance, and its fees.
import { useRef, useState } from "react";
import { ask } from "../../../api/client";
import { insertAt } from "../../../app/autoNotes";
import { useApi } from "../../../app/data";
import { Link } from "../../../app/Link";
import { defsOf, prefOf, useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useOpenPanel } from "../../../app/panels";
import { useRights } from "../../../app/rights";
import { Button } from "../../../ui/Button";
import { ChoiceField, NoteField, TextField } from "../../../ui/Field";
import { PickField } from "../../../ui/PickField";
import { Segments } from "../../../ui/Segments";
import { PatternField } from "../PatternField";
import { stepOf } from "../pattern";
import { type FieldOf, RecordPanel } from "../RecordPanel";
import { useTable } from "../table";
import { CodeFees } from "./CodeFees";
import { CodeNotes } from "./CodeNotes";
import {
  canHaveRange,
  type Draft,
  draftOf,
  faultOf,
  hasPaintText,
  mostIcds,
  onlyIfs,
  paintTypes,
  requestOf,
  treatAreas,
} from "./code";
import type { Code } from "./list";
import type { CodeLists } from "./ProcedureCodes";
import styles from "./ProcedureCodes.module.css";
import type { useMayEditFee } from "./useFees";

const table = {
  lists: ["ProcedureCodes"],
  key: "CodeNum",
  get: "getProcedureCode",
  create: "createProcedureCode",
  update: "updateProcedureCode",
  // A code is never deleted; it goes into a hidden category.
  remove: "clearTCodes",
} as const;

const parts = [
  { value: "procedure", text: "Procedure" },
  { value: "insurance", text: "Insurance" },
  { value: "fees", text: "Fees" },
] as const;
type Part = (typeof parts)[number]["value"];
/** The part one was in last, for the next code. */
let lastPart: Part = "procedure";

const words = (names: readonly string[]) => names.map((value) => ({ value, text: value }));

export function CodePanel({
  code,
  lists,
  clinics,
  isMedical,
  readOnly,
  onClose,
}: {
  code: Code;
  lists: CodeLists;
  clinics: Parameters<typeof useMayEditFee>[0];
  isMedical: boolean;
  readOnly: boolean;
  onClose: () => void;
}) {
  const [first] = useState(() => draftOf(code));
  const [part, setPart] = useState<Part>(lastPart);
  const [note, setNote] = useState<"C" | "TP">("C");
  const { save, isSaving } = useTable<"CodeNum", Code>(table);
  const tell = useTell();
  const { missing } = useRights();
  const openPanel = useOpenPanel();
  const about = `${code.ProcCode} · ${code.Descript}`;
  const minutes = stepOf(prefOf(lists.Prefs, "AppointmentTimeIncrement"));
  const categories = defsOf(lists.Defs, "ProcCodeCats", { withHidden: true });
  const isHiddenOne = categories.some(({ DefNum, IsHidden }) => DefNum === code.ProcCat && IsHidden);

  const store = async (draft: Draft) => {
    // Only a word about them: the list of ICD-10 codes can be out of date.
    const Icd10Codes = draft.icds.filter((one) => !first.icds.includes(one));
    const known =
      Icd10Codes.length > 0 ? await ask("listIcd10s", { Query: { Icd10Codes } }, {}).catch(() => null) : null;
    const answer = await save(code, requestOf(draft, first));
    const unknown = known
      ? Icd10Codes.filter((one) => !known.data.Items.some(({ Icd10Code }) => Icd10Code === one))
      : [];
    if (answer === null && unknown.length > 0)
      tell({ kind: "warning", text: `Saved. ICD-10 code(s) ${unknown.join(", ")} not recognized in database.` });
    return answer;
  };

  const procedure = (draft: Draft): FieldOf<Draft>[] => [
    { kind: "text", name: "AbbrDesc", label: "Abbreviation", maxLength: 50 },
    {
      kind: "choice",
      name: "ProcCat",
      label: "Category",
      choices: categories
        .filter(({ IsHidden }) => !IsHidden || isHiddenOne)
        .map(({ DefNum, ItemName, IsHidden }) => ({
          value: DefNum,
          text: IsHidden ? `${ItemName} (hidden)` : ItemName,
        })),
    },
    { kind: "text", name: "Descript", label: "Description" },
    { kind: "text", name: "LaymanTerm", label: "Layman's Term" },
    {
      kind: "own",
      label: "area and paint",
      show: (_, set) => (
        <div className={styles.beside}>
          {!isMedical && (
            <ChoiceField
              label="Treatment Area"
              value={draft.TreatArea}
              readOnly={readOnly}
              choices={words(treatAreas)}
              onChange={(next) => {
                const TreatArea = next as Draft["TreatArea"];
                set({ TreatArea, ...(!canHaveRange(TreatArea) && { AreaAlsoToothRange: false }) });
              }}
            />
          )}
          <ChoiceField
            label="Paint Type"
            value={draft.PaintType}
            readOnly={readOnly}
            choices={words(paintTypes)}
            onChange={(next) => set({ PaintType: next as Draft["PaintType"] })}
          />
          {hasPaintText(draft) && (
            <TextField
              label="Paint Text"
              value={draft.PaintText}
              readOnly={readOnly}
              maxLength={255}
              onChange={(PaintText) => set({ PaintText })}
            />
          )}
        </div>
      ),
    },
    {
      kind: "record",
      name: "ProvNumDefault",
      label: "Assign To Prov",
      choices: lists.Providers.filter(({ IsHidden, ProvNum }) => !IsHidden || ProvNum === draft.ProvNumDefault).map(
        ({ ProvNum, Abbr }) => ({ value: ProvNum, text: Abbr }),
      ),
    },
    { kind: "color", name: "GraphicColor", label: "Color Override", mayBeNone: true },
    {
      kind: "switch",
      name: "AreaAlsoToothRange",
      label: "& Tooth Range",
      hint: "For a quadrant or an arch",
      isOff: isMedical || !canHaveRange(draft.TreatArea),
    },
    { kind: "switch", name: "IsHygiene", label: "Is Hygiene procedure" },
    { kind: "switch", name: "IsProsth", label: "Is Prosthesis", hint: "Crown, bridge, denture, RPD" },
    { kind: "switch", name: "IsRadiology", label: "Is Radiology", hint: "Bitewing, panoramic, FMX" },
    { kind: "switch", name: "IsTaxed", label: "Auto Tax" },
    { kind: "switch", name: "bypasses", label: "Bypass Global Lock Date", hint: "Only while its fee is zero" },
    {
      kind: "own",
      label: "time",
      show: (_, set) => (
        <PatternField
          label="Time Pattern"
          steps={draft.ProcTime}
          minutes={minutes}
          none="No time"
          readOnly={readOnly}
          onChange={(ProcTime) => set({ ProcTime })}
        />
      ),
    },
    {
      kind: "own",
      label: "notes",
      show: (_, set) => (
        <section aria-label="Default notes" className={styles.own}>
          <div>
            <Segments
              label="Default note"
              value={note}
              segments={[
                { value: "C", text: "Completed Note" },
                { value: "TP", text: "TP'd Note" },
              ]}
              onChange={setNote}
            />
          </div>
          <WithAutoNote
            key={note}
            label={note === "C" ? "Completed Note" : "TP'd Note"}
            value={note === "C" ? draft.DefaultNote : draft.DefaultTPNote}
            readOnly={readOnly}
            onChange={(next) => set(note === "C" ? { DefaultNote: next } : { DefaultTPNote: next })}
          />
          <CodeNotes
            key={`of ${note}`}
            code={code.CodeNum}
            isPlanned={note === "TP"}
            providers={lists.Providers}
            minutes={minutes}
            usual={{ ProcTime: draft.ProcTime, Note: note === "C" ? draft.DefaultNote : draft.DefaultTPNote }}
            readOnly={readOnly}
          />
        </section>
      ),
    },
  ];
  const insurance = (draft: Draft): FieldOf<Draft>[] => [
    { kind: "switch", name: "NoBillIns", label: "Do not usually bill to Ins" },
    {
      kind: "own",
      label: "Insurance plans",
      show: () => <Link to={`/insurance/plans?code=${code.CodeNum}`}>Those that bill it otherwise</Link>,
    },
    { kind: "text", name: "AlternateCode1", label: "Alt Code", hint: "For some Medicaid", maxLength: 15 },
    { kind: "text", name: "MedicalCode", label: "Medical Code", maxLength: 15 },
    { kind: "text", name: "SubstitutionCode", label: "Ins. Subst Code", maxLength: 25 },
    {
      kind: "choice",
      name: "SubstOnlyIf",
      label: "Only if",
      choices: words(onlyIfs),
    },
    {
      kind: "text",
      name: "baseUnits",
      label: "Base Units",
      hint: "Zero unless for some medical claims",
      isNumber: true,
      maxLength: 3,
    },
    { kind: "text", name: "DrugNDC", label: "Drug NDC", hint: "11 digits or blank" },
    { kind: "text", name: "RevenueCodeDefault", label: "Default Revenue Code" },
    {
      kind: "own",
      label: "icds",
      show: (_, set) => <Icds value={draft.icds} readOnly={readOnly} onChange={(icds) => set({ icds })} />,
    },
    {
      kind: "note",
      name: "DefaultClaimNote",
      label: "Default Claim Note",
      hint: "The default claim note will also be used in preauths.",
    },
  ];
  return (
    <RecordPanel
      title="Edit Procedure Code"
      about={about}
      first={first}
      readOnly={readOnly}
      faultOf={(draft) => faultOf(draft, lists.ProcedureCodes)}
      onSave={store}
      isSaving={isSaving}
      onClose={onClose}
      buttons={() => (
        <Button
          {...missing("ProcCodeEdit")}
          onPress={() =>
            void openPanel("audit", { Kind: "ProcedureCode", Key: code.CodeNum, about }, { comesBack: true })
          }
        >
          Audit Trail
        </Button>
      )}
      fields={(draft) => [
        {
          kind: "own",
          label: "parts",
          show: () => (
            <Segments
              label="Part"
              value={part}
              segments={parts}
              onChange={(next) => {
                lastPart = next;
                setPart(next);
              }}
            />
          ),
        },
        ...(part === "procedure" ? procedure(draft) : part === "insurance" ? insurance(draft) : []),
        ...(part === "fees"
          ? [
              {
                kind: "own" as const,
                label: "fees",
                show: () => <CodeFees code={code} lists={lists} clinics={clinics} />,
              },
            ]
          : []),
      ]}
    />
  );
}

/** A note into which one puts the name of an auto note, in brackets: its questions come when the note is used. */
function WithAutoNote({
  label,
  value,
  readOnly,
  onChange,
}: {
  label: string;
  value: string;
  readOnly: boolean;
  onChange: (value: string) => void;
}) {
  const caret = useRef<number | null>(null);
  const { lists } = useLists("AutoNotes");
  return (
    <div
      onSelect={(event) => {
        if (event.target instanceof HTMLTextAreaElement) caret.current = event.target.selectionStart;
      }}
    >
      <NoteField
        kind={label.includes("Claim") ? "Claim" : "Procedure"}
        label={label}
        hint={label === "Completed Note" ? "Goes into the note of the procedure when it is completed" : undefined}
        value={value}
        readOnly={readOnly}
        onChange={onChange}
      />
      {!readOnly && (
        <PickField
          label="Auto Note"
          none="Insert an auto note"
          value={null}
          choices={(lists?.AutoNotes ?? []).map(({ AutoNoteNum, AutoNoteName }) => ({
            value: AutoNoteNum,
            text: AutoNoteName,
          }))}
          onChange={(key) => {
            const name = lists?.AutoNotes.find(({ AutoNoteNum }) => AutoNoteNum === key)?.AutoNoteName;
            if (name) onChange(insertAt(value, `[[${name}]]`, caret.current));
          }}
        />
      )}
    </div>
  );
}

function Icds({
  value,
  readOnly,
  onChange,
}: {
  value: readonly string[];
  readOnly: boolean;
  onChange: (value: readonly string[]) => void;
}) {
  const [typed, setTyped] = useState("");
  const Search = typed.trim();
  const isSought = Search.length > 1;
  const { data } = useApi("listIcd10s", { Query: { Search, Limit: 8 } }, { isOn: isSought, keepsLast: true });
  const found = isSought ? (data?.data.Items ?? []) : [];
  const add = (code: string) => {
    const some = code.split(",").map((one) => one.replaceAll(/\s/g, ""));
    onChange([...value, ...some.filter(Boolean)]);
    setTyped("");
  };
  return (
    <section className={styles.own} aria-label="ICD-10 codes">
      <h3>ICD-10s, up to {mostIcds}</h3>
      {value.length > 0 && (
        <ul className={styles.icds}>
          {value.map((one, at) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: one can be typed twice
            <li key={`${one} ${at}`}>
              {one}
              {!readOnly && (
                <Button
                  kind="subtle"
                  icon="close"
                  iconOnly
                  onPress={() => onChange(value.filter((_, other) => other !== at))}
                >
                  {`Remove ${one}`}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!readOnly && value.length < mostIcds && (
        <>
          <TextField
            label="Add an ICD-10 code"
            placeholder="A code or a word, then Enter"
            value={typed}
            onChange={setTyped}
            onKeyDown={(event) => {
              if (event.key !== "Enter" || !Search) return;
              event.preventDefault();
              const own = found.find(({ Icd10Code }) => Icd10Code?.toLowerCase() === Search.toLowerCase());
              add(own?.Icd10Code ?? Search);
            }}
          />
          {found.length > 0 && (
            <ul className={styles.icdsFound} aria-label="ICD-10 codes that fit">
              {found.map(({ Icd10Num, Icd10Code = "", Description }) => (
                <li key={Icd10Num}>
                  <Button kind="link" onPress={() => add(Icd10Code)}>
                    {`${Icd10Code} ${Description}`}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
