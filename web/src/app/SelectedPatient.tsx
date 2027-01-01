// SPDX-License-Identifier: AGPL-3.0-or-later
// Who is selected, on pages that aren't a patient's. New, and much else, is for this patient, so the name is never away: in a wide window below the way
// Patients, and where the ways stand at the foot in a line of its own, with all of it.
import { Button } from "../ui/Button";
import { shortDate } from "../ui/dates";
import { Icon } from "../ui/Icon";
import { nameOf, type PatientRow, usePatient, usePatients } from "./patient";
import styles from "./SelectedPatient.module.css";

const aboutOf = (row: PatientRow | undefined, PatNum: number): string =>
  [row?.Age && `${row.Age} years`, row?.Birthdate && shortDate(row.Birthdate), `#${PatNum}`]
    .filter(Boolean)
    .join(" · ");

/** So many letters at the end always show: of two with a long last name it is the first name that tells them apart. */
const end = 10;

/** In the header's height. Its middle gives way, and a tap on the way leads to the patient, where all of it stands. */
export function SelectedInWay() {
  const { PatNum, follows } = usePatient();
  const { rows } = usePatients(PatNum === null ? [] : [PatNum]);
  if (PatNum === null) return null;
  const row = rows?.[0];
  const name = row ? nameOf(row) : `#${PatNum}`;
  const isLong = name.length > 2 * end;
  return (
    <small className={styles.inWay} title={[row && name, aboutOf(row, PatNum)].filter(Boolean).join(", ")}>
      {!follows && <Icon name="pin" />}
      <span className={isLong ? styles.begin : undefined}>{isLong ? name.slice(0, -end) : name}</span>
      {isLong && <span>{name.slice(-end)}</span>}
      {row?.Age ? <span>{` · ${row.Age}`}</span> : null}
    </small>
  );
}

/** Below the header. It is read out when somebody else is selected. */
export function SelectedLine({ onSelectPatient }: { onSelectPatient: () => void }) {
  const { PatNum, follows } = usePatient();
  const { rows, isError } = usePatients(PatNum === null ? [] : [PatNum]);
  const row = rows?.[0];
  return (
    <section aria-label="Selected patient" aria-live="polite" className={styles.around}>
      {PatNum !== null && (
        <div className={`${styles.line} ${follows ? "" : styles.stays}`}>
          <p className={styles.name}>
            {!follows && <Icon name="pin" />}
            <strong>{row ? nameOf(row) : isError ? "The name couldn't be read" : "Reading the name"}</strong>
            <Button
              kind="subtle"
              icon="down"
              iconOnly
              onPress={onSelectPatient}
              aria={{ "aria-keyshortcuts": "Control+P" }}
            >
              Select Patient
            </Button>
          </p>
          <p className={styles.about}>{aboutOf(row, PatNum)}</p>
        </div>
      )}
    </section>
  );
}
