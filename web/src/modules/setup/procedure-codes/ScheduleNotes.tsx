// SPDX-License-Identifier: AGPL-3.0-or-later
// The notes of a fee schedule, only to read (FrmFeeSchedNotes.xaml.cs, from the list of codes).
import { useApi } from "../../../app/data";
import type { ListRows } from "../../../app/lists";
import { troubleOf } from "../../../app/problems";
import { shortDate } from "../../../ui/dates";
import { Panel } from "../../../ui/Panel";
import { Failed, Loading } from "../../../ui/States";
import type { FeeSched } from "./fees";
import { notesFor } from "./notes";
import styles from "./ProcedureCodes.module.css";

export function ScheduleNotes({
  sched,
  clinic,
  clinics,
  users,
  onClose,
}: {
  sched: FeeSched;
  /** 0: the notes of all. */
  clinic: number;
  clinics: readonly ListRows["Clinics"][];
  users: readonly ListRows["Userods"][];
  onClose: () => void;
}) {
  const { data, error, refetch } = useApi("listFeeSchedNotes", {
    Query: { FeeSchedNum: sched.FeeSchedNum, Limit: 1000 },
  });
  const nameOf = (key: number) => clinics.find(({ ClinicNum }) => ClinicNum === key)?.Abbr ?? "";
  const notes = data && notesFor(data.data.Items, clinic);
  const trouble = !data && error ? troubleOf(error) : null;
  return (
    <Panel
      title="Fee Schedule Notes"
      about={`${sched.Description}${clinic ? `, ${nameOf(clinic)}` : ""}`}
      onClose={onClose}
    >
      {trouble ? (
        <Failed title={trouble.title} request={trouble.request} onRetry={() => void refetch()}>
          <p>{trouble.text}</p>
        </Failed>
      ) : !notes ? (
        <Loading>Reading the notes</Loading>
      ) : notes.length === 0 ? (
        <p>This fee schedule has no notes.</p>
      ) : (
        <ul className={styles.notes}>
          {notes.map(({ key, day, clinics: some, text, user }) => (
            <li key={key}>
              <p className={styles.quiet}>
                {[
                  shortDate(day),
                  clinics.length > 0 &&
                    (some.length === 0 ? "All clinics" : some.map(nameOf).filter(Boolean).join(", ")),
                  users.find(({ UserNum }) => UserNum === user)?.UserName,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              <p className={styles.text}>{text}</p>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
