// SPDX-License-Identifier: AGPL-3.0-or-later
// For whom X-rays are taken: large, as this is the last look before something can't be undone.
import { PatientPicture } from "../../../app/PatientPicture";
import { lettersOf, nameOf, type PatientRow, usePictureOf } from "../../../app/patient";
import { shortDate } from "../../../ui/dates";
import { Face } from "../../../ui/Mark";
import styles from "./Taking.module.css";

export function Whose({
  patient,
  patNum,
  isLarge,
}: {
  patient: PatientRow | undefined;
  patNum: number;
  isLarge?: boolean;
}) {
  const picture = usePictureOf(patNum);
  const facts = [
    patient?.Birthdate && shortDate(patient.Birthdate),
    typeof patient?.Age === "number" && `${patient.Age} years`,
  ].filter(Boolean);
  const about = `${styles.facts} ${isLarge ? styles.largeFacts : ""}`;
  return (
    <div className={styles.whose}>
      <PatientPicture
        DocNum={picture}
        size={isLarge ? "face" : "smallFace"}
        none={
          <Face
            letters={patient ? lettersOf(`${patient.FName} ${patient.LName}`) : ""}
            {...(isLarge && { size: "large" as const })}
          />
        }
      />
      <p>
        <strong className={`${styles.name} ${isLarge ? styles.largeName : ""}`}>
          {patient ? nameOf(patient) : "The name isn't read yet"}
        </strong>
        <span className={about}>{facts.join(" · ")}</span>
        {isLarge && <span className={about}>{`#${patNum}`}</span>}
      </p>
    </div>
  );
}
