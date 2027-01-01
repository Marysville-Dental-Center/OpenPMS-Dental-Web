// SPDX-License-Identifier: AGPL-3.0-or-later
// Whom or what a task is about: nobody, a patient, or one of a patient's appointments. Chosen in place, without leaving the task.
import { useMemo, useState } from "react";
import { useApi } from "../../app/data";
import { nameOf, notOpen, usePatient, usePatients } from "../../app/patient";
import { searchesFor } from "../../app/patient-search";
import { usePatientSearch, useSettled } from "../../app/usePatientSearch";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { shortDate, useToday } from "../../ui/dates";
import { TextField } from "../../ui/Field";
import { Loading } from "../../ui/States";
import type { Draft } from "./edit";
import styles from "./Tasks.module.css";
import { dayAndTime } from "./times";

type About = Draft["about"];

const most = 8;

/** Type a name, a birth date or a phone number; who fits stands below. */
function PickPatient({ label, onPick }: { label: string; onPick: (PatNum: number) => void }) {
  const today = useToday();
  const { PatNum, recent } = usePatient();
  const [typed, setTyped] = useState("");
  const [refused, setRefused] = useState<number | null>(null);
  const settled = useSettled(typed);
  const searches = useMemo(() => searchesFor(settled, today), [settled, today]);
  const found = usePatientSearch(searches, most);
  const before = usePatients(typed ? [] : [...(PatNum ? [PatNum] : []), ...recent].slice(0, 3));
  const rows = typed ? (found.data?.rows ?? []) : (before.rows ?? []);
  return (
    <>
      <TextField
        label={label}
        value={typed}
        type="search"
        placeholder="Name, birth date or phone"
        onChange={setTyped}
      />
      <div role="alert">{rows.some((row) => row.PatNum === refused) && <Bar kind="warning">{notOpen}</Bar>}</div>
      <ul className={styles.picks} aria-label="Patients">
        {rows.map((row) => (
          <li key={row.PatNum}>
            <button
              type="button"
              className={styles.pick}
              aria-disabled={row.MayOpen === false || undefined}
              onClick={() => (row.MayOpen === false ? setRefused(row.PatNum) : onPick(row.PatNum))}
            >
              <span>{nameOf(row)}</span>
              <span className={styles.quiet}>{row.Birthdate ? shortDate(row.Birthdate) : ""}</span>
            </button>
          </li>
        ))}
      </ul>
      {typed && found.data && rows.length === 0 && <p className={styles.quiet}>No patient fits.</p>}
    </>
  );
}

function PickAppointment({ PatNum, onPick }: { PatNum: number; onPick: (AptNum: number, words: string) => void }) {
  const answer = useApi("getPatientAppointments", { Path: { PatNum } });
  const items = answer.data?.data.Items;
  if (!items) return answer.error ? <p>The appointments could not be read.</p> : <Loading />;
  const open = items.filter(({ AptStatus }) => AptStatus !== "PtNote" && AptStatus !== "PtNoteCompleted");
  if (open.length === 0) return <p className={styles.quiet}>This patient has no appointments.</p>;
  return (
    <ul className={styles.picks} aria-label="Appointments">
      {[...open].reverse().map(({ AptNum = 0, AptDateTime, AptStatus, ProcDescript }) => {
        const words = [AptStatus === "UnschedList" ? "Unscheduled" : dayAndTime(AptDateTime), ProcDescript]
          .filter(Boolean)
          .join(" ");
        return (
          <li key={AptNum}>
            <button type="button" className={styles.pick} onClick={() => onPick(AptNum, words)}>
              {words}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Three steps at most, each in the place of the one before: nobody, patient or appointment; who; which. */
export function AboutField({
  value,
  words,
  PatNum,
  blocked,
  onChange,
  onGo,
}: {
  value: About;
  /** What it says about the one that is stored; one that was chosen just now is named here. */
  words: string;
  /** The patient of what is stored. */
  PatNum: number | null;
  /** Why it can't be changed. */
  blocked?: string | undefined;
  onChange: (value: About) => void;
  onGo?: (() => void) | undefined;
}) {
  const [step, setStep] = useState<"patient" | "appointment" | null>(null);
  const [patient, setPatient] = useState<number | null>(null);
  const [named, setNamed] = useState<{ of: About; words: string } | null>(null);
  const shownPatient = value.type === "Patient" ? value.number : null;
  const row = usePatients(shownPatient ? [shownPatient] : []).rows?.[0];
  const isOwn = named?.of.type === value.type && named.of.number === value.number;
  const shown =
    value.type === "None" ? "Nobody" : isOwn ? named.words : row ? nameOf(row) : words || "Somebody who isn't there";
  const end = () => {
    setStep(null);
    setPatient(null);
  };
  const take = (next: About, text: string) => {
    setNamed({ of: next, words: text });
    onChange(next);
    end();
  };
  const why = blocked ? { why: blocked } : {};
  return (
    <>
      <p>{shown}</p>
      {step === null ? (
        <div className={styles.line}>
          {value.type !== "None" && onGo && <Button onPress={onGo}>Go to</Button>}
          <Button {...why} onPress={() => setStep("patient")}>
            {value.type === "None" ? "A patient" : "Another patient"}
          </Button>
          <Button
            {...why}
            onPress={() => {
              setPatient(shownPatient ?? PatNum);
              setStep("appointment");
            }}
          >
            An appointment
          </Button>
          {value.type !== "None" && (
            <Button kind="subtle" {...why} onPress={() => take({ type: "None", number: null }, "")}>
              Nobody
            </Button>
          )}
        </div>
      ) : (
        <>
          {step === "patient" && (
            <PickPatient label="Patient" onPick={(number) => take({ type: "Patient", number }, "")} />
          )}
          {step === "appointment" && !patient && <PickPatient label="Whose appointment" onPick={setPatient} />}
          {step === "appointment" && patient && (
            <PickAppointment PatNum={patient} onPick={(number, text) => take({ type: "Appointment", number }, text)} />
          )}
          <div className={styles.line}>
            {step === "appointment" && patient && <Button onPress={() => setPatient(null)}>Another patient</Button>}
            <Button onPress={end}>Cancel</Button>
          </div>
        </>
      )}
    </>
  );
}
