// SPDX-License-Identifier: AGPL-3.0-or-later
// The larger jobs of Database Maintenance. Each first asks the server how much there is to do, says it, and begins only then.
import { useState } from "react";
import { Link } from "../../../app/Link";
import type { Saved } from "../../../app/saving";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { shortDate } from "../../../ui/dates";
import { useBackupBefore } from "../jobs/backup";
import { counted, Ended, type Ending, endingOf, useEnding } from "../jobs/Job";
import styles from "../Tools.module.css";
import { type Area, useRunners } from "./runners";
import { elsewhere, viaChecks } from "./tools.data";

/** What a look found: nothing to do, or the question before it is done. `log`: more to read. */
type Look = { nothing: string } | { text: string; fix: () => Promise<Ending> };
interface Tool {
  name: string;
  does: string;
  look: () => Promise<Look | Ending>;
}
const isEnding = (one: Look | Ending): one is Ending => "kind" in one;
const again = "See Runs for how it ended.";
const invalidColumns = [
  "patient.LName",
  "patient.FName",
  "patient.MiddleI",
  "patient.Preferred",
  "patient.Address",
  "patient.Address2",
  "patient.City",
  "patient.State",
  "patient.Zip",
  "patient.AddrNote",
  "patient.FamFinUrgNote",
  "patient.MedUrgNote",
  "patient.ApptModNote",
  "appointment.Note",
  "appointment.ProcDescript",
  "procnote.Note",
  "commlog.Note",
  "definition.ItemName",
  "sheetfield.FieldValue",
] as const;
const spaceColumns = [
  "appointment.Note",
  "commlog.Note",
  "procnote.Note",
  "patient.FamFinUrgNote",
  "patient.AddrNote",
  "patfield.FieldValue",
  "insplan.PlanNote",
  "inssub.SubscNote",
] as const;

