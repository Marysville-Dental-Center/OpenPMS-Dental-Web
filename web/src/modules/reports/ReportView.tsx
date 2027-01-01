// SPDX-License-Identifier: AGPL-3.0-or-later
import { useRouter } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useAddress } from "../../app/address";
import { useInPractice } from "../../app/clock";
import { isPrefOn, prefOf } from "../../app/lists";
import { useTell } from "../../app/notice";
import { useSidePanel } from "../../app/panel";
import { usePatient } from "../../app/patient";
import { addressFor, recordAt } from "../../app/places";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { useSave } from "../../app/saving";
import { Button } from "../../ui/Button";
import { PageHead } from "../../ui/Card";
import { DateField } from "../../ui/DateField";
import { shortDate, timeText, useToday } from "../../ui/dates";
import { Grid } from "../../ui/grid/Grid";
import { Mark } from "../../ui/Mark";
import { MenuButton, type MenuEntries } from "../../ui/Menu";
import { Segments } from "../../ui/Segments";
import { Empty, Failed, Loading } from "../../ui/States";
import { ChoicesPanel } from "./ChoicesPanel";
import { type Choices, type Definition, fromAddress, has, missingFor, requestOf, toAddress } from "./choices";
import { asCsv, asText, keep, type Sheet } from "./file";
import type { Names } from "./names";
import type { Opening } from "./opens";
import { Paper } from "./Paper";
import { PeriodRow } from "./PeriodRow";
import { type Range, rangeIn } from "./period";
import styles from "./ReportView.module.css";
import { NoReport, type Run, useRun } from "./run";
import { columnsOf, isSum, type Line, linesOf } from "./table";
import { choiceWords, headOf, notes, optionName, tableName, valueName } from "./words";
import { type Work, works } from "./work";

const keyOf = (line: Line) => line.key;
const lookOf = (line: Line) => (isSum(line) ? { isBold: true, isLast: true } : undefined);

/** The pay period that today is in, for the reports that go by it. */
function payPeriod(names: Names, today: string): Range | undefined {
  const found = names.lists.PayPeriods.find(
    ({ DateStart, DateStop }) => DateStart && DateStop && DateStart <= today && today <= DateStop,
  );
  return found?.DateStart && found.DateStop ? { from: found.DateStart, to: found.DateStop } : undefined;
}

/** "01/05/2026 - ..." of what the run took. */
function daysOf({ DateFrom, DateTo, AsOf }: Run["Used"]): string {
  if (AsOf) return `As of ${shortDate(AsOf)}`;
  if (DateFrom && DateTo)
    return DateFrom === DateTo ? shortDate(DateFrom) : `${shortDate(DateFrom)} - ${shortDate(DateTo)}`;
  if (DateTo) return `Up to ${shortDate(DateTo)}`;
  return DateFrom ? `From ${shortDate(DateFrom)}` : "";
}

/** Whose rows, and what else isn't as the report has it by itself. */
function saidOf(run: Run, definition: Definition, names: Names, hasClinics: boolean): readonly string[] {
  const { Used } = run;
  const some = (all: readonly number[] | null, name: (one: number) => string, none: string) =>
    (all ?? []).map((one) => (one === 0 ? none : name(one))).join(", ");
  const options = definition.Options.flatMap(({ Name, Kind, Default, DefaultPreference }) => {
    const value = Used.Options[Name];
    if (Name === "View" || value === null || value === undefined || value === "") return [];
    if (Kind === "YesNo") return value === true && (DefaultPreference || Default !== true) ? [optionName(Name)] : [];
    if (Kind === "Choice" && (DefaultPreference || value !== Default)) return [choiceWords(Name, String(value))];
    return [];
  });
  return [
    ...(has(definition, "ProvNums")
      ? [Used.IsAllProviders ? "All providers" : some(Used.ProvNums, names.provider, "No provider")]
      : []),
    ...(hasClinics && has(definition, "ClinicNums")
      ? [Used.IsAllClinics ? "All clinics" : some(Used.ClinicNums, names.clinic, "Unassigned")]
      : []),
    ...options,
  ];
}

