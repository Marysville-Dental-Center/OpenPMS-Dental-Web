// SPDX-License-Identifier: AGPL-3.0-or-later
// Print Medications and Print Medical (FormMedical): the patient's medications, or the history with problems, allergies and notes, on paper as they
// stand on the page. The browser prints them, over as many sheets as they need.
import { type ReactNode, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ask } from "../../api/client";
import { useNow } from "../../app/clock";
import { type FormWaits, type Kind, kinds, waitsText } from "../../app/healthWaiting";
import { useTell } from "../../app/notice";
import { useSave } from "../../app/saving";
import { shortDate, timeText } from "../../ui/dates";

import type { Ready } from "./Entry";
import { refusalWords } from "./form";
import {
  type Allergy,
  allergyName,
  isTaken,
  type Medication,
  medicationName,
  type Problem,
  reactionOf,
} from "./history";
import styles from "./MedicalPaper.module.css";

/** What shows on the page, with the inactive ones where somebody has asked for them. */
export interface Shown {
  allergies: readonly Allergy[];
  medications: readonly Medication[];
  problems: readonly Problem[];
  /** What the patient has said on forms, and nobody has looked at yet. */
  onForms: FormWaits["of"];
}
type What = "MedicationList" | "MedicalInformation";
interface Job {
  what: What;
  name: string;
  birthdate: string;
  shown: Shown;
  done: () => void;
}

export function useMedicalPaper(medical: Ready): {
  print: (what: What, shown: Shown) => Promise<void>;
  paper: ReactNode;
} {
  const { PatNum } = medical;
  const tell = useTell();
  const { save } = useSave("logPrinting");
  const [job, setJob] = useState<Job | null>(null);
  const isBusy = useRef(false);
  useEffect(() => {
    if (!job) return;
    window.addEventListener("afterprint", job.done, { once: true });
    window.print();
    return () => window.removeEventListener("afterprint", job.done);
  }, [job]);
  const print = async (what: What, shown: Shown) => {
    if (isBusy.current) return;
    isBusy.current = true;
    try {
      // The birth date is whole on paper, also for who doesn't see it on the screen: the server enters that in the log.
      const Query = what === "MedicalInformation" ? { Query: { ForPrint: true } } : {};
      const { data } = await ask("getPatient", { Path: { PatNum }, ...Query });
      const noted = await save({ Body: { Kind: what, PatNum, Action: "Previewed" } });
      if (!noted.ok) throw noted.error;
      const name = [data.FName, data.LName].filter(Boolean).join(" ");
      const birthdate = shortDate(data.Birthdate);
      await new Promise<void>((done) => setJob({ what, name, birthdate, shown, done }));
    } catch (error) {
      tell({ kind: "danger", text: `Not printed. ${refusalWords(error)}` });
    } finally {
      setJob(null);
      isBusy.current = false;
    }
  };
  return { print, paper: job && <Paper job={job} medical={medical} /> };
}

function Paper({ job: { what, name, birthdate, shown }, medical }: { job: Job; medical: Ready }) {
  const { history, names } = medical;
  const now = useNow();
  const created = <p>{`Created ${shortDate(now.day)} ${timeText(now.minutes)}`}</p>;
  const onForms = (kind: Kind) =>
    waitsText(shown.onForms[kind]).map((text) => <p key={`${kind} ${text}`}>{`${kind}. ${text}`}</p>);
  return createPortal(
    <div className={styles.paper} data-paper="" aria-hidden="true">
      {what === "MedicationList" ? (
        <>
          <h1>{`Medications List For ${name}`}</h1>
          {created}
          {onForms("Medications")}
          <Table
            heads={["Medication", "Notes", "Notes for Patient", "Status"]}
            rows={shown.medications.map((one) => [
              medicationName(one, names),
              names.generic(one.MedicationNum)?.Notes ?? "",
              one.PatNote ?? "",
              isTaken(one, now.day) ? "Active" : "Inactive",
            ])}
          />
        </>
      ) : (
        <>
          <h1>{`Medical History For ${name}`}</h1>
          <p>{`Birthdate: ${birthdate || "not shown to this user"}`}</p>
          {created}
          {kinds.map(onForms)}
          {shown.problems.length > 0 && (
            <>
              <h2>Problems</h2>
              <Table
                heads={["Name", "Patient Note", "Status"]}
                rows={shown.problems.map((one) => [
                  names.problem(one.DiseaseDefNum) || "MISSING PROBLEM",
                  one.PatNote ?? "",
                  one.ProbStatus ?? "",
                ])}
              />
            </>
          )}
          {shown.allergies.length > 0 && (
            <>
              <h2>Allergies</h2>
              <Table
                heads={["Allergy", "Reaction", "Status"]}
                rows={shown.allergies.map((one) => [
                  allergyName(one),
                  reactionOf(one),
                  one.StatusIsActive ? "Active" : "Inactive",
                ])}
              />
            </>
          )}
          <h3>{`Premedicate (PAC or other): ${history.Patient.Premed ? "Y" : "N"}`}</h3>
          <Note title="Medical Urgent Note" text={history.Patient.MedUrgNote} />
          <Note title="Medical Summary" text={history.PatientNote.Medical} />
          <Note title="Medical History - Complete and Detailed" text={history.PatientNote.MedicalComp} />
        </>
      )}
    </div>,
    document.body,
  );
}

const Table = ({ heads, rows }: { heads: readonly string[]; rows: readonly (readonly string[])[] }) => (
  <table>
    <thead>
      <tr>
        {heads.map((head) => (
          <th key={head} scope="col">
            {head}
          </th>
        ))}
      </tr>
    </thead>
    <tbody>
      {rows.map((cells, row) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: they are drawn once
        <tr key={row}>
          {cells.map((cell, at) => (
            <td key={heads[at]}>{cell}</td>
          ))}
        </tr>
      ))}
    </tbody>
  </table>
);
const Note = ({ title, text }: { title: string; text: string | null | undefined }) => (
  <>
    <h3>{title}</h3>
    <p className={styles.note}>{text}</p>
  </>
);
