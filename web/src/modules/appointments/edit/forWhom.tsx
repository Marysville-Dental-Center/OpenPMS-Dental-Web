// SPDX-License-Identifier: AGPL-3.0-or-later
// For whom a new appointment is. A free time in the book takes the patient who was selected last, without asking as the Windows app does. So the
// name is the title of the panel and stands in the button that saves, and somebody else is one press away.
import type { Schemas } from "../../../api/types";
import { useSidePanel } from "../../../app/panel";
import { useOpenPanel } from "../../../app/panels";
import { nameOf, usePatient } from "../../../app/patient";
import { pin } from "../../../app/pins";
import { SelectPatient } from "../../../app/SelectPatient";
import { useTake } from "../find/finding";
import { useMaking } from "../patient/useMaking";
import type { Spot } from "./draft";
import styles from "./forWhom.module.css";

type Patient = Pick<
  Schemas["AppointmentEditPatient"],
  "LName" | "FName" | "Preferred" | "MiddleI" | "Birthdate" | "AgeYears"
>;

/** "born 1990", or the age for somebody who may not see birth dates. */
export const bornOf = ({ Birthdate, AgeYears }: Pick<Patient, "Birthdate" | "AgeYears">): string => {
  const year = Birthdate?.slice(0, 4);
  // A day before that stands for none.
  if (year && year > "1880") return `born ${year}`;
  return AgeYears === null ? "" : `${AgeYears} years`;
};

export function ForWhom({ patient }: { patient: Patient }) {
  const born = bornOf(patient);
  return (
    <span className={styles.who}>
      {nameOf(patient)}
      {born && <small>{` ${born}`}</small>}
    </span>
  );
}

/** What has no room is cut off at its end, and never the first letters of the name. */
export const BookFor = ({ patient }: { patient: Patient }) => (
  <span className={styles.book}>{`Book for ${[patient.FName, patient.LName].filter(Boolean).join(" ")}`}</span>
);

/** Asks who it is instead, and begins anew for that one at the same time. What was typed is asked about first. */
export function Another({
  PatNum,
  at,
  isNote,
  isUnsaved,
  timeAt,
  giveUp,
}: {
  PatNum: number;
  at: Spot;
  isNote: boolean;
  isUnsaved: boolean;
  timeAt: (day: string, minutes: number) => string;
  /** This one is not made. */
  giveUp: () => void;
}) {
  const { open, mayLeave } = useSidePanel();
  const openPanel = useOpenPanel();
  const { select } = usePatient();
  const beforeMaking = useMaking();
  const take = useTake();
  const ask = async () => {
    const begin = async (other: number) => {
      if (other === PatNum && !isUnsaved) return;
      const made = await beforeMaking(other, { isNote });
      // For that one there can't be any. This panel still stands there, for the one in its title.
      if (!made) return isUnsaved ? undefined : select(PatNum);
      if (!isUnsaved) giveUp();
      if (made.AptNum !== null && take) {
        pin(made.AptNum);
        const DateTimeAvail = timeAt(at.day, at.minutes);
        return take(made.AptNum, { DateTimeAvail, OperatoryNum: at.operatory, ProvNum: null, BlockoutType: null });
      }
      await openPanel("appointment", { PatNum: made.PatNum, at, ...(isNote && { isNote: true }) });
    };
    const who = <SelectPatient onSelect={(other) => void begin(other)} />;
    if (!isUnsaved) return void open(who, { name: "another patient", comesBack: true });
    if (!(await mayLeave())) return;
    giveUp();
    void open(who);
  };
  return (
    <button type="button" className={styles.another} onClick={() => void ask()}>
      Another patient
    </button>
  );
}
