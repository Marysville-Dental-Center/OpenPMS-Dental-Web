// SPDX-License-Identifier: AGPL-3.0-or-later
// Backup: how the server's backups went, asking for one, and removing old data (FormBackup). The server makes and restores them; that is the work of
// whoever looks after it.

import { useState } from "react";
import { useInPractice, useTimeAt } from "../../../app/clock";
import { useApi } from "../../../app/data";
import { prefOf, useLists } from "../../../app/lists";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Card, Facts } from "../../../ui/Card";
import { DateField } from "../../../ui/DateField";
import { addMonths, type Day, shortDate, useToday } from "../../../ui/dates";
import { CheckField } from "../../../ui/Field";
import { Loading } from "../../../ui/States";
import { ApartFields } from "../../../ui/wrong";
import { momentText } from "../audit/columns";
import { useBackupBefore } from "../jobs/backup";
import { counted, Ended, endingOf, useEnding } from "../jobs/Job";
import styles from "../Tools.module.css";
import { ToolsFrame, Trouble } from "../ToolsFrame";
import { headlineOf, linesOf } from "./words";

const title = "Backup";

export function BackupPage() {
  const { missing, missingAny, isKnown } = useRights();
  const blocked = missing("Backup");
  const inPractice = useInPractice();
  const isOff = Boolean(blocked.needs || blocked.why);
  const { data, error, refetch } = useApi("getBackupStatus", {}, { isOn: isKnown && !isOff });
  const { save, isSaving } = useSave("startBackup");
  const { ending, setEnding, clear } = useEnding();
  const status = data?.data;
  const start = async () => {
    clear();
    const saved = await save({});
    setEnding(
      saved.ok
        ? { kind: "info", text: "A backup was asked for. Refresh shows when it is done, and how it went." }
        : endingOf(saved.error, "Refresh shows whether one is made."),
    );
    void refetch();
  };
  if (isOff) return <ToolsFrame title={title} blocked={blocked} />;
  const headline = status && headlineOf(status);
  return (
    <ToolsFrame
      title={title}
      actions={
        <>
          <Button onPress={() => void refetch()}>Refresh</Button>
          <Button
            kind="primary"
            busy={isSaving}
            {...missingAny(["Backup", "Setup", "SecurityAdmin"])}
            {...(status && !status.CanStart && { why: "The server makes its backups by itself and takes no request." })}
            onPress={() => void start()}
          >
            Back Up Now
          </Button>
        </>
      }
    >
      <Ended ending={ending} onClose={clear} />
      {headline && <Bar kind={headline.kind}>{headline.text}</Bar>}
      <Card title="Backups on the server">
        <div className={styles.stack}>
          {status ? (
            <Facts facts={linesOf(status, (at) => momentText(at, inPractice))} />
          ) : error ? (
            <Trouble error={error} onRetry={() => void refetch()} />
          ) : (
            <Loading />
          )}
          <p className={styles.quiet}>
            The server makes the backups. One is restored there too, by whoever looks after it: the server's guide for
            administrators says how. Have one restored for a trial from time to time: only then it is known that they
            are good.
          </p>
        </div>
      </Card>
      <ApartFields>
        <OldData />
      </ApartFields>
    </ToolsFrame>
  );
}

/** More than any request needs to delete the entries of many years, and an end when a server always says there is more. */
const most = 10_000;