export function OtherTools() {
  const { ending, setEnding, clear } = useEnding();
  const [busy, setBusy] = useState<string | null>(null);
  const before = useBackupBefore();
  const runners = useRunners();
  const invalid = useSave("cleanInvalidCharacters").save;
  const spaces = useSave("cleanNotesWhiteSpace").save;
  const nulls = useSave("replaceNullTexts").save;
  const texts = useSave("clearOldTransactionTexts").save;
  const dropped = useSave("recalculateDroppedPlanEstimates").save;
  const ended = (saved: Saved<never>, done: string): Ending =>
    saved.ok ? { kind: "done", text: done } : endingOf(saved.error, again);

  const own: readonly Tool[] = [
    {
      name: "Etrans",
      does: "Clears the message texts of electronic transactions that are more than a year old. An ERA keeps its text.",
      look: async () => {
        const saved = await texts({ Body: { Mode: "Check" } });
        if (!saved.ok) return endingOf(saved.error, again);
        const { NumberFound, Texts, Before } = saved.data;
        if (NumberFound === 0 && Texts === 0)
          return { nothing: `There are no message texts to clear from before ${shortDate(Before)}.` };
        return {
          text: `This will clear the message texts of ${counted(NumberFound, "electronic transaction")} from before ${shortDate(Before)}, ${counted(Texts, "text")}. What is cleared can't be brought back from here.`,
          fix: async () =>
            ended(
              (await texts({ Body: { Mode: "Fix", NumberExpected: NumberFound } })) as Saved<never>,
              "The message texts of more than a year ago are removed.",
            ),
        };
      },
    },
    {
      name: "Invalid Characters (GDI+)",
      does: "Finds and removes characters that lists and printouts cannot draw, from names, notes and other texts. Signed texts stay as they are.",
      look: async () => {
        const saved = await invalid({ Body: { Columns: [...invalidColumns], Mode: "Scan" } });
        if (!saved.ok) return endingOf(saved.error, again);
        const found = saved.data.Columns.filter(({ CountRows }) => CountRows > 0);
        if (found.length === 0) return { nothing: "No such character was found." };
        return {
          text: `Found in ${found.map(({ Column, CountRows, CountRowsSigned }) => `${Column}: ${counted(CountRows, "row")}${CountRowsSigned > 0 ? `, ${CountRowsSigned} of them signed` : ""}`).join("; ")}. What is removed can't be brought back.`,
          fix: async () => {
            const fixed = await invalid({ Body: { Columns: found.map(({ Column }) => Column), Mode: "Fix" } });
            if (!fixed.ok) return endingOf(fixed.error, again);
            const count = fixed.data.Columns.reduce((sum, { CountRowsFixed }) => sum + CountRowsFixed, 0);
            return { kind: "done", text: `${counted(count, "row")} fixed.` };
          },
        };
      },
    },
    {
      name: "Notes White Space",
      does: "Trims long runs of blank lines, tabs and spaces from notes. Signed notes stay as they are.",
      look: async () => {
        const saved = await spaces({ Body: { Columns: [...spaceColumns], Mode: "Check" } });
        if (!saved.ok) return endingOf(saved.error, again);
        const { NumberFound } = saved.data;
        if (NumberFound === 0) return { nothing: "No note has such a run." };
        return {
          text: `${counted(NumberFound, "run")} of white space found in notes. What is trimmed can't be brought back.`,
          fix: async () => {
            const fixed = await spaces({ Body: { Columns: [...spaceColumns], Mode: "Fix" } });
            return fixed.ok
              ? { kind: "done", text: `${counted(fixed.data.NumberFound, "run")} trimmed.` }
              : endingOf(fixed.error, again);
          },
        };
      },
    },
    {
      name: "Recalc Estimates",
      does: "Computes the estimates again of patients who still have one of an insurance that they no longer have.",
      look: async () => {
        const saved = await dropped({ Body: { Mode: "Check" } });
        if (!saved.ok) return endingOf(saved.error, again);
        const { NumberFound, Procedures } = saved.data;
        if (NumberFound === 0)
          return { nothing: "No patient has an estimate that belongs to a dropped insurance plan." };
        return {
          text: `${counted(NumberFound, "patient")} with ${counted(Procedures, "procedure")} that has such an estimate. They are calculated again for the current plans, and the estimates of the dropped plans are deleted.`,
          fix: async () => {
            const fixed = await dropped({ Body: { Mode: "Fix", NumberExpected: NumberFound } });
            if (!fixed.ok) return endingOf(fixed.error, again);
            const left = fixed.data.StillToCompute;
            return {
              kind: "done",
              text: left > 0 ? `The server calculates the estimates now. Patients still to come: ${left}.` : "Done.",
            };
          },
        };
      },
    },
    {
      name: "Remove Nulls",
      does: "Makes texts that are missing in the records empty. Nobody reads a record differently afterwards.",
      look: async () => {
        const saved = await nulls({ Body: { Mode: "Check" } });
        if (!saved.ok) return endingOf(saved.error, again);
        const { NumberFound, LeftOut } = saved.data;
        if (NumberFound === 0) return { nothing: "No text is missing." };
        return {
          text: `This will replace ${counted(NumberFound, "missing text")} with empty ones. It cannot be undone.${LeftOut.length > 0 ? ` Left as they are: ${LeftOut.join(", ")}.` : ""}`,
          fix: async () => {
            const fixed = await nulls({ Body: { Mode: "Fix" } });
            return fixed.ok
              ? { kind: "done", text: `Number of texts replaced with empty ones: ${fixed.data.NumberFound}.` }
              : endingOf(fixed.error, again);
          },
        };
      },
    },
  ];
  /** Those that the API runs as it runs a check. */
  const others: readonly Tool[] = viaChecks.map(({ name, does, check, area, ...more }) => ({
    name,
    does,
    look: async () => {
      const run = runners[area as Area];
      const fix = async (): Promise<Ending> => {
        const fixed = await run(check, "Fix", null, false);
        return fixed.ok ? { kind: "done", text: fixed.found.log.trim() || "Done." } : endingOf(fixed.error, again);
      };
      if ("hasNoLook" in more)
        return { text: `${does} How many there are shows when it has run. It cannot be undone.`, fix };
      const looked = await run(check, "Check", null, false);
      if (!looked.ok) return endingOf(looked.error, again);
      const { count, log } = looked.found;
      if (count === 0) return { nothing: log.trim() || "Nothing was found." };
      return {
        text: `${does} Found: ${count}. It cannot be undone.`,
        fix,
      };
    },
  }));

  const start = async ({ name, look }: Tool) => {
    clear();
    setBusy(name);
    try {
      const found = await look();
      if (isEnding(found)) return setEnding({ ...found, text: `${name}: ${found.text}` });
      if ("nothing" in found) return setEnding({ kind: "done", text: `${name}: ${found.nothing}` });
      const decided = await before("DatabaseMaintenance", { title: `Run ${name}?`, text: found.text, yes: "Run" });
      if (decided.is === "no") return;
      const end = decided.is === "failed" ? endingOf(decided.error, "Nothing was changed.") : await found.fix();
      setEnding({ ...end, text: `${name}: ${end.text}` });
    } finally {
      setBusy(null);
    }
  };
  const all = [...own, ...others].sort((one, other) => one.name.localeCompare(other.name, "en"));
  return (
    <>
      <Ended ending={ending} onClose={clear} />
      <Card title="Tools">
        <ul className={styles.tools}>
          {all.map((tool) => (
            <li key={tool.name}>
              <div>
                <strong>{tool.name}</strong>
                <p className={styles.quiet}>{tool.does}</p>
              </div>
              <Button
                busy={busy === tool.name}
                why={busy !== null && busy !== tool.name ? "Another tool is running." : undefined}
                aria={{ "aria-label": `Run ${tool.name}` }}
                onPress={() => void start(tool)}
              >
                Run
              </Button>
            </li>
          ))}
        </ul>
      </Card>
      <Card title="Elsewhere">
        <ul className={styles.tools}>
          {elsewhere.map(({ name, where, address }) => (
            <li key={name}>
              <div>
                <strong>{address ? <Link to={address}>{name}</Link> : name}</strong>
                <p className={styles.quiet}>{where}</p>
              </div>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
