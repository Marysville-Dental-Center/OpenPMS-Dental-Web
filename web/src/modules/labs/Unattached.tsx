// SPDX-License-Identifier: AGPL-3.0-or-later
// The reports that belong to nobody yet, when there are several of them.
import { useInPractice } from "../../app/clock";
import { useApi } from "../../app/data";
import { troubleOf } from "../../app/problems";
import { shortDate, timeText } from "../../ui/dates";
import { Panel } from "../../ui/Panel";
import { Failed, Loading, Nothing } from "../../ui/States";
import styles from "./Labs.module.css";

export function Unattached({ onOpen, onClose }: { onOpen: (MedLabNum: number) => void; onClose: () => void }) {
  const inPractice = useInPractice();
  const answer = useApi("listMedLabOrders", { Query: { Unmatched: "Only", Limit: 50 } });
  const data = answer.data?.data;
  const when = (time: string | null) => {
    if (!time) return "No reported date";
    const { day, minutes } = inPractice(time);
    return `Reported ${shortDate(day)} ${timeText(minutes)}`;
  };
  return (
    <Panel title="Lab Reports without a Patient" onClose={onClose}>
      {data ? (
        <>
          {data.Items.length === 0 && <Nothing>Every report has its patient.</Nothing>}
          <ul className={styles.choices} aria-label="Lab reports without a patient">
            {data.Items.map((one) => (
              <li key={one.MedLabNum}>
                <button type="button" className={styles.choice} onClick={() => onOpen(one.MedLabNum)}>
                  <strong>{one.ObsTestDescripts.join(", ") || "No test named"}</strong>
                  <small>
                    {[when(one.DateTimeReported), one.SpecimenID && `Specimen ${one.SpecimenID}`]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                </button>
              </li>
            ))}
          </ul>
          {data.Count > data.Items.length && <p>{`These are the latest ${data.Items.length} of ${data.Count}.`}</p>}
        </>
      ) : answer.error ? (
        <Failed title={troubleOf(answer.error).title} onRetry={() => void answer.refetch()} />
      ) : (
        <Loading />
      )}
    </Panel>
  );
}