function OldData() {
  const today = useToday();
  const { missing } = useRights();
  const noAudit = missing("SecurityAdmin");
  const { lists } = useLists("Prefs");
  const own = (lists && prefOf(lists.Prefs, "ArchiveDate").slice(0, 10)) || "";
  const usual = own > "1900-01-01" ? own : addMonths(today, -36);
  const [chosen, setChosen] = useState<{ day: Day | null; fault: string | null } | null>(null);
  const { day, fault } = chosen ?? { day: usual, fault: null };
  const [what, setWhat] = useState({ audit: false, emails: false, tasks: false });
  const [progress, setProgress] = useState<string | null>(null);
  const { ending, setEnding, clear } = useEnding();
  const audit = useSave("deleteOldSecurityLogs");
  const emails = useSave("deleteEmailMessagesBefore");
  const tasks = useSave("deleteTaskHistory");
  const before = useBackupBefore();
  const timeAt = useTimeAt();
  const names = [
    what.audit && "the Audit Trail's entries",
    what.emails && "the e-mails",
    what.tasks && "the history of tasks",
  ].filter(Boolean);

  const undated = [what.emails && "the e-mails", what.tasks && "the history of tasks"].filter(Boolean);

  const remove = async () => {
    if (!day) return;
    clear();
    setProgress("");
    const done: string[] = [];
    // The day counts whole, to its last second in the practice.
    const end = timeAt(day, 24 * 60 - 1).replace("T23:59:00", "T23:59:59");
    try {
      const decided = await before("RemoveOldData", {
        title: "Remove the old data?",
        text: `This removes ${names.join(", ")} up to and with ${shortDate(day)}.${undated.length > 0 ? ` Of ${undated.join(" and ")}, what has no date goes too.` : ""} It can't be brought back from here.`,
        yes: "Remove",
      });
      if (decided.is === "no") return;
      if (decided.is === "failed") return setEnding(endingOf(decided.error, "Nothing was removed."));
      const stopped = (error: unknown, left: readonly (string | false)[]) => {
        const { kind, text } = endingOf(
          error,
          "Open this page again and remove the same once more: what is left goes then.",
        );
        const not = left.filter(Boolean);
        const rest = not.length > 0 && `Not removed yet: ${not.join(", ")}.`;
        setEnding({ kind, text: [...done, text, rest].filter(Boolean).join(" ") });
      };
      if (what.audit) {
        let count = 0;
        // The server removes some at a time and says when none is left.
        for (let turn = 0; turn < most; turn++) {
          const saved = await audit.save({ Body: { DateTo: day } });
          if (!saved.ok) {
            if (count > 0) done.push(`${counted(count, "entry", "entries")} of the Audit Trail removed.`);
            return stopped(saved.error, [what.emails && "the e-mails", what.tasks && "the history of tasks"]);
          }
          count += saved.data.DeletedCount;
          setProgress(`${counted(count, "entry", "entries")} of the Audit Trail removed so far`);
          if (saved.data.IsDone) break;
        }
        done.push(`${counted(count, "entry", "entries")} of the Audit Trail removed.`);
      }
      if (what.emails) {
        setProgress("Removing the e-mails");
        const saved = await emails.save({ Body: { DateTime: end } });
        if (!saved.ok) return stopped(saved.error, [what.tasks && "the history of tasks"]);
        done.push(`${counted(saved.data.Deleted, "e-mail")} removed.`);
      }
      if (what.tasks) {
        setProgress("Removing the history of tasks");
        const saved = await tasks.save({ Body: { Through: end } });
        if (!saved.ok) return stopped(saved.error, []);
        done.push(`${counted(saved.data.DeletedCount, "entry", "entries")} of the history of tasks removed.`);
      }
      setEnding({ kind: "done", text: done.join(" ") });
    } finally {
      setProgress(null);
    }
  };
  return (
    <Card title="Remove Old Data">
      <div className={styles.stack}>
        <Ended ending={ending} onClose={clear} />
        <p>
          This removes old entries up to and with the day that you choose. Open PMS looks for a backup first. The Audit
          Trail's entries of the last 12 months always stay.
        </p>
        <CheckField
          label={noAudit.needs ? "Audit Trail (needs the permission Security Admin)" : "Audit Trail"}
          checked={what.audit && !noAudit.needs}
          readOnly={Boolean(noAudit.needs)}
          onChange={(next) => setWhat({ ...what, audit: next })}
        />
        <CheckField label="E-mails" checked={what.emails} onChange={(next) => setWhat({ ...what, emails: next })} />
        <CheckField
          label="History of tasks"
          checked={what.tasks}
          onChange={(next) => setWhat({ ...what, tasks: next })}
        />
        <div className={styles.filters}>
          <DateField
            label="Up to and with this day"
            value={day}
            fault={day && day >= today ? "Choose a day before today." : null}
            onChange={(next, wrong) => setChosen({ day: next, fault: wrong })}
          />
          <Button
            kind="danger"
            busy={progress !== null}
            why={
              names.length === 0
                ? "Please select what to remove first."
                : !day || fault || day >= today
                  ? "Enter a day before today."
                  : undefined
            }
            onPress={() => void remove()}
          >
            Remove Old Data
          </Button>
          {progress && <span role="status">{progress}</span>}
        </div>
      </div>
    </Card>
  );
}