/** What every report has whose list is only read. */
const plain: Required<Pick<Work, "useNames" | "useSheets">> = {
  useNames: (names) => names,
  useSheets: ({ run }, { Report }, names) =>
    useMemo(
      () =>
        (run?.Tables ?? []).map((table) => ({
          title: tableName(Report, table.Key),
          columns: columnsOf(Report, table, names),
          lines: linesOf(table, names),
        })),
      [run, names, Report],
    ),
};

export function ReportView({
  opening,
  definition,
  names: all,
}: {
  opening: Opening;
  definition: Definition;
  names: Names;
}) {
  // One view shows one report as long as it lives, so its hooks stay the same.
  const work = works[definition.Report];
  const { useNames, useSheets } = { ...plain, ...work };
  const Filters = work?.Filters;
  const names = useNames(all);
  const today = useToday();
  const router = useRouter();
  const { open, close } = useSidePanel();
  const [address, setAddress] = useAddress();
  // What may be a name stays here and isn't in the address.
  const [typed, setTyped] = useState<Pick<Choices, "text" | "options">>({ options: {} });
  const chosen = fromAddress(definition, address);
  const choices: Choices = { ...chosen, text: typed.text, options: { ...chosen.options, ...typed.options } };
  const usual = definition.Report === "ProviderPayroll" ? payPeriod(names, today) : undefined;
  const missing = missingFor(definition, choices);
  const body = requestOf(definition, opening, choices, today, usual);
  const running = useRun(definition.Report, missing ? null : body);
  const { run, words, error, again, stop } = running;
  const hasClinics = !isPrefOn(names.lists.Prefs, "EasyNoClinics");

  const take = (next: Choices, how?: { replace?: boolean }) => {
    const isText = (name: string) => definition.Options.some((one) => one.Name === name && one.Kind === "Text");
    setTyped({
      text: next.text,
      options: Object.fromEntries(Object.entries(next.options).filter(([name]) => isText(name))),
    });
    setAddress(toAddress(definition, next), how);
  };
  const range =
    rangeIn({ from: body.DateFrom, to: body.DateTo }) ??
    rangeIn({ from: run?.Used.DateFrom ?? undefined, to: run?.Used.DateTo ?? undefined }) ??
    null;
  const view = definition.Options.find(({ Name }) => Name === "View");
  const openChoices = () =>
    void open(
      <ChoicesPanel
        definition={definition}
        choices={{
          ...choices,
          range: choices.range ?? range ?? undefined,
          options: { ...opening.options, ...choices.options },
        }}
        used={run?.Used.Options}
        names={names}
        hasClinics={hasClinics}
        onDone={take}
        onClose={close}
      />,
    );

  const sheets = useSheets(running, definition, names);
  const said = run ? saidOf(run, definition, names, hasClinics) : [];
  const isCurrent = run !== undefined && words === undefined;
  const days = run ? daysOf(run.Used) : "";
  const notYet = isCurrent ? undefined : "The report isn't there yet.";
  const inPractice = useInPractice();
  const at = run?.DateTimeAsOf;

  const { print, paper } = usePrint(definition.Report, {
    title: opening.title,
    lines: [prefOf(names.lists.Prefs, "PracticeTitle"), days, ...said].filter(Boolean),
    sheets,
  });
  const tell = useTell();
  const write = (kind: "csv" | "txt") => {
    const name = [opening.title, days].filter(Boolean).join(" ");
    keep(
      `${name}.${kind}`,
      kind === "csv" ? asCsv(sheets) : asText(sheets),
      kind === "csv" ? "text/csv" : "text/plain",
    );
    tell({
      kind: "done",
      text: "The file is on this computer now. It can hold patients' data: delete it when you are done.",
    });
  };

  return (
    <div className={styles.page}>
      <PageHead
        title={opening.title}
        actions={
          <>
            {opening.isFixed ? (
              <Button
                onPress={() =>
                  router.history.push(
                    `/reports/production-and-income?View=${body.Options?.View}&from=${body.DateFrom}&to=${body.DateTo}`,
                  )
                }
              >
                More Options
              </Button>
            ) : (
              <Button onPress={openChoices}>Choices</Button>
            )}
            <MenuButton
              why={notYet}
              entries={[
                { text: "For a spreadsheet (.csv)", onSelect: () => write("csv") },
                { text: "Text with tabs (.txt)", onSelect: () => write("txt") },
              ]}
            >
              Export
            </MenuButton>
            <Button kind="primary" icon="print" why={notYet} onPress={print}>
              Print
            </Button>
          </>
        }
      >
        {view && !opening.isFixed && (
          <Segments
            label={optionName("View")}
            value={String(choices.options.View ?? run?.Used.Options.View ?? view.Default)}
            segments={(view.Values ?? []).map((value) => ({ value, text: valueName("View", value) }))}
            onChange={(value) => take({ ...choices, options: { ...choices.options, View: value } })}
          />
        )}
      </PageHead>
      <div className={styles.row}>
        {Filters ? (
          <Filters choices={choices} take={take} running={running} names={names} />
        ) : has(definition, "AsOf") ? (
          <div className={styles.asOf}>
            <DateField
              key={choices.asOf}
              label="As of"
              value={choices.asOf ?? run?.Used.AsOf ?? today}
              onChange={() => {}}
              onDone={(asOf) =>
                asOf && asOf !== (choices.asOf ?? run?.Used.AsOf ?? today) && take({ ...choices, asOf })
              }
            />
          </div>
        ) : (
          has(definition, "DateFrom") &&
          (opening.days ? (
            <strong>{days}</strong>
          ) : (
            <PeriodRow range={range} onChange={(next) => take({ ...choices, range: next }, { replace: true })} />
          ))
        )}
        {!Filters && said.map((one) => <Mark key={one}>{one}</Mark>)}
        <span className={styles.end}>
          {at && <span className={styles.quiet}>{`As of ${timeText(inPractice(at).minutes)}`}</span>}
          <Button onPress={again} why={missing} {...(words && { why: "It is running." })}>
            Refresh
          </Button>
        </span>
      </div>
      {!Filters && run?.Notes.map((code) => notes[code] && <p key={code}>{notes[code]}</p>)}
      {words && (
        <div className={styles.going}>
          <Loading>{words}</Loading>
          <Button onPress={stop}>Cancel</Button>
        </div>
      )}
      {missing ? (
        <Empty title={missing}>
          <Button kind="primary" onPress={openChoices}>
            Choices
          </Button>
        </Empty>
      ) : error ? (
        <Trouble error={error} onRetry={again} />
      ) : (
        run &&
        (work && sheets[0] ? (
          <div className={styles.tables} aria-busy={!isCurrent}>
            <work.List title={opening.title} sheet={sheets[0]} running={running} names={names} />
          </div>
        ) : (
          <div className={`${styles.tables} ${run.Tables.length > 1 ? styles.several : ""}`} aria-busy={!isCurrent}>
            {run.Tables.map((table, at) => {
              const sheet = sheets[at];
              return (
                sheet && (
                  <section key={table.Key} className={styles.table} aria-label={sheet.title}>
                    {run.Tables.length > 1 && (
                      <h2>
                        {sheet.title} <span className={styles.quiet}>{table.Count.toLocaleString("en-US")}</span>
                      </h2>
                    )}
                    <TableOf
                      report={definition.Report}
                      table={table}
                      sheet={sheet}
                      name={run.Tables.length > 1 ? sheet.title : opening.title}
                    />
                  </section>
                )
              );
            })}
            {run.Totals.length > 0 && (
              <dl className={styles.totals}>
                {run.Totals.map(({ Key, Value }) => (
                  <div key={Key}>
                    <dt>{headOf(definition.Report, Key)}</dt>
                    <dd>{Value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        ))
      )}
      {paper}
    </div>
  );
}

function Trouble({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { title, text, request } =
    error instanceof NoReport ? { title: error.title, text: error.text, request: undefined } : troubleOf(error);
  return (
    <Failed title={title} request={request} onRetry={onRetry}>
      <p>{text}</p>
    </Failed>
  );
}

/** A double click opens the claim, and in other reports the account. */
const opensClaim = new Set(["ClaimsNotSent", "InsPendingSupplementals"]);
/** Or the chart. */
const opensChart = new Set(["IncompleteProcNotes", "TreatmentFinder"]);
const patientPages = {
  chart: { text: "Go to Chart", needs: "ChartModule" },
  family: { text: "Go to Family", needs: "FamilyModule" },
  account: { text: "Go to Account", needs: "AccountModule" },
} as const;
type PatientPage = keyof typeof patientPages;

function TableOf({
  report,
  table,
  sheet,
  name,
}: {
  report: string;
  table: Run["Tables"][number];
  sheet: Sheet;
  name: string;
}) {
  const { select } = usePatient();
  const router = useRouter();
  const at = table.Columns.findIndex(({ Key }) => Key === "PatNum");
  const claimAt = table.Columns.findIndex(({ Key }) => Key === "ClaimNum");
  const { missing } = useRights();
  const isOfChart = opensChart.has(report);
  const go = async (line: Line, page: PatientPage) => {
    const PatNum = line.cells[at];
    if (typeof PatNum !== "number") return;
    await select(PatNum);
    router.history.push(addressFor(page, "", PatNum) ?? "/");
  };
  const pages: readonly PatientPage[] =
    report === "TreatmentFinder" ? ["chart", "family", "account"] : isOfChart ? ["chart"] : ["account"];
  const openClaim = (line: Line) => {
    const ClaimNum = line.cells[claimAt];
    if (typeof ClaimNum === "number") router.history.push(recordAt("claim", ClaimNum) ?? "/");
  };
  const menu = ([line]: readonly Line[]): MenuEntries => [
    ...(line && typeof line.cells[claimAt] === "number"
      ? [{ text: "Open Claim", ...missing("ClaimView"), onSelect: () => openClaim(line) }]
      : []),
    ...(line && typeof line.cells[at] === "number"
      ? pages.map((page) => ({
          text: patientPages[page].text,
          ...missing(patientPages[page].needs),
          onSelect: () => void go(line, page),
        }))
      : []),
  ];
  return (
    <div className={styles.list}>
      <Grid
        label={name}
        rows={sheet.lines}
        columns={sheet.columns}
        rowKey={keyOf}
        isSum={isSum}
        rowLook={lookOf}
        startsCompact
        {...((at >= 0 || claimAt >= 0) && {
          menu,
          onOpen: opensClaim.has(report) ? openClaim : (line: Line) => void go(line, isOfChart ? "chart" : "account"),
        })}
        empty="Nothing in this report with these choices."
      />
    </div>
  );
}

/** Prints by the browser. The audit trail says that somebody had the print window open: whether paper came out, only the browser knows. */
function usePrint(Report: string, paper: Parameters<typeof Paper>[0]) {
  const [isPrinting, setPrinting] = useState(false);
  const { save } = useSave("logPrinting");
  const tell = useTell();
  useEffect(() => {
    if (!isPrinting) return;
    const done = () => setPrinting(false);
    window.addEventListener("afterprint", done);
    window.print();
    return () => window.removeEventListener("afterprint", done);
  }, [isPrinting]);
  const print = async () => {
    const noted = await save({ Body: { Kind: "Report", Report, Action: "Previewed" } });
    if (noted.ok) setPrinting(true);
    else tell({ kind: "danger", text: `Not printed. ${troubleOf(noted.error).title}` });
  };
  return { print: () => void print(), paper: isPrinting && <Paper {...paper} /> };
}
