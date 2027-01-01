// SPDX-License-Identifier: AGPL-3.0-or-later
// Database Maintenance: checks and fixes that the server runs, for the practice or one patient (FormDatabaseMaintenance, FormDatabaseMaintenancePat).
import { useMemo, useRef, useState } from "react";
import { useAddress } from "../../../app/address";
import { useInPractice } from "../../../app/clock";
import { useApi } from "../../../app/data";
import { keep } from "../../../app/exports";
import { PatientField } from "../../../app/PatientField";
import { listOf, PrintList } from "../../../app/PrintList";
import { useSidePanel } from "../../../app/panel";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { isInDoubt, useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { shortDate, useToday } from "../../../ui/dates";
import { CheckField } from "../../../ui/Field";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import type { Key } from "../../../ui/grid/select";
import type { MenuEntries } from "../../../ui/Menu";
import { Segments } from "../../../ui/Segments";
import { Loading, Nothing } from "../../../ui/States";
import { momentText } from "../audit/columns";
import { useBackupBefore } from "../jobs/backup";
import { Ended, endingOf, useEnding } from "../jobs/Job";
import { runIn } from "../jobs/useFollow";
import styles from "../Tools.module.css";
import { ToolsFrame, Trouble } from "../ToolsFrame";
import { BreakDownPanel } from "./BreakDownPanel";
import { type CheckKind, checks } from "./checks.data";
import { ExplainPanel } from "./ExplainPanel";
import { explanations } from "./explain.data";
import { OtherTools } from "./OtherTools";
import { Runs } from "./Runs";
import { type Area, type Found, type Mode, runsIn, useRunners } from "./runners";

const title = "Database Maintenance";
const views = [
  { value: "checks", text: "Checks" },
  { value: "old", text: "Old" },
  { value: "tools", text: "Tools" },
  { value: "runs", text: "Runs" },
] as const;

interface Row {
  name: string;
  areas: readonly Area[];
  kinds: readonly CheckKind[];
  isHidden: boolean;
  lastFix: string | null;
}
const rowKey = ({ name }: Row) => name;
/** What a fix does that nobody would expect of it. Said before, whenever the check is among those that are fixed. */
const unexpected: Readonly<Record<string, string>> = {
  PaymentMissingPaySplit:
    "A payment without splits is deleted, whatever its amount, unless it is on a deposit: Check says how many there are.",
  ProcedurelogToothNums: "A tooth number that doesn't exist becomes tooth 1, and the result says how many, not which.",
};
/** `count`: what a look found. */
type Said = { text: string; isTrouble?: boolean; count?: number };
const nothingSaid: ReadonlyMap<string, Said> = new Map();

export function MaintenancePage() {
  const { missing } = useRights();
  const blocked = missing("Setup");
  const [{ view = "checks" }, setAddress] = useAddress();
  if (blocked.needs || blocked.why) return <ToolsFrame title={title} blocked={blocked} />;
  const now = views.find(({ value }) => value === view)?.value ?? "checks";
  const head = (
    <Segments
      label="Part"
      value={now}
      segments={views.map(({ value, text }) => ({ value, text }))}
      onChange={(next) => setAddress({ view: next === "checks" ? undefined : next })}
    />
  );
  if (now === "runs")
    return (
      <ToolsFrame title={title} isFull>
        {head}
        <Runs />
      </ToolsFrame>
    );
  if (now === "tools")
    return (
      <ToolsFrame title={title}>
        {head}
        <OtherTools />
      </ToolsFrame>
    );
  return <Checks key={now} isOld={now === "old"} head={head} />;
}

function Checks({ isOld, head }: { isOld: boolean; head: React.ReactNode }) {
  const [{ patient }, setAddress] = useAddress();
  const PatNum = runIn(patient);
  const known = useApi("listMaintenanceChecks", {}, { old: { types: [] } });
  const inPractice = useInPractice();
  const today = useToday();
  const runners = useRunners();
  const { save } = useSave("updateMaintenanceChecks");
  const before = useBackupBefore();
  const ask = useAsk();
  const { open, close } = useSidePanel();
  const { ending, setEnding, clear } = useEnding();
  const [marked, setMarked] = useState<ReadonlySet<Key>>(new Set());
  const [hasHidden, setHidden] = useState(false);
  const [isVerbose, setVerbose] = useState(false);
  /** What was found in the records of one patient says nothing about another. */
  const [results, setResults] = useState<{ of: number | null; said: ReadonlyMap<string, Said> }>({
    of: null,
    said: nothingSaid,
  });
  const said = results.of === PatNum ? results.said : nothingSaid;
  const [running, setRunning] = useState<string | null>(null);
  const isStopped = useRef(false);
  const items = known.data?.data.Items;

  const rows = useMemo<readonly Row[]>(() => {
    const own = new Map((items ?? []).map((one) => [one.Check, one]));
    return checks
      .map(([name, areas, kinds]) => ({
        name,
        areas,
        kinds,
        isHidden: own.get(name)?.IsHidden ?? false,
        isOld: own.get(name)?.IsOld ?? false,
        lastFix: own.get(name)?.DateLastRun ?? null,
      }))
      .filter(
        (one) =>
          one.isOld === isOld &&
          (hasHidden || !one.isHidden) &&
          one.kinds.includes(PatNum ? "patient" : "onlyPatient") === (PatNum !== null),
      );
  }, [items, isOld, hasHidden, PatNum]);

  /** All areas of a check, one after the other: a date of 0 is looked for in the tables of each. */
  const runOne = async ({ name, areas }: Row, mode: Mode): Promise<{ found: Found } | { error: unknown }> => {
    const all: Found = { count: 0, log: "", references: [] };
    for (const area of areas.filter((one) => runsIn(name, one, mode))) {
      const ran = await runners[area](name, mode, PatNum, isVerbose);
      if (!ran.ok) return { error: ran.error };
      all.count += ran.found.count;
      all.log = [all.log, ran.found.log.trim()].filter(Boolean).join("\n");
      all.references = [...all.references, ...ran.found.references];
    }
    return { found: all };
  };

  const run = async (mode: "Check" | "Fix") => {
    const some = marked.size > 0 ? rows.filter(({ name }) => marked.has(name)) : rows;
    if (running !== null || some.length === 0) return;
    clear();
    if (mode === "Fix") {
      setRunning("");
      const counts = some.map(({ name }) => said.get(name)?.count);
      const found = counts.filter((count) => count !== undefined && count > 0).length;
      const number = counts.includes(undefined)
        ? "How much there is to fix isn't known, as not all of it was checked just before: Check says it and changes nothing."
        : found === 0
          ? "The last Check found nothing."
          : `The last Check found something in ${found} of ${some.length}: the results say what.`;
      const decided = await before("DatabaseMaintenance", {
        title: `Fix what ${some.length === 1 ? "this check finds" : `these ${some.length} checks find`}?`,
        text: `${PatNum ? `Only for patient #${PatNum}. ` : ""}${[number, ...some.map(({ name }, at) => counts[at] !== 0 && unexpected[name])].filter(Boolean).join(" ")} What a fix changes can't be taken back.`,
        yes: "Fix",
      });
      setRunning(null);
      if (decided.is === "failed") setEnding(endingOf(decided.error, "Nothing was fixed."));
      if (decided.is !== "yes") return;
    }
    isStopped.current = false;
    const now = new Map<string, Said>();
    setResults({ of: PatNum, said: now });
    const say = (name: string, what: Said) => {
      now.set(name, what);
      setResults({ of: PatNum, said: new Map(now) });
    };
    for (const row of some) {
      if (isStopped.current) break;
      setRunning(row.name);
      const ran = await runOne(row, mode);
      if ("found" in ran) {
        say(row.name, {
          text: ran.found.log || "Done. No maintenance needed.",
          ...(mode === "Check" && { count: ran.found.count }),
        });
        continue;
      }
      // As the window: the first one that fails ends the run.
      const isLost = isInDoubt(ran.error);
      const { title: what, text } = troubleOf(ran.error);
      say(row.name, {
        isTrouble: true,
        text: isLost
          ? "No answer came. See Runs for how it ended."
          : `ERROR: ${[what, text].filter(Boolean).join(". ")}`,
      });
      setEnding({
        kind: "warning",
        text: isLost
          ? `The answer about ${row.name} was lost, and nothing is run again by itself. It may still be at work: look at Runs before you go on. The checks after it were not run.`
          : `It stopped at ${row.name}. The checks after it were not run.`,
      });
      break;
    }
    setRunning(null);
    if (mode === "Fix") void known.refetch();
  };

  const breakDown = async (row: Row) => {
    const isWriting = row.name === "ClaimPaymentCheckAmt";
    const text =
      "It also marks the payments that it lists as partial, and makes a patient whom a payment names and who is missing.";
    if (isWriting && !(await ask({ title: "Break this check down?", text, yes: "Break Down", isCareful: true })))
      return;
    void open(<BreakDownPanel name={row.name} load={() => runOne(row, "Breakdown")} onClose={close} />, {
      name: `breakdown ${row.name}`,
    });
  };
  const hide = async (some: readonly Row[], IsHidden: boolean) => {
    const saved = await save({ Body: { Checks: some.map(rowKey), IsHidden } });
    if (!saved.ok) setEnding(endingOf(saved.error, "The list shows what is hidden now."));
    void known.refetch();
  };
  const menu = (some: readonly Row[]): MenuEntries => {
    const [one] = some;
    if (!one) return [];
    return [
      {
        text: "Break Down",
        icon: "open",
        keys: "Enter",
        ...((some.length > 1 || !one.kinds.includes("breakdown")) && {
          why: some.length > 1 ? "Mark one check only." : "This check has no break down.",
        }),
        onSelect: () => void breakDown(one),
      },
      {
        text: "Explain",
        ...((some.length > 1 || !explanations[one.name]) && {
          why: some.length > 1 ? "Mark one check only." : "This check has no explanation.",
        }),
        onSelect: () => void open(<ExplainPanel name={one.name} onClose={close} />, { name: `explain ${one.name}` }),
      },
      one.isHidden
        ? { text: "Unhide", onSelect: () => void hide(some, false) }
        : { text: "Hide", onSelect: () => void hide(some, true) },
    ];
  };
  const columns = useMemo<readonly Column<Row>[]>(
    () => [
      { id: "name", head: "Name", width: 230, grow: 1, isWrapped: true, text: ({ name }) => name },
      {
        id: "breakdown",
        head: "Break Down",
        width: 80,
        align: "center",
        text: ({ kinds }) => (kinds.includes("breakdown") ? "X" : ""),
      },
      {
        id: "explain",
        head: "Explain",
        width: 60,
        align: "center",
        text: ({ name }) => (explanations[name] ? "X" : ""),
      },
      {
        id: "fixed",
        head: "Last Fix",
        width: 130,
        text: ({ lastFix }) => momentText(lastFix, inPractice),
        sortBy: ({ lastFix }) => lastFix,
      },
      ...(hasHidden
        ? [
            {
              id: "hidden",
              head: "Hidden",
              width: 60,
              align: "center" as const,
              text: ({ isHidden }: Row) => (isHidden ? "X" : ""),
            },
          ]
        : []),
      {
        id: "results",
        head: "Results",
        width: 200,
        grow: 2,
        isWrapped: true,
        text: ({ name }) => (running === name ? "Running..." : (said.get(name)?.text ?? "")),
      },
    ],
    [inPractice, hasHidden, running, said],
  );
  const write = () => {
    const text = [...said].map(([name, { text }]) => `${name}\r\n${text.replaceAll("\n", "\r\n")}\r\n\r\n`).join("");
    keep(`Database Maintenance ${today}.txt`, text, "text/plain");
  };
  return (
    <ToolsFrame
      title={title}
      isFull
      actions={
        <>
          <Button why={said.size === 0 ? "Nothing was run yet." : undefined} onPress={write}>
            Save
          </Button>
          <PrintList
            grid={listOf(
              ["Name", "Results"],
              [...said]
                .filter(([name]) => marked.size === 0 || marked.has(name))
                .map(([name, { text }]) => ({ key: name, cells: [name, text] })),
            )}
            log={{ Kind: "DatabaseMaintenance" }}
            title={title}
            about={[shortDate(today), ...(PatNum ? [`Patient #${PatNum}`] : [])]}
            why={said.size === 0 ? "Nothing was run yet." : undefined}
            isRead={running === null}
          />
        </>
      }
    >
      {head}
      <Ended ending={ending} onClose={clear} />
      <Bar kind="info">
        It looks for improper settings and inconsistencies in the records. Check only looks, Fix changes what it finds.
        Without a mark all are run.
      </Bar>
      {!items ? (
        known.error ? (
          <Trouble error={known.error} onRetry={() => void known.refetch()} />
        ) : (
          <Loading />
        )
      ) : (
        <>
          <div className={styles.filters}>
            <PatientField
              label="Patient"
              value={PatNum}
              none="All patients"
              readOnly={running !== null}
              onChange={(next) => setAddress({ patient: next === null ? undefined : String(next) })}
            />
            {PatNum !== null && <Button onPress={() => setAddress({ patient: undefined })}>All patients</Button>}
            <CheckField label="Show hidden" checked={hasHidden} onChange={setHidden} />
            <CheckField label="Show me everything in the results" checked={isVerbose} onChange={setVerbose} />
            <Button onPress={() => setMarked(new Set())}>None</Button>
            {running === null ? (
              <>
                <Button onPress={() => void run("Check")}>Check</Button>
                <Button kind="danger" onPress={() => void run("Fix")}>
                  Fix
                </Button>
              </>
            ) : (
              <Button
                onPress={() => {
                  isStopped.current = true;
                }}
              >
                Stop DBM
              </Button>
            )}
            <span role="status" className={styles.quiet}>
              {running ? `Running ${running}` : `${rows.length} checks, ${marked.size} marked`}
            </span>
          </div>
          <div className={styles.list}>
            <Grid
              label="Checks"
              rows={rows}
              columns={columns}
              rowKey={rowKey}
              selection="many"
              selected={marked}
              onSelect={setMarked}
              startsCompact
              onOpen={(row) => row.kinds.includes("breakdown") && breakDown(row)}
              menu={menu}
              empty={<Nothing>{isOld ? "No check has become old yet." : "No check is shown."}</Nothing>}
            />
          </div>
        </>
      )}
    </ToolsFrame>
  );
}
