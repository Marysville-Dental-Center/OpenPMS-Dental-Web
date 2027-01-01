// SPDX-License-Identifier: AGPL-3.0-or-later
// Merge Patients: two charts of the same person become one (FormPatientMerge, PatientForMerge, ApiPatientMerge).
import { useEffect, useMemo, useState } from "react";
import { ApiError, ask } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { Link } from "../../../app/Link";
import { useLists } from "../../../app/lists";
import { isWorksLinked } from "../../../app/otherProgram";
import { PatientField } from "../../../app/PatientField";
import { usePatient } from "../../../app/patient";
import { useSave } from "../../../app/saving";
import { Card } from "../../../ui/Card";
import { shortDate } from "../../../ui/dates";
import {
  type Conflict,
  conflictsOf,
  hasDiscountPlan,
  hasInsurance,
  isSamePerson,
  movingWith,
  nameIn,
  type Person,
} from "./compare";
import { Merge, type Side, useChosen } from "./Merge";
import styles from "./Merge.module.css";
import { resultOf } from "./shared";

/** Who was chosen, with the whole birth date. It is read for that one alone, and stays no longer than the page shows it. */
function usePerson(PatNum: number | null): { person: Person | undefined; error: unknown; again: () => void } {
  const [state, setState] = useState<{ of: number | null; person?: Person; error?: unknown }>({ of: null });
  const [turn, setTurn] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: each turn reads once more
  useEffect(() => {
    if (PatNum === null) return;
    const leaving = new AbortController();
    setState({ of: PatNum });
    ask("getPatientsToMerge", { Query: { PatNums: [PatNum] } }, { signal: leaving.signal }).then(
      ({ data }) => {
        const person = data.Patients.find((one) => one.PatNum === PatNum);
        setState(
          person ? { of: PatNum, person } : { of: PatNum, error: new Error("The answer is about somebody else.") },
        );
      },
      (error) => !leaving.signal.aborted && setState({ of: PatNum, error }),
    );
    return () => leaving.abort();
  }, [PatNum, turn]);
  const isOwn = state.of === PatNum;
  return {
    person: isOwn ? state.person : undefined,
    error: isOwn ? plainly(state.error) : undefined,
    again: () => setTurn((count) => count + 1),
  };
}

const words: Readonly<Record<string, string>> = {
  patient_deleted: "This patient has been deleted.",
  clinic_restricted: "This patient is assigned to a clinic that you are not authorized for.",
  audit_unavailable: "The birth date can't be shown now, because the audit trail can't be written. Try again later.",
};
/** In the words of the window, where it has its own. */
const plainly = (error: unknown): unknown => {
  const text = error instanceof ApiError ? words[error.code] : undefined;
  return text && error instanceof ApiError
    ? new ApiError({ ...error.problem, title: text, detail: "", code: "told" }, error.request)
    : error;
};

/** Insurance, fields and family of one of them. The API enters the first look at each in the audit trail; reading it again adds no line. */
function useChart(PatNum: number | null, isOn: boolean) {
  return useApi(
    "getFamilyModule",
    { Path: { PatNum: PatNum ?? 0 }, Query: { Parts: ["Insurance", "DiscountPlan", "PatFields"] } },
    { isOn: isOn && PatNum !== null, isReread: true },
  );
}

const noConflicts: readonly Conflict[] = [];

