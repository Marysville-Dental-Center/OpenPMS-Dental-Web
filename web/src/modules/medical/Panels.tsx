// SPDX-License-Identifier: AGPL-3.0-or-later
// Each entry of the lists opens beside the page: medication, allergy, problem, family health, vital signs, and the notes of Medical Info.
import { type ReactNode, useState } from "react";
import { otherText, useBegun } from "../../app/begun";
import { useApi } from "../../app/data";
import { useDecisions } from "../../app/decisions";
import { isPrefOn } from "../../app/lists";
import { useSidePanel } from "../../app/panel";
import { usePatients } from "../../app/patient";
import { useSave } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { Facts } from "../../ui/Card";
import { DateField } from "../../ui/DateField";
import { useChoose } from "../../ui/Dialog";
import { shortDate, useToday } from "../../ui/dates";
import { CheckField, ChoiceField, Field, Fields, NoteField, TextField } from "../../ui/Field";
import { Section } from "../../ui/Panel";
import { PickField, PickManyField } from "../../ui/PickField";
import { Beside, Entry, type Ready, useMayChange } from "./Entry";
import {
  allergyFaults,
  allergyFields,
  functionalStatuses,
  heightCodes,
  infoFields,
  linesOf,
  medicationFields,
  numberIn,
  problemFields,
  problemStatuses,
  problemTypes,
  relationships,
  relativeFaults,
  relativeFields,
  vitalsBody,
  vitalsFaults,
  vitalsFields,
  weightCodes,
} from "./fields";
import { changesOf, codeOfRefusal, refusalWords, useForm } from "./form";
import {
  allergyName,
  bmiOf,
  etagOf,
  type History,
  isOther,
  isTaken,
  type Medication,
  medicationName,
  sourceOf,
  weightWords,
} from "./history";
import { AddToList, FindRxNorm, FindSnomed } from "./Lookups";
import styles from "./Medical.module.css";
import {
  type AnySaved,
  isChangedElsewhere,
  useAllergies,
  useInfo,
  useMedications,
  useProblems,
  useRelatives,
  useVitals,
} from "./saves";
import { useTakeAway } from "./useTakeAway";

/** A record of the patient, or a new one. */
export interface EntryProps {
  PatNum: number;
  number?: number | undefined;
}
const nothing = () => ({});

/** A value that only is looked at: it can be read, marked and copied, but isn't a field. */
function Fixed({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Field label={label}>
      {(ties) => (
        <output id={ties.id} className={styles.fixed}>
          {children || " "}
        </output>
      )}
    </Field>
  );
}

// ---- Medication ----------------------------------------------------------------------------------------------------------------------

export interface NewMedication {
  MedicationNum: number;
  DateStart: string;
  ProvNum: number | null;
}
export function MedicationPanel({
  first,
  onSaved,
  ...props
}: EntryProps & {
  /** What a new one begins with, when it comes from tobacco use. */
  first?: NewMedication;
  onSaved?: (DateStart: string | null) => void;
}) {
  return (
    <Beside PatNum={props.PatNum} title="Medication for Patient">
      {(medical) => <OfMedication {...props} medical={medical} first={first} onSaved={onSaved} />}
    </Beside>
  );
}

