// SPDX-License-Identifier: AGPL-3.0-or-later
// Who changed the ortho chart and when: of all visits or of one day, and below it what was changed in the patient's own fields, which belong to
// no day (FormAuditOrtho in the Windows app).
import { useState } from "react";
import type { Schemas } from "../../api/types";
import { useInPractice } from "../../app/clock";
import { useApi } from "../../app/data";
import { troubleOf } from "../../app/problems";
import { permissionName } from "../../app/rights";
import { type Day, shortDate, timeText } from "../../ui/dates";
import { ChoiceField } from "../../ui/Field";
import { Panel } from "../../ui/Panel";
import { Failed, Loading, Nothing } from "../../ui/States";
import styles from "./Ortho.module.css";

type Line = Schemas["AuditTrailLine"];
const isOfField = (line: Line) => line.PermType === "PatientFieldEdit";
const dayOf = (line: Line): Day => line.DateService?.slice(0, 10) ?? "";

export function AuditTrail({ PatNum, days, onClose }: { PatNum: number; days: readonly Day[]; onClose: () => void }) {
  const inPractice = useInPractice();
  const [day, setDay] = useState("");
  const answer = useApi(
    "getRecordAuditTrail",
    { Query: { Kind: "OrthoChart", PatNum, Limit: 1000 } },
    { old: { types: ["orthochart.*", "orthochartrow.*", "patfield.*"], PatNum } },
  );
  const all = answer.data?.data.Items.toReversed();
  const rows = all?.filter((line) => !isOfField(line)) ?? [];
  const shown = [...rows.filter((line) => !day || dayOf(line) === day), ...(all ?? []).filter(isOfField)];
  const allDays = [...new Set([...days, ...rows.map(dayOf).filter(Boolean)])].toSorted();
  const trouble = answer.error ? troubleOf(answer.error) : null;
  const when = (time: string | null) => {
    if (!time) return "";
    const { day: on, minutes } = inPractice(time);
    return `${shortDate(on)} ${timeText(minutes)}`;
  };
  return (
    <Panel title="Ortho Audit" onClose={onClose}>
      {all ? (
        <>
          <ChoiceField
            label="Visit"
            value={day}
            onChange={setDay}
            choices={[
              { value: "", text: `All Dates (${rows.length})` },
              ...allDays.map((one) => ({
                value: one,
                text: `${shortDate(one)} (${rows.filter((line) => dayOf(line) === one).length})`,
              })),
            ]}
          />
          {answer.data?.data.Next && <p className={styles.quiet}>The newest 1,000 entries.</p>}
          {shown.length === 0 && <Nothing>There is no entry yet.</Nothing>}
          <ul className={styles.trail} aria-label="Audit Trail">
            {shown.map((line) => (
              <li key={line.SecurityLogNum}>
                <span>
                  {[when(line.LogDateTime), line.UserName ?? "unknown", permissionName(line.PermType)].join(" · ")}
                </span>
                <p>{line.LogText}</p>
              </li>
            ))}
          </ul>
        </>
      ) : trouble ? (
        <Failed title={trouble.title} request={trouble.request} onRetry={() => void answer.refetch()}>
          <p>{trouble.text}</p>
        </Failed>
      ) : (
        <Loading>Reading the audit trail</Loading>
      )}
    </Panel>
  );
}
