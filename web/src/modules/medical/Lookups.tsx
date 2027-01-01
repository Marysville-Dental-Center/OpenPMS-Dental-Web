// SPDX-License-Identifier: AGPL-3.0-or-later
// Finding a code among very many, and putting into the practice's list what it doesn't have yet.
import { useEffect, useId, useState } from "react";
import { ApiError } from "../../api/client";
import { useApi } from "../../app/data";
import { useRights } from "../../app/rights";
import { useSave } from "../../app/saving";
import { Button } from "../../ui/Button";
import { TextField } from "../../ui/Field";
import { refusalWords } from "./form";
import styles from "./Medical.module.css";

/** What is typed, once somebody pauses. */
function useSettled(text: string): string {
  const [settled, setSettled] = useState(text);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(text), 350);
    return () => clearTimeout(timer);
  }, [text]);
  return settled.trim();
}

/** The tables change only when the practice imports them. */
const old = { types: ["codesystem.updated"] };
const most = 50;
const isLongEnough = (text: string) => text.length >= 2;

/** One SNOMED CT code of the practice's table, by words or by its number. */
export function FindSnomed({
  label,
  first = "",
  onFind,
}: {
  label: string;
  first?: string;
  onFind: (found: { code: string; text: string }) => void;
}) {
  const [typed, setTyped] = useState(first);
  const Search = useSettled(typed);
  const isOn = isLongEnough(Search);
  const answer = useApi("listSnomeds", { Query: { Search, Limit: most } }, { isOn, old });
  const found = answer.data?.data.Items.map(({ SnomedCode = "", Description = "" }) => ({
    code: SnomedCode,
    text: Description,
  }));
  return (
    <Find
      label={label}
      typed={typed}
      onType={setTyped}
      found={isOn ? found : undefined}
      answer={answer}
      onFind={onFind}
    />
  );
}

/** One RxNorm code; as the old window, those without a second code of another vocabulary. */
export function FindRxNorm({
  label,
  first,
  onFind,
}: {
  label: string;
  first: string;
  onFind: (found: { code: string; text: string }) => void;
}) {
  const [typed, setTyped] = useState(first);
  const Search = useSettled(typed);
  const isOn = isLongEnough(Search);
  const answer = useApi(
    "listRxNorms",
    { Query: { Search, SearchBy: "Words", HasMmslCode: false, Limit: most } },
    { isOn, old },
  );
  const found = answer.data?.data.Items.map(({ RxCui = "", Description = "" }) => ({ code: RxCui, text: Description }));
  return (
    <Find
      label={label}
      typed={typed}
      onType={setTyped}
      found={isOn ? found : undefined}
      answer={answer}
      onFind={onFind}
    />
  );
}

function Find({
  label,
  typed,
  onType,
  found,
  answer: { error, isFetching },
  onFind,
}: {
  label: string;
  typed: string;
  onType: (typed: string) => void;
  found: readonly { code: string; text: string }[] | undefined;
  answer: { error: unknown; isFetching: boolean };
  onFind: (found: { code: string; text: string }) => void;
}) {
  const id = useId();
  const words = error
    ? refusalWords(error)
    : isFetching
      ? "Searching"
      : !found
        ? ""
        : found.length === 0
          ? "Nothing found."
          : found.length === most
            ? `The first ${most}. More letters find less.`
            : `${found.length} found`;
  return (
    <div className={styles.find}>
      <TextField label={label} type="search" placeholder="Words or a code" value={typed} onChange={onType} />
      <p role="status" id={id} className={styles.quiet}>
        {words}
      </p>
      {found && found.length > 0 && (
        <ul aria-labelledby={id}>
          {found.map((one) => (
            <li key={one.code}>
              <button type="button" onClick={() => onFind(one)}>
                {one.text} <span className={styles.quiet}>{one.code}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const lists = {
  allergy: { needs: "AllergyDefEdit", most: 255 },
  medication: { needs: "MedicationDefEdit", most: 255 },
  problem: { needs: "ProblemDefEdit", most: 255 },
} as const;

/** What isn't in the practice's list yet: by its name. Everything else about it stands in Setup. */
export function AddToList({
  what,
  first = "",
  onAdded,
}: {
  what: keyof typeof lists;
  /** What a patient typed. */
  first?: string;
  onAdded: (key: number) => void;
}) {
  const [name, setName] = useState<string | null>(null);
  const [trouble, setTrouble] = useState("");
  const blocked = useRights().missing(lists[what].needs);
  const allergy = useSave("createAllergyDef");
  const medication = useSave("createMedication");
  const problem = useSave("createDiseaseDef");
  if (name === null)
    return (
      <div className={styles.toList}>
        <Button kind="subtle" icon="add" {...blocked} onPress={() => setName(first)}>
          {`Add one to the ${what} list`}
        </Button>
      </div>
    );
  const add = async () => {
    const text = name.trim();
    if (!text) return setTrouble("Enter a name.");
    setTrouble("");
    const saved =
      what === "allergy"
        ? await allergy.save({ Body: { Description: text } })
        : what === "medication"
          ? await medication.save({ Body: { MedName: text } })
          : await problem.save({ Body: { DiseaseName: text } });
    if (!saved.ok)
      return setTrouble(
        saved.error instanceof ApiError && saved.error.status === 409
          ? "The list has one by this name already. Choose it above; it may be hidden."
          : refusalWords(saved.error),
      );
    const made = saved.data as { AllergyDefNum?: number; MedicationNum?: number; DiseaseDefNum?: number };
    setName(null);
    const key = made.AllergyDefNum ?? made.MedicationNum ?? made.DiseaseDefNum;
    if (key) onAdded(key);
  };
  return (
    <div className={styles.toList}>
      <TextField
        label={`New in the ${what} list, for all patients`}
        value={name}
        maxLength={lists[what].most}
        fault={trouble}
        onChange={setName}
      />
      <Button busy={allergy.isSaving || medication.isSaving || problem.isSaving} onPress={() => void add()}>
        Add to list
      </Button>
      <Button kind="subtle" onPress={() => setName(null)}>
        Cancel
      </Button>
    </div>
  );
}