export function Patients() {
  const chosen = useChosen();
  const { from, into } = chosen;
  const [one, other] = [usePerson(from), usePerson(into)];
  const isSame = from !== null && from === into;
  const isPair = Boolean(one.person && other.person && !isSame);
  const [oneChart, otherChart] = [useChart(from, isPair), useChart(into, isPair)];
  const [first, second] = [oneChart.data?.data, otherChart.data?.data];
  const { PatNum: selected, select } = usePatient();
  const { save } = useSave("mergePatients", { hasOwnRule: true });
  const programs = useLists("Programs", "ProgramProperties").lists;
  const conflicts = useMemo(() => (first && second ? conflictsOf(first, second) : noConflicts), [first, second]);
  /** The fields for which the value of the one that goes was chosen, for these two alone. */
  const [taken, setTaken] = useState<{ pair: string; names: ReadonlySet<string> }>({ pair: "", names: new Set() });
  const pair = `${from} ${into}`;
  const names = taken.pair === pair ? taken.names : new Set<string>();

  const side = (PatNum: number | null, { person, error, again }: typeof one, set: typeof chosen.setFrom): Side => ({
    field: (isFixed) => (
      <PatientField label="Patient" value={PatNum} none="Choose" readOnly={isFixed} onChange={(next) => set(next)} />
    ),
    record: person && {
      name: `${nameIn(person)} (#${person.PatNum})`,
      facts: [
        { name: "Patient Name", value: nameIn(person) },
        { name: "Patient Number", value: person.PatNum },
        { name: "Patient Birthdate", value: shortDate(person.Birthdate) || "None" },
        { name: "Age", value: person.Age },
        { name: "Gender", value: person.Gender },
      ],
    },
    error,
    onRetry: again,
  });

  const moving = first ? movingWith(first) : [];
  const notes: string[] = [];
  if (one.person && other.person && !isSamePerson(one.person, other.person)) {
    notes.push("The two patients do not have the same first name, last name, and birthdate.");
    if (programs && isWorksLinked(programs))
      notes.push(
        "The patients must first be merged from within eCW, then immediately merged in the same order here. Otherwise some information may not properly bridge between the two programs.",
      );
  }
  if (first && second && hasDiscountPlan(first) && hasDiscountPlan(second))
    notes.push(`Both patients have discount plans. #${into} keeps its own.`);
  if (moving.length > 0)
    notes.push(
      `#${from} is a guarantor. All family members move into the family of #${into}: ${moving
        .map((member) => `${nameIn(member)} (#${member.PatNum})`)
        .join(", ")}.`,
    );
  const isMixed =
    first &&
    second &&
    ((hasInsurance(first) && hasDiscountPlan(second)) || (hasInsurance(second) && hasDiscountPlan(first)));
  const names2 = `${one.person ? nameIn(one.person) : ""} (#${from})`;
  return (
    <Merge
      title="Merge Patients"
      words={["patient", "patients"]}
      right="PatientMerge"
      from={side(from, one, chosen.setFrom)}
      into={side(into, other, chosen.setInto)}
      goes="It goes into the other and is then archived."
      moves={`The chart, the account, appointments, insurance, images, messages and tasks of #${from} move to #${into}. Its medical and service notes are added to those of #${into}. The balances of both families are worked out again.`}
      differ={[]}
      uses={undefined}
      notes={notes}
      stop={
        isSame
          ? "Cannot merge a patient account into itself. Please select a different patient to merge from."
          : isMixed
            ? "Cannot merge patients that have both insurance plans and discount plans. One patient must drop their insurance plan or discount plan."
            : undefined
      }
      isReading={isPair && !(first && second) && !oneChart.error && !otherChart.error}
      error={(first ? null : oneChart.error) ?? (second ? null : otherChart.error)}
      onRetry={() => {
        void oneChart.refetch();
        void otherChart.refetch();
      }}
      merge={async () => {
        const kept = other.person ? nameIn(other.person) : "";
        const saved = await save({
          Body: {
            PatNumFrom: from ?? 0,
            PatNumInto: into ?? 0,
            PatFieldsFromMerged: conflicts.map(({ name }) => name).filter((name) => names.has(name)),
          },
        });
        if (saved.ok && selected === from) select(into);
        return resultOf(saved, ({ FilesNotMoved }) => ({
          text: `Patients merged successfully: ${names2} into ${kept} (#${into}).`,
          warning: filesText(FilesNotMoved),
          link: <Link to={`/patients/${into}`}>{`Go to #${into}`}</Link>,
        }));
      }}
      look={async () => {
        const { data } = await ask("getPatientMergedInto", { Path: { PatNum: from ?? 0 } });
        const where = data.Into.map((kept) => `#${kept.PatNum}`).join(", ");
        return data.IsMerged
          ? {
              isMerged: true,
              text: `#${from} was merged into ${where || "another patient"}. Check the images of both: files may still be on their way.`,
            }
          : { isMerged: false, text: `#${from} isn't marked as merged on the server.` };
      }}
    >
      {conflicts.length > 0 && (
        <Fields
          conflicts={conflicts}
          from={from ?? 0}
          into={into ?? 0}
          taken={names}
          onChange={(name, isFrom) => {
            const next = new Set(names);
            if (isFrom) next.add(name);
            else next.delete(name);
            setTaken({ pair, names: next });
          }}
        />
      )}
    </Merge>
  );
}

/** What is known of files that stayed behind. An older server doesn't count them. */
const filesText = (count: Schemas["PatientMerged"]["FilesNotMoved"]): string | undefined =>
  count === 0
    ? undefined
    : count === undefined
      ? "It is not known whether all files of the from patient were copied. Please check the images of both patients."
      : `Some files belonging to the from patient were not copied. Number of files not copied: ${count}.`;

/** Where both have a value, and not the same: one is chosen for each, and it begins with that of the one that stays. */
function Fields({
  conflicts,
  from,
  into,
  taken,
  onChange,
}: {
  conflicts: readonly Conflict[];
  from: number;
  into: number;
  taken: ReadonlySet<string>;
  onChange: (name: string, isFrom: boolean) => void;
}) {
  return (
    <Card title="Patient fields with two values">
      <div className={styles.stack}>
        <p className={styles.quiet}>Both charts have a value here. Choose the one that stays; the other one is lost.</p>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Field</th>
              <th scope="col">{`In #${from} (from)`}</th>
              <th scope="col">{`In #${into} (into)`}</th>
            </tr>
          </thead>
          <tbody>
            {conflicts.map(({ name, from: ofFrom, into: ofInto }) => (
              <tr key={name}>
                <th scope="row">{name}</th>
                {[
                  { isFrom: true, value: ofFrom },
                  { isFrom: false, value: ofInto },
                ].map(({ isFrom, value }) => (
                  <td key={String(isFrom)}>
                    <label className={styles.choice}>
                      <input
                        type="radio"
                        name={`field ${name}`}
                        aria-label={`${name}: ${value || "(blank)"}`}
                        checked={taken.has(name) === isFrom}
                        onChange={() => onChange(name, isFrom)}
                      />
                      {value || "(blank)"}
                    </label>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
