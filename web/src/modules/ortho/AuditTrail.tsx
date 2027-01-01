// SPDX-License-Identifier: AGPL-3.0-or-later
// Who changed the ortho chart and when, the newest first: of all visits or of some, and by itself what was changed in the patient's own fields,
// which belong to no visit (FormAuditOrtho in the Windows app).
import { useState } from "react";
import { ask } from "../../api/client";
import type { Schemas } from "../../api/types";
import { useInPractice } from "../../app/clock";
import { useApi } from "../../app/data";
import { Link } from "../../app/Link";
import { addressFor } from "../../app/places";
import { troubleOf } from "../../app/problems";
import { permissionName, useRights } from "../../app/rights";
import { Button } from "../../ui/Button";
import { type Day, shortDate, timeText } from "../../ui/dates";
import { Panel, Section } from "../../ui/Panel";
import { Failed, Loading, Nothing, Unread } from "../../ui/States";
import styles from "./Ortho.module.css";

type Line = Schemas["AuditTrailLine"];
const isOfField = (line: Line) => line.PermType === "PatientFieldEdit";
const dayOf = (line: Line): Day => line.DateService?.slice(0, 10) ?? "";
/** So many come in one answer. */
const most = 1000;
const nothing: readonly Line[] = [];
const without = (days: ReadonlySet<Day>, day: Day): ReadonlySet<Day> => new Set([...days].filter((one) => one !== day));

function Lines({ lines, label }: { lines: readonly Line[]; label: string }) {
  const inPractice = useInPractice();
  const when = (time: string | null) => {
    if (!time) return "";
    const { day, minutes } = inPractice(time);
    return `${shortDate(day)} ${timeText(minutes)}`;
  };
  return (
    <ul className={styles.trail} aria-label={label}>
      {lines.map((line) => (
        <li key={line.SecurityLogNum}>
          <span>
            {/* A line that no user of ours has made: by a patient, or by the server. */}
            {[when(line.LogDateTime), line.UserName ?? "unknown", permissionName(line.PermType)].join(" · ")}
          </span>
          <p>{line.LogText}</p>
        </li>
      ))}
    </ul>
  );
}

/** `days`: of the visits that are there. One without an entry can be chosen too, so that one sees that there is none. */
export function AuditTrail({ PatNum, days, onClose }: { PatNum: number; days: readonly Day[]; onClose: () => void }) {
  const { may } = useRights();
  /** None: all. */
  const [chosen, setChosen] = useState<ReadonlySet<Day>>(new Set());
  const [older, setOlder] = useState<{ lines: readonly Line[]; next: string | null } | null>(null);
  const [is, setIs] = useState<"still" | "reading" | "failed">("still");
  const answer = useApi(
    "getRecordAuditTrail",
    { Query: { Kind: "OrthoChart", PatNum, Limit: most } },
    { old: { types: ["orthochart.*", "orthochartrow.*", "patfield.*"], PatNum } },
  );
  const first = answer.data?.data;
  const next = older ? older.next : first?.Next;
  const readOlder = async () => {
    if (!next) return;
    setIs("reading");
    try {
      const { data } = await ask("getRecordAuditTrail", {
        Query: { Kind: "OrthoChart", PatNum, After: next, Limit: most },
      });
      setOlder((before) => ({ lines: [...(before?.lines ?? []), ...data.Items], next: data.Next }));
      setIs("still");
    } catch {
      setIs("failed");
    }
  };
  // What was entered since stands in the first answer, and what was older then may have come with it.
  const all = [
    ...new Map(
      [...(first?.Items ?? []), ...(older?.lines ?? nothing)].map((one) => [one.SecurityLogNum, one]),
    ).values(),
  ];
  const rows = all.filter((line) => !isOfField(line));
  const fields = all.filter(isOfField);
  const allDays = [...new Set([...days, ...rows.map(dayOf).filter(Boolean)])].toSorted().reverse();
  const shown = rows.filter((line) => chosen.size === 0 || chosen.has(dayOf(line)));
  const trouble = answer.error ? troubleOf(answer.error) : null;
  const countOf = (one: Day) => rows.filter((line) => dayOf(line) === one).length;
  return (
    <Panel title="Ortho Audit" buttons={<Button onPress={onClose}>Close</Button>} onClose={onClose}>
      {first ? (
        <>
          {/* biome-ignore lint/a11y/useSemanticElements: buttons that belong together, no fields of a form */}
          <div role="group" aria-label="Visits" className={styles.trailDays}>
            <Button kind="subtle" pressed={chosen.size === 0} onPress={() => setChosen(new Set())}>
              {`All Dates (${rows.length})`}
            </Button>
            {allDays.map((one) => (
              <Button
                key={one}
                kind="subtle"
                pressed={chosen.has(one)}
                onPress={() => setChosen((now) => (now.has(one) ? without(now, one) : new Set([...now, one])))}
              >
                {`${shortDate(one)} (${countOf(one)})`}
              </Button>
            ))}
          </div>
          {shown.length === 0 ? (
            <Nothing>{chosen.size > 0 ? "Nothing was entered for this visit." : "There is no entry yet."}</Nothing>
          ) : (
            <Lines lines={shown} label="Audit Trail of the visits" />
          )}
          {fields.length > 0 && (
            <Section title="Changes of patient fields">
              <Lines lines={fields} label="Audit Trail of the patient fields" />
            </Section>
          )}
          {is === "failed" ? (
            <Unread onRetry={() => void readOlder()}>The older entries couldn't be read.</Unread>
          ) : (
            next && (
              <Button busy={is === "reading"} onPress={() => void readOlder()}>
                Show older entries
              </Button>
            )
          )}
          {may("AuditTrail") && (
            <p>
              <Link to={`${addressFor("audit")}?patient=${PatNum}`}>Audit Trail of this patient</Link>
            </p>
          )}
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