function OfMedication({
  PatNum,
  number,
  medical,
  first,
  onSaved,
}: EntryProps & {
  medical: Ready;
  first: NewMedication | undefined;
  onSaved: ((DateStart: string | null) => void) | undefined;
}) {
  const { history, lists, names, readAgain } = medical;
  const today = useToday();
  const saves = useMedications(medical);
  const mayGoOn = useDecisions(PatNum);
  const { mayTake, mayStop, told, taken } = useTakeAway(PatNum);
  const { isLocked, why } = useMayChange("PatMedicationListEdit");
  const [isFinding, setFinding] = useState(false);
  const find = (now: History) => now.Medications.find((one) => one.MedicationPatNum === number);
  const [row] = useState<Medication | undefined>(() => find(history));
  const isNew = number === undefined;
  const codeOf = (MedicationNum: number | null) =>
    lists.Medications.find((one) => one.MedicationNum === MedicationNum)?.RxCui ?? 0;
  const form = useForm({
    stored: {
      fields: medicationFields(row ?? (first && { ...first, RxCui: codeOf(first.MedicationNum) })),
      etag: etagOf(history, "medicationpats", number),
    },
    isNew,
    check: (mine) => (isNew ? { MedicationNum: mine.MedicationNum ? null : "Choose a medication." } : nothing()),
    send: async (mine, changes, etag) => {
      const { MedicationNum, RxCui } = mine;
      // That it ended, or ends today: others don't see it any more.
      const isStopped = Boolean(row && isTaken(row, today) && changes.DateStop && changes.DateStop <= today);
      if (isStopped && row) {
        const name = medicationName(row, names);
        const isMeant =
          changes.DateStop === today
            ? await mayStop(name)
            : await mayTake(`the medication ${name}`, { under: "Discontinued" });
        if (!isMeant) return null;
      }
      const entered = MedicationNum
        ? ({ Kind: "Medication", MedicationNum, IsNew: isNew } as const)
        : RxCui > 0
          ? ({ Kind: "RxNorm", RxCui, IsNew: isNew } as const)
          : null;
      if (entered && !(await mayGoOn([entered], isNew ? "Add" : "Save"))) return null;
      const saved = isNew ? await saves.add({ PatNum, ...mine }) : await saves.change(number, changes, etag);
      if (saved.ok) onSaved?.(mine.DateStart);
      if (saved.ok && isStopped && row)
        told(`${medicationName(row, names)}: stopped.`, () =>
          saves.change(number ?? 0, { DateStop: row.DateStop ?? null }, saved.etag ?? undefined),
        );
      return saved;
    },
    readAgain,
    pick: (now) => {
      const own = find(now);
      return own && { fields: medicationFields(own), etag: etagOf(now, "medicationpats", number) };
    },
  });
  const { mine, faults, set, take } = form;
  const code = useApi(
    "listRxNorms",
    { Query: { RxCui: String(mine.RxCui) } },
    { isOn: mine.RxCui > 0, old: { types: ["codesystem.updated"] } },
  ).data?.data.Items[0]?.Description;
  const own = lists.Medications.find((one) => one.MedicationNum === mine.MedicationNum);
  const generic = names.generic(mine.MedicationNum);
  const isBrand = generic && generic.MedicationNum !== mine.MedicationNum;
  const isOrder = row !== undefined && sourceOf(row) !== "";
  const current = new Set(history.Medications.filter((one) => isTaken(one, today)).map((one) => one.MedicationNum));
  const choices = lists.Medications.map((one) => ({
    value: one.MedicationNum,
    text: one.MedName,
    about: current.has(one.MedicationNum)
      ? "Active already"
      : one.GenericNum === one.MedicationNum
        ? undefined
        : names.generic(one.MedicationNum)?.MedName,
    isHidden: one.IsHidden,
  })).toSorted((one, other) => one.text.localeCompare(other.text));
  const rxNorm = mine.RxCui > 0 ? (code ?? String(mine.RxCui)) : "None chosen";
  return (
    <Entry
      title="Medication for Patient"
      form={form}
      beginsAt={isNew && "Drug Name"}
      why={why}
      remove={
        row && number !== undefined
          ? {
              word: "Remove",
              question: () =>
                mayTake(`the medication ${medicationName(row, names)} with its patient notes`, { isErased: true }),
              send: (etag) => taken(row ? medicationName(row, names) : "", saves.remove(number, etag)),
            }
          : undefined
      }
      buttons={!isNew && <Button onPress={() => set({ DateStop: today })}>Stop Today</Button>}
    >
      <Fields>
        {isNew ? (
          <PickField
            label="Drug Name"
            required
            isWide
            value={mine.MedicationNum}
            choices={choices}
            none="Search the medication list"
            fault={faults.MedicationNum}
            onChange={(MedicationNum) => set({ MedicationNum, RxCui: codeOf(MedicationNum) })}
          />
        ) : (
          <TextField
            label="Drug Name"
            isWide
            readOnly
            value={own?.MedName ?? (row ? medicationName(row, names) : "")}
            onChange={nothing}
          />
        )}
      </Fields>
      {isNew && <AddToList what="medication" onAdded={(MedicationNum) => set({ MedicationNum, RxCui: 0 })} />}
      <Facts
        facts={[
          ...(generic ? [{ name: "Generic Name", value: isBrand ? generic.MedName : "Is the generic" }] : []),
          { name: "RxNorm", value: rxNorm },
        ]}
      />
      {isOrder && !isLocked && !isFinding && (
        <Button kind="subtle" icon="search" onPress={() => setFinding(true)}>
          Choose another RxNorm code
        </Button>
      )}
      {isFinding && (
        <FindRxNorm
          label="RxNorm"
          first={row?.MedDescript ?? ""}
          onFind={({ code: found }) => {
            set({ RxCui: Number(found) });
            setFinding(false);
          }}
        />
      )}
      <Fields>
        <NoteField
          kind="MedicationPat"
          label={
            isPrefOn(lists.Prefs, "ShowFeatureEhr") ? "Count, Instructions, and Refills" : "Notes for this Patient"
          }
          hint="How it is taken and how much. Shows in the list."
          rows={linesOf(mine.PatNote, 3)}
          readOnly={isLocked}
          value={mine.PatNote}
          onChange={(PatNote) => set({ PatNote })}
        />
        <DateField
          label="Date Start"
          hint="Empty: unknown"
          readOnly={isLocked}
          value={mine.DateStart}
          fault={faults.DateStart}
          onChange={take("DateStart")}
        />
        <DateField
          label="Date Stop"
          hint="Empty: still taken"
          readOnly={isLocked}
          value={mine.DateStop}
          fault={faults.DateStop}
          onChange={take("DateStop")}
        />
        <PickField
          label="Provider"
          isWide
          canBeNone
          none="none"
          readOnly={isLocked || row?.IsCpoe === true}
          hint={row?.IsCpoe ? "Entered by the provider as an order, so it can't be changed." : undefined}
          value={mine.ProvNum}
          choices={lists.Providers.map(({ ProvNum, Abbr, FName, LName, IsHidden }) => ({
            value: ProvNum,
            short: Abbr,
            text: [FName, LName].filter(Boolean).join(" ") || Abbr,
            isHidden: IsHidden,
          }))}
          onChange={(ProvNum) => set({ ProvNum })}
        />
      </Fields>
      {generic && (
        <NotesForAll key={generic.MedicationNum} MedicationNum={generic.MedicationNum} notes={generic.Notes} />
      )}
      {row && (
        <p className={styles.quiet}>
          {[
            sourceOf(row) && `From ${sourceOf(row)}`,
            row.DateTStamp && `Last changed on ${shortDate(row.DateTStamp.slice(0, 10))}`,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}
    </Entry>
  );
}

/** The notes of the generic in the practice's list: every patient's row shows them. */
function NotesForAll({ MedicationNum, notes }: { MedicationNum: number; notes: string }) {
  const { isLocked, why } = useMayChange("MedicationDefEdit");
  const [isOpen, setOpen] = useState(false);
  // One begins with what is stored, which comes with its version.
  const stored = useApi(
    "getMedication",
    { Path: { MedicationNum } },
    { isOn: isOpen, isReread: true, old: { types: ["medication.*"] } },
  );
  const now = stored.data && { Notes: stored.data.data.Notes ?? "", etag: stored.data.etag };
  return (
    <section className={styles.forAll} aria-label="Medication Notes">
      <div className={styles.forAllLine}>
        <strong>Medication Notes</strong> <span className={styles.quiet}>for all patients</span>
        {!isOpen && (
          <Button kind="subtle" {...(isLocked && { why })} onPress={() => setOpen(true)}>
            Edit
          </Button>
        )}
      </div>
      {isOpen && now ? (
        <TypedForAll
          MedicationNum={MedicationNum}
          now={now}
          onOld={() => void stored.refetch()}
          onEnd={() => setOpen(false)}
        />
      ) : (
        <p>{notes || <span className={styles.quiet}>Nothing entered</span>}</p>
      )}
      {isOpen && !now && stored.isError && (
        <Bar
          kind="danger"
          actions={
            <>
              <Button onPress={() => void stored.refetch()}>Retry</Button>
              <Button onPress={() => setOpen(false)}>Cancel</Button>
            </>
          }
        >
          {refusalWords(stored.error)}
        </Bar>
      )}
    </section>
  );
}

function TypedForAll({
  MedicationNum,
  now,
  onOld,
  onEnd,
}: {
  MedicationNum: number;
  now: { Notes: string; etag: string | null };
  onOld: () => void;
  onEnd: () => void;
}) {
  const [draft, setDraft] = useState(now.Notes);
  const [trouble, setTrouble] = useState("");
  const { save, isSaving } = useSave("updateMedication");
  const { from, first, refused } = useBegun(true, now);
  const send = async () => {
    if (draft === from.Notes) return onEnd();
    const saved = await save({ Path: { MedicationNum }, Body: { Notes: draft } }, { etag: from.etag });
    if (saved.ok) return onEnd();
    refused(saved.error);
    setTrouble(refusalWords(saved.error));
    onOld();
  };
  return (
    <>
      {trouble && <Bar kind="danger">{trouble}</Bar>}
      <NoteField
        kind="MedicationEdit"
        label="Medication Notes for all patients"
        labelHidden
        rows={3}
        value={draft}
        onChange={setDraft}
        hint={now.Notes !== first.Notes ? otherText(now.Notes) : undefined}
      />
      <div className={styles.forAllLine}>
        <Button busy={isSaving} onPress={() => void send()}>
          Save for all patients
        </Button>
        <Button kind="subtle" onPress={onEnd}>
          Cancel
        </Button>
      </div>
    </>
  );
}

// ---- What a patient typed as "Other" -------------------------------------------------------------------------------------------------

/** Three ways, as in the old window: into the entry that is there, beside it, or not at all. */
function useMerge() {
  const choose = useChoose();
  return async (what: string, name: string): Promise<boolean | null> => {
    const chosen = await choose({
      title: "Merge them?",
      text: `This patient already has an active ${what} named '${name}'. Merging sets the Other entry inactive and keeps the existing ${what}.`,
      choices: [
        { value: "merge", label: "Merge" },
        { value: "both", label: "Keep both active" },
      ],
    });
    return chosen === null ? null : chosen === "merge";
  };
}

/** The one in the list whose name has every word that the patient typed, if there is only one. */
export function likely(
  typed: string,
  choices: readonly { value: number; text: string; isHidden?: boolean | undefined }[],
) {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return null;
  const fits = choices.filter(
    ({ text, isHidden }) => !isHidden && words.every((word) => text.toLowerCase().includes(word)),
  );
  return fits.length === 1 ? (fits[0]?.value ?? null) : null;
}

function ConvertOther({
  what,
  typed,
  keep,
  choices,
  isBusy,
  onConvert,
}: {
  what: "allergy" | "problem";
  typed: string;
  /** What becomes of the typed text. */
  keep: string;
  choices: readonly { value: number; text: string; isHidden?: boolean | undefined }[];
  isBusy: boolean;
  onConvert: (number: number, keepsText: boolean) => void;
}) {
  const [number, setNumber] = useState(() => likely(typed, choices));
  const [keeps, setKeeps] = useState(false);
  const [fault, setFault] = useState<string | null>(null);
  return (
    <section className={styles.forAll} aria-label="Convert">
      <p>{`Patient entered: ${typed}`}</p>
      <PickField
        label={`Convert to a listed ${what}`}
        value={number}
        choices={choices}
        none="Search the list"
        showHidden="Show hidden"
        fault={fault}
        onChange={(next) => {
          setNumber(next);
          setFault(null);
        }}
      />
      <AddToList what={what} first={typed} onAdded={setNumber} />
      <CheckField label={keep} checked={keeps} onChange={setKeeps} />
      <Button
        busy={isBusy}
        onPress={() =>
          number === null
            ? setFault(`Pick ${what === "allergy" ? "an" : "a"} ${what} from the list.`)
            : onConvert(number, keeps)
        }
      >
        Convert
      </Button>
    </section>
  );
}

// ---- Allergy -------------------------------------------------------------------------------------------------------------------------

export function AllergyPanel(props: EntryProps) {
  const title = props.number === undefined ? "Add Allergy" : "Allergy Edit";
  return (
    <Beside PatNum={props.PatNum} title={title}>
      {(medical) => <OfAllergy {...props} medical={medical} title={title} />}
    </Beside>
  );
}

function OfAllergy({ PatNum, number, medical, title }: EntryProps & { medical: Ready; title: string }) {
  const { history, readAgain } = medical;
  const saves = useAllergies(medical);
  const mayGoOn = useDecisions(PatNum);
  const merge = useMerge();
  const { isLocked, why } = useMayChange("PatAllergyListEdit");
  const [isFinding, setFinding] = useState(false);
  const definitions = useApi("listAllergyDefs", { Query: { Limit: 1000 } }, { old: { types: ["allergydef.*"] } });
  const find = (now: History) => now.Allergies.find((one) => one.AllergyNum === number);
  const [row] = useState(() => find(history));
  const isNew = number === undefined;
  const { mayTake, told, taken } = useTakeAway(PatNum);
  const name = row ? allergyName(row) : "";
  const isTakenAway = (changes: { StatusIsActive?: boolean }) =>
    Boolean(row?.StatusIsActive) && changes.StatusIsActive === false;
  const mayChange = async (changes: { StatusIsActive?: boolean }) =>
    !isTakenAway(changes) || (await mayTake(`the allergy ${name}`, { under: "Inactive" }));
  const form = useForm({
    stored: { fields: allergyFields(row), etag: etagOf(history, "allergies", number) },
    isNew,
    check: allergyFaults,
    send: async (mine, changes, etag) => {
      const AllergyDefNum = mine.AllergyDefNum ?? 0;
      if (!(await mayChange(changes))) return null;
      if (!(await mayGoOn([{ Kind: "Allergy", AllergyDefNum, IsNew: isNew }], isNew ? "Add" : "Save"))) return null;
      if (isNew) return await saves.add({ PatNum, ...mine });
      const saved = await saves.change(number, changes, etag);
      if (saved.ok && isTakenAway(changes))
        told(`${name}: set inactive.`, () => saves.change(number, { StatusIsActive: true }, saved.etag ?? undefined));
      return saved;
    },
    readAgain,
    pick: (now) => {
      const own = find(now);
      return own && { fields: allergyFields(own), etag: etagOf(now, "allergies", number) };
    },
  });
  const { mine, faults, set, take } = form;
  const reaction = useApi(
    "listSnomeds",
    { Query: { SnomedCode: mine.SnomedReaction } },
    { isOn: mine.SnomedReaction !== "", old: { types: ["codesystem.updated"] } },
  ).data?.data.Items[0]?.Description;
  const active = new Set(history.Allergies.filter((one) => one.StatusIsActive).map((one) => one.AllergyDefNum));
  const listed = definitions.data?.data.Items.map(({ AllergyDefNum = 0, Description = "", IsHidden = false }) => ({
    value: AllergyDefNum,
    text: IsHidden ? `${Description} (hidden)` : Description,
    about: isNew && active.has(AllergyDefNum) ? "Active already" : undefined,
    isHidden: IsHidden,
  })).toSorted((one, other) => one.text.localeCompare(other.text));
  // Until the list is there its own name stands in it.
  const choices = listed ?? (row?.AllergyDefNum ? [{ value: row.AllergyDefNum, text: allergyName(row) }] : []);
  const convert = async (AllergyDefNum: number, KeepText: boolean) => {
    const same = history.Allergies.find(
      (one) => one.StatusIsActive && one.AllergyDefNum === AllergyDefNum && one.AllergyNum !== number,
    );
    const Merge = mine.StatusIsActive && same ? await merge("allergy", allergyName(same)) : false;
    if (Merge === null || number === undefined) return;
    await closeWhen(
      form.sendWith(async (changes, etag) => {
        const { AllergyDefNum: _, Reaction, ...others } = changes;
        if (!(await mayChange(changes))) return null;
        return saves.convert(
          number,
          { ...others, ...(KeepText && Reaction !== undefined && { Reaction }), AllergyDefNum, KeepText, Merge },
          etag,
        );
      }),
    );
  };
  const closeWhen = useCloseWhen();
  return (
    <Entry
      title={title}
      form={form}
      beginsAt={isNew && "Allergy"}
      why={why}
      remove={
        number !== undefined
          ? {
              word: "Delete",
              question: () => mayTake(`the allergy ${name}`, { isErased: true }),
              send: (etag) => taken(name, saves.remove(number, etag)),
            }
          : undefined
      }
    >
      {definitions.error ? (
        <Bar kind="warning">{`The list of allergies can't be read. ${refusalWords(definitions.error)}`}</Bar>
      ) : null}
      <Fields>
        <PickField
          label="Allergy"
          required
          isWide
          readOnly={isLocked}
          value={mine.AllergyDefNum}
          choices={choices}
          none={row && !mine.AllergyDefNum ? allergyName(row) : "Search the allergy list"}
          showHidden="Show hidden"
          fault={faults.AllergyDefNum}
          onChange={(AllergyDefNum) => set({ AllergyDefNum })}
        />
      </Fields>
      {isNew && !isLocked && <AddToList what="allergy" onAdded={(AllergyDefNum) => set({ AllergyDefNum })} />}
      <Fields>
        <TextField
          label="Reaction Description"
          isWide
          maxLength={255}
          readOnly={isLocked}
          value={mine.Reaction}
          onChange={(Reaction) => set({ Reaction })}
        />
        <DateField
          label="Date Adverse Reaction"
          readOnly={isLocked}
          value={mine.DateAdverseReaction}
          fault={faults.DateAdverseReaction}
          onChange={take("DateAdverseReaction")}
        />
        <Fixed label="SNOMED CT Reaction">{mine.SnomedReaction ? (reaction ?? mine.SnomedReaction) : "None"}</Fixed>
      </Fields>
      {!isLocked && !isFinding && (
        <div className={styles.toList}>
          <Button kind="subtle" icon="search" onPress={() => setFinding(true)}>
            Choose a SNOMED CT reaction
          </Button>
          {mine.SnomedReaction && (
            <Button kind="subtle" onPress={() => set({ SnomedReaction: "" })}>
              None
            </Button>
          )}
        </div>
      )}
      {isFinding && (
        <FindSnomed
          label="SNOMED CT Reaction"
          onFind={({ code }) => {
            set({ SnomedReaction: code });
            setFinding(false);
          }}
        />
      )}
      <CheckField
        label="Is Active"
        readOnly={isLocked}
        checked={mine.StatusIsActive}
        onChange={(StatusIsActive) => set({ StatusIsActive })}
      />
      {row && isOther(row.Description) && !isLocked && listed && (
        <ConvertOther
          what="allergy"
          typed={row.Reaction ?? ""}
          keep="Keep entered text as reaction"
          choices={listed.filter(({ text }) => !isOther(text))}
          isBusy={form.isSaving}
          onConvert={(to, keeps) => void convert(to, keeps)}
        />
      )}
    </Entry>
  );
}

/** Closes the panel once something is saved. */
function useCloseWhen() {
  const { close } = useSidePanel();
  return async (saved: Promise<boolean>) => {
    if (await saved) close();
  };
}

// ---- Problem -------------------------------------------------------------------------------------------------------------------------

const problemChoices = ({ lists, history }: Ready) => {
  const active = new Set(history.Problems.filter((one) => one.ProbStatus === "Active").map((one) => one.DiseaseDefNum));
  return lists.DiseaseDefs.map((one) => ({
    value: one.DiseaseDefNum,
    text: one.DiseaseName,
    about: active.has(one.DiseaseDefNum) ? "Active already" : undefined,
    isHidden: one.IsHidden,
  }));
};

export function ProblemPanel({ PatNum, number }: { PatNum: number; number: number }) {
  return (
    <Beside PatNum={PatNum} title="Edit Problem">
      {(medical) => <OfProblem PatNum={PatNum} number={number} medical={medical} />}
    </Beside>
  );
}

function OfProblem({ PatNum, number, medical }: { PatNum: number; number: number; medical: Ready }) {
  const { history, lists, names, readAgain } = medical;
  const today = useToday();
  const saves = useProblems(medical);
  const mayGoOn = useDecisions(PatNum);
  const merge = useMerge();
  const closeWhen = useCloseWhen();
  const { isLocked, why } = useMayChange("PatProblemListEdit");
  const find = (now: History) => now.Problems.find((one) => one.DiseaseNum === number);
  const [row] = useState(() => find(history));
  const DiseaseDefNum = row?.DiseaseDefNum ?? 0;
  const definition = lists.DiseaseDefs.find((one) => one.DiseaseDefNum === DiseaseDefNum);
  const { mayTake, told, taken } = useTakeAway(PatNum);
  const name = names.problem(DiseaseDefNum);
  const isTakenAway = (changes: { ProbStatus?: string | null }) =>
    row !== undefined && row.ProbStatus !== "Inactive" && changes.ProbStatus === "Inactive";
  const mayChange = async (changes: { ProbStatus?: string | null }) =>
    !isTakenAway(changes) || (await mayTake(`the problem ${name}`, { under: "Inactive" }));
  const form = useForm({
    stored: { fields: problemFields(row), etag: etagOf(history, "diseases", number) },
    isNew: false,
    check: nothing,
    send: async (_, changes, etag) => {
      if (!(await mayChange(changes))) return null;
      if (!(await mayGoOn([{ Kind: "Problem", DiseaseDefNum }], "Save"))) return null;
      const saved = await saves.change(number, changes, etag);
      const before = row?.ProbStatus;
      if (saved.ok && isTakenAway(changes) && before)
        told(`${name}: set inactive.`, () => saves.change(number, { ProbStatus: before }, saved.etag ?? undefined));
      return saved;
    },
    readAgain,
    pick: (now) => {
      const own = find(now);
      return own && { fields: problemFields(own), etag: etagOf(now, "diseases", number) };
    },
  });
  const { mine, faults, set, take } = form;
  const convert = async (to: number, KeepText: boolean) => {
    const same = history.Problems.some(
      (one) => one.ProbStatus === "Active" && one.DiseaseDefNum === to && one.DiseaseNum !== number,
    );
    const Merge = mine.ProbStatus === "Active" && same ? await merge("problem", names.problem(to)) : false;
    if (Merge === null) return;
    await closeWhen(
      form.sendWith(async ({ PatNote, ...others }, etag) => {
        if (!(await mayChange(others))) return null;
        return await saves.convert(
          number,
          { ...others, ...(KeepText && PatNote !== undefined && { PatNote }), DiseaseDefNum: to, KeepText, Merge },
          etag,
        );
      }),
    );
  };
  const codes = definition
    ? [
        definition.SnomedCode && `SNOMED CT ${definition.SnomedCode}`,
        definition.Icd10Code && `ICD10 ${definition.Icd10Code}`,
        definition.ICD9Code && `ICD9 ${definition.ICD9Code}`,
      ]
    : [];
  return (
    <Entry
      title="Edit Problem"
      about={[definition?.DiseaseName, ...codes].filter(Boolean).join(" · ")}
      form={form}
      why={why}
      remove={{
        word: "Delete",
        question: () => mayTake(`the problem ${name}`, { isErased: true }),
        send: (etag) => taken(name, saves.remove(number, etag)),
      }}
      buttons={<Button onPress={() => set({ DateStop: today })}>Stop Today</Button>}
    >
      <Fields>
        <ChoiceField
          label="Status"
          isWide
          readOnly={isLocked}
          value={mine.ProbStatus}
          choices={problemStatuses.map((value) => ({ value, text: value }))}
          onChange={(ProbStatus) => set({ ProbStatus })}
        />
        <DateField
          label="Start Date"
          readOnly={isLocked}
          value={mine.DateStart}
          fault={faults.DateStart}
          onChange={take("DateStart")}
        />
        <DateField
          label="Stop Date"
          readOnly={isLocked}
          value={mine.DateStop}
          fault={faults.DateStop}
          onChange={take("DateStop")}
        />
        <NoteField
          label="Note"
          hint="Shows in the list."
          readOnly={isLocked}
          value={mine.PatNote}
          onChange={(PatNote) => set({ PatNote })}
        />
      </Fields>
      {row && isOther(definition?.DiseaseName) && !isLocked && (
        <ConvertOther
          what="problem"
          typed={row.PatNote ?? ""}
          keep="Keep entered text as note"
          choices={problemChoices(medical).filter(({ text }) => !isOther(text))}
          isBusy={form.isSaving}
          onConvert={(to, keeps) => void convert(to, keeps)}
        />
      )}
      <Section title="Only for CCD">
        <Fields>
          <ChoiceField
            label="Problem Type"
            readOnly={isLocked}
            value={mine.SnomedProblemType}
            choices={problemTypes}
            none={mine.SnomedProblemType}
            onChange={(SnomedProblemType) => set({ SnomedProblemType })}
          />
          <ChoiceField
            label="Functional Status"
            readOnly={isLocked}
            value={mine.FunctionStatus}
            choices={functionalStatuses}
            onChange={(FunctionStatus) => set({ FunctionStatus })}
          />
        </Fields>
      </Section>
    </Entry>
  );
}

/** Several at once, as in the old window. What is special about each is entered afterwards. */
export function AddProblems({ PatNum }: { PatNum: number }) {
  return (
    <Beside PatNum={PatNum} title="Add Problem">
      {(medical) => <NewProblems PatNum={PatNum} medical={medical} />}
    </Beside>
  );
}

function NewProblems({ PatNum, medical }: { PatNum: number; medical: Ready }) {
  const { lists, names, readAgain } = medical;
  const saves = useProblems(medical);
  const mayGoOn = useDecisions(PatNum);
  const { why } = useMayChange("PatProblemListEdit");
  const form = useForm<{ numbers: ReadonlySet<number> }>({
    stored: { fields: { numbers: new Set() }, etag: undefined },
    isNew: true,
    check: ({ numbers }) => ({ numbers: numbers.size > 0 ? null : "Please select an item first." }),
    send: async ({ numbers }) => {
      const left = new Set(numbers);
      let last: Awaited<ReturnType<typeof saves.add>> | null = null;
      for (const DiseaseDefNum of numbers) {
        if (
          !(await mayGoOn([{ Kind: "Problem", DiseaseDefNum, IsNew: true }], `Add ${names.problem(DiseaseDefNum)}`))
        ) {
          left.delete(DiseaseDefNum);
          continue;
        }
        const saved = await saves.add({ PatNum, DiseaseDefNum });
        // What is added already isn't sent again with the rest.
        if (!saved.ok) {
          set({ numbers: left });
          return saved;
        }
        last = saved;
        left.delete(DiseaseDefNum);
      }
      set({ numbers: left });
      return last;
    },
    readAgain,
    pick: () => undefined,
  });
  const { mine, faults, set } = form;
  return (
    <Entry title="Add Problem" form={form} beginsAt="Problems" why={why}>
      <Fields>
        <PickManyField
          label="Problems"
          required
          isWide
          things="problems"
          none="Search the problem list"
          values={mine.numbers}
          choices={problemChoices(medical)}
          fault={faults.numbers}
          onChange={(numbers) => set({ numbers })}
        />
      </Fields>
      {mine.numbers.size > 0 && (
        <ul className={styles.chosen}>
          {lists.DiseaseDefs.filter((one) => mine.numbers.has(one.DiseaseDefNum)).map((one) => (
            <li key={one.DiseaseDefNum}>{one.DiseaseName}</li>
          ))}
        </ul>
      )}
      <AddToList what="problem" onAdded={(number) => set({ numbers: new Set([...mine.numbers, number]) })} />
      <p className={styles.quiet}>Each is added as active. Note and dates are entered in its own panel.</p>
    </Entry>
  );
}

// ---- Family health -------------------------------------------------------------------------------------------------------------------

export function RelativePanel(props: EntryProps) {
  return (
    <Beside PatNum={props.PatNum} title="Family Health Edit">
      {(medical) => <OfRelative {...props} medical={medical} />}
    </Beside>
  );
}

function OfRelative({ PatNum, number, medical }: EntryProps & { medical: Ready }) {
  const { history, lists, readAgain } = medical;
  const saves = useRelatives(medical);
  const find = (now: History) => now.FamilyHealths?.find((one) => one.FamilyHealthNum === number);
  const [row] = useState(() => find(history));
  const form = useForm({
    stored: { fields: relativeFields(row), etag: etagOf(history, "familyhealths", number) },
    isNew: number === undefined,
    check: relativeFaults,
    send: (mine, changes, etag) =>
      number === undefined ? saves.add({ PatNum, ...mine }) : saves.change(number, changes, etag),
    readAgain,
    pick: (now) => {
      const own = find(now);
      return own && { fields: relativeFields(own), etag: etagOf(now, "familyhealths", number) };
    },
  });
  const { mine, faults, set } = form;
  const code = lists.DiseaseDefs.find((one) => one.DiseaseDefNum === mine.DiseaseDefNum)?.SnomedCode;
  return (
    <Entry
      title="Family Health Edit"
      form={form}
      beginsAt={number === undefined && "Name"}
      remove={
        number !== undefined
          ? { word: "Delete", question: "Delete this entry?", send: (etag) => saves.remove(number, etag) }
          : undefined
      }
    >
      <Fields>
        <ChoiceField
          label="Relationship"
          value={mine.Relationship}
          choices={relationships.map((value) => ({ value, text: value }))}
          onChange={(Relationship) => set({ Relationship })}
        />
        <TextField
          label="Name"
          required
          maxLength={255}
          value={mine.PersonName}
          fault={faults.PersonName}
          onChange={(PersonName) => set({ PersonName })}
        />
        <PickField
          label="Problem"
          required
          isWide
          value={mine.DiseaseDefNum}
          choices={problemChoices(medical).map(({ about: _, ...choice }) => choice)}
          none="Search the problem list"
          hint={code ? `SNOMED CT Code ${code}` : undefined}
          fault={faults.DiseaseDefNum}
          onChange={(DiseaseDefNum) => set({ DiseaseDefNum })}
        />
      </Fields>
    </Entry>
  );
}

// ---- Vital signs ---------------------------------------------------------------------------------------------------------------------

export function VitalsPanel(props: EntryProps) {
  const title = props.number === undefined ? "Add Vital Sign" : "Edit Vital Sign";
  return (
    <Beside PatNum={props.PatNum} title={title}>
      {(medical) => <OfVitals {...props} medical={medical} title={title} />}
    </Beside>
  );
}

function OfVitals({ PatNum, number, medical, title }: EntryProps & { medical: Ready; title: string }) {
  const { history, readAgain } = medical;
  const today = useToday();
  const saves = useVitals(medical);
  const mayGoOn = useDecisions(PatNum);
  const birthdate = usePatients([PatNum]).rows?.[0]?.Birthdate;
  const find = (now: History) => now.Vitalsigns.find((one) => one.VitalsignNum === number);
  const [row] = useState(() => find(history));
  const [asksWhich, setAsksWhich] = useState(false);
  const codes = useApi(
    "listLoincs",
    { Query: { LoincCodes: [...heightCodes, ...weightCodes] } },
    { old: { types: ["codesystem.updated"] } },
  ).data?.data.Items;
  const choicesOf = (wanted: readonly string[]) =>
    wanted.flatMap((value) => {
      const found = codes?.find((one) => one.LoincCode === value);
      return found ? [{ value, text: found.NameLongCommon || found.NameShort || value }] : [];
    });
  const [heights, weights] = [choicesOf(heightCodes), choicesOf(weightCodes)];
  const isNew = number === undefined;
  const form = useForm({
    stored: {
      fields: isNew ? vitalsFields({ DateTaken: today }) : vitalsFields(row),
      etag: etagOf(history, "vitalsigns", number),
    },
    isNew,
    check: (mine) => vitalsFaults(mine, birthdate),
    send: async (mine, _, etag) => {
      // The usual way to take them, unless somebody chose another.
      const body = vitalsBody(
        {
          ...mine,
          HeightExamCode: mine.HeightExamCode || (heights[0]?.value ?? ""),
          WeightExamCode: mine.WeightExamCode || (weights[0]?.value ?? ""),
        },
        PatNum,
      );
      const { Height = 0, Weight = 0 } = body;
      if (!(await mayGoOn([{ Kind: "VitalSign", Height, Weight }], "Save"))) return null;
      const saved = isNew ? await saves.add(body) : await saves.change(number, body, etag);
      if (!saved.ok && codeOfRefusal(saved.error) === "no_pregnancy_def") setAsksWhich(true);
      return saved;
    },
    readAgain,
    pick: (now) => {
      const own = find(now);
      return own && { fields: vitalsFields(own), etag: etagOf(now, "vitalsigns", number) };
    },
  });
  const { mine, faults, set, take } = form;
  const typed = { Height: numberIn(mine.Height, false) ?? 0, Weight: numberIn(mine.Weight, false) ?? 0 };
  const isAsStored =
    row !== undefined &&
    !changesOf(
      { Height: row.Height, Weight: row.Weight, DateTaken: row.DateTaken },
      { ...typed, DateTaken: mine.DateTaken },
    );
  const number_ = (field: "BpSystolic" | "BpDiastolic" | "Pulse" | "Height" | "Weight", label: string) => (
    <TextField
      label={label}
      align="right"
      letters={7}
      inputMode="decimal"
      value={mine[field]}
      fault={faults[field]}
      onChange={(text) => set({ [field]: text })}
    />
  );
  return (
    <Entry
      title={title}
      form={form}
      beginsAt={isNew && "Pulse"}
      remove={
        number !== undefined
          ? { word: "Delete", question: "Delete these vital signs?", send: (etag) => saves.remove(number, etag) }
          : undefined
      }
    >
      <Fields>
        <DateField label="Date" required value={mine.DateTaken} fault={faults.DateTaken} onChange={take("DateTaken")} />
        {number_("Pulse", "Pulse (bpm)")}
        {number_("BpSystolic", "Systolic BP")}
        {number_("BpDiastolic", "Diastolic BP")}
        {number_("Height", "Height (in.)")}
        {number_("Weight", "Weight (lbs.)")}
        <Fixed label="BMI">
          {[bmiOf(typed.Height, typed.Weight), isAsStored && weightWords(row)].filter(Boolean).join(" · ")}
        </Fixed>
        <NoteField
          label="Notes"
          rows={3}
          value={mine.Documentation}
          onChange={(Documentation) => set({ Documentation })}
        />
      </Fields>
      {(heights.length > 0 || weights.length > 0) && (
        <Section title="How they were taken">
          <Fields>
            <ChoiceField
              label="Height Code"
              value={mine.HeightExamCode || (heights[0]?.value ?? "")}
              choices={heights}
              none={mine.HeightExamCode}
              onChange={(HeightExamCode) => set({ HeightExamCode })}
            />
            <ChoiceField
              label="Weight Code"
              value={mine.WeightExamCode || (weights[0]?.value ?? "")}
              choices={weights}
              none={mine.WeightExamCode}
              onChange={(WeightExamCode) => set({ WeightExamCode })}
            />
          </Fields>
        </Section>
      )}
      <Section title="Exclusion From BMI Exam">
        <CheckField
          label="Not recorded because the patient is pregnant"
          checked={mine.IsPregnant}
          onChange={(IsPregnant) => {
            set({ IsPregnant });
            if (!IsPregnant) setAsksWhich(false);
          }}
        />
        {mine.IsPregnant && !row?.PregDiseaseNum && (
          <p className={styles.quiet}>
            A diagnosis of pregnancy is added to the patient's problems from this day on, unless there is one already.
          </p>
        )}
        {asksWhich && (
          <PickField
            label="Diagnosis of pregnancy"
            required
            value={mine.DiseaseDefNum}
            choices={problemChoices(medical).map(({ about: _, ...choice }) => choice)}
            none="Search the problem list"
            onChange={(DiseaseDefNum) => set({ DiseaseDefNum })}
          />
        )}
        {row?.EhrNotPerformedNum ? (
          <p className={styles.quiet}>
            A medical or other reason why height and weight weren't recorded belongs to this exam. It can be changed in
            the Windows app.
          </p>
        ) : null}
      </Section>
    </Entry>
  );
}

// ---- Medical Info --------------------------------------------------------------------------------------------------------------------

export function InfoPanel({ PatNum }: { PatNum: number }) {
  return (
    <Beside PatNum={PatNum} title="Medical Info">
      {(medical) => <OfInfo medical={medical} />}
    </Beside>
  );
}

function OfInfo({ medical }: { medical: Ready }) {
  const { history, readAgain } = medical;
  const info = useInfo(medical);
  const { mayTake, told } = useTakeAway(medical.PatNum);
  const [seen, setSeen] = useState(() => infoFields(history));
  const form = useForm({
    stored: { fields: seen, etag: undefined },
    isNew: false,
    check: nothing,
    send: async (_, changes) => {
      const before = seen.MedUrgNote;
      const isEmptied = before.trim() !== "" && changes.MedUrgNote !== undefined && changes.MedUrgNote.trim() === "";
      if (isEmptied && !(await mayTake(`the urgent note "${before.trim()}"`))) return null;
      const said = (saved: AnySaved) => {
        if (saved.ok && isEmptied) told("Urgent note taken away.", () => info.save({ MedUrgNote: before }));
        return saved;
      };
      const sent = await info.saveOver(changes, seen);
      if (sent && (sent.ok || !isChangedElsewhere(sent.error))) return said(sent);
      const now = infoFields((await readAgain()) ?? medical.history);
      // A server of before knows no version here. So what somebody else has saved meanwhile is looked for before one's own goes out.
      const isClash =
        sent !== null ||
        (Object.keys(changes) as (keyof typeof now)[]).some(
          (field) => now[field] !== seen[field] && now[field] !== changes[field],
        );
      setSeen(now);
      if (!isClash) return said(await info.save(changes));
      form.say(
        "Someone else changed the same note just now; it stands in the card beside. Saving again puts yours in place of theirs.",
      );
      return null;
    },
    readAgain,
    pick: (now) => ({ fields: infoFields(now), etag: undefined }),
  });
  const { mine, set } = form;
  return (
    <Entry title="Medical Info" form={form}>
      <Fields>
        <NoteField
          kind="MedicalUrgent"
          label="Med Urgent"
          rows={2}
          value={mine.MedUrgNote}
          fault={mine.MedUrgNote.length > 255 ? "255 letters at most." : null}
          onChange={(MedUrgNote) => set({ MedUrgNote })}
        />
        <NoteField
          kind="MedicalSummary"
          label="Medical Summary"
          rows={4}
          value={mine.Medical}
          onChange={(Medical) => set({ Medical })}
        />
        <NoteField
          kind="MedicalHistory"
          label="Medical History - Complete and Detailed (does not show in chart)"
          rows={8}
          value={mine.MedicalComp}
          onChange={(MedicalComp) => set({ MedicalComp })}
        />
        <NoteField
          kind="ServiceNotes"
          label="Service Notes"
          rows={3}
          value={mine.Service}
          onChange={(Service) => set({ Service })}
        />
      </Fields>
    </Entry>
  );
}
