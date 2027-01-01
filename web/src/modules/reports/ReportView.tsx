// SPDX-License-Identifier: AGPL-3.0-or-later
import { useRouter } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useAddress } from "../../app/address";
import { useInPractice } from "../../app/clock";
import { isPrefOn, prefOf } from "../../app/lists";
import { useSidePanel } from "../../app/panel";
import { usePatient } from "../../app/patient";
import { addressFor, recordAt } from "../../app/places";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { Button } from "../../ui/Button";
import { PageHead } from "../../ui/Card";
import { DateField } from "../../ui/DateField";
import { addDays, shortDate, timeText, useToday } from "../../ui/dates";
import { Grid } from "../../ui/grid/Grid";
import { Mark } from "../../ui/Mark";
import { MenuButton, type MenuEntries } from "../../ui/Menu";
import { Segments } from "../../ui/Segments";
import { Empty, Failed, Loading } from "../../ui/States";
import { ChoicesPanel } from "./ChoicesPanel";
import {
  type Choices,
  counts,
  type Definition,
  fromAddress,
  has,
  isLeftOut,
  isOnlyHere,
  requestOf,
  toAddress,
} from "./choices";
import { type Condition, conditionWords } from "./conditions";
import type { Sheet } from "./file";
import { missingFor } from "./missing";
import type { Names } from "./names";
import type { Opening } from "./opens";
import { printed, usePrint, useWrite } from "./output";
import { PeriodRow } from "./PeriodRow";
import { type Range, rangeIn } from "./period";
import styles from "./ReportView.module.css";
import { NoReport, type Run, useRun } from "./run";
import { columnsOf, headingOf, isSum, type Line, linesOf } from "./table";
import { choiceWords, headOf, notes, optionName, tableName, valueName } from "./words";
import { type Work, works } from "./work";

const keyOf = (line: Line) => line.key;
const lookOf = (line: Line) => (isSum(line) ? { isBold: true, isLast: true } : undefined);

/** The pay period that today is in, for the reports that go by it. */
function payPeriod(names: Names, today: string, isDetailed: boolean): Range | undefined {
  const found = names.lists.PayPeriods.find(
    ({ DateStart, DateStop }) => DateStart && DateStop && DateStart <= today && today <= DateStop,
  );
  const period = found?.DateStart && found.DateStop ? { from: found.DateStart, to: found.DateStop } : undefined;
  if (!isDetailed || isPrefOn(names.lists.Prefs, "ProviderPayrollAllowToday")) return period;
  // Its days are those before today.
  const before = addDays(today, -1);
  const { from, to } = period ?? { from: before, to: before };
  const upToThen = (day: string) => {
    if (day < before) return day;
    return before;
  };
  return { from: upToThen(from), to: upToThen(to) };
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
  const options = definition.Options.flatMap(({ Name, Kind, Default, DefaultPreference, Conditions }) => {
    const value = Used.Options[Name];
    if (Name === "View" || value === null || value === undefined || value === "") return [];
    if (Kind === "Conditions")
      return (value as readonly Condition[]).map((one) =>
        conditionWords(
          one,
          Conditions?.find(({ Field }) => Field === one.Field),
          names,
        ),
      );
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
    // By whom, each row says itself.
    ...(Used.PatNums?.length ? ["Only one patient"] : []),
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
  const [typed, setTyped] = useState<Pick<Choices, "text" | "patient" | "options">>({ options: {} });
  const chosen = fromAddress(definition, address);
  const choices: Choices = {
    ...chosen,
    text: typed.text,
    patient: typed.patient,
    options: { ...chosen.options, ...typed.options },
  };
  const isDetailed = choices.options.IsDetailed ?? opening.options?.IsDetailed;
  const usual = definition.Report === "ProviderPayroll" ? payPeriod(names, today, isDetailed === true) : undefined;
  const body = requestOf(definition, opening, choices, today, usual);
  const missing = missingFor(
    definition,
    { ...choices, options: { ...opening.options, ...choices.options } },
    body,
    names.lists.Prefs,
    today,
  );
  const running = useRun(definition.Report, missing ? null : body);
  const { run, words, error, again, stop } = running;
  const hasClinics = !isPrefOn(names.lists.Prefs, "EasyNoClinics");

  const take = (next: Choices, how?: { replace?: boolean }) => {
    const isText = (name: string) => definition.Options.some((one) => one.Name === name && isOnlyHere(one));
    setTyped({
      text: next.text,
      patient: next.patient,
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

  const made = useSheets(running, definition, names);
  const sheets = made.map((sheet) => ({
    ...sheet,
    columns: sheet.columns.map((one) => (isLeftOut(definition, choices, one.id) ? { ...one, isExtra: true } : one)),
  }));
  const said = run ? saidOf(run, definition, names, hasClinics) : [];
  const isCurrent = run !== undefined && words === undefined;
  const days = run ? daysOf(run.Used) : "";
  const notYet = isCurrent ? undefined : "The report isn't there yet.";
  const inPractice = useInPractice();
  const at = run?.DateTimeAsOf;

  const own = work?.usePrinting?.(running);
  const byBrowser = usePrint(printed(definition.Report), {
    title: opening.title,
    lines: [prefOf(names.lists.Prefs, "PracticeTitle"), days, ...said].filter(Boolean),
    sheets,
  });
  const { print, paper } = own ?? byBrowser;
  const write = useWrite([opening.title, days].filter(Boolean).join(" "), sheets);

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
            {work?.Actions && <work.Actions running={running} />}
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
          counts(definition, choices, "DateFrom") &&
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
        (work?.List && sheets[0] ? (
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

/** With a balance in each line the order says something. */
const keepsOrder = new Set(["GeneralLedger"]);
/** A double click opens the claim, and in other reports the account. */
const opensClaim = new Set(["ClaimsNotSent", "InsPendingSupplementals"]);
/** Or the chart. */
const opensChart = new Set(["IncompleteProcNotes"]);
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
  const pages: readonly PatientPage[] = isOfChart ? ["chart"] : ["account"];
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
        heading={headingOf}
        keepsOrder={keepsOrder.has(report)}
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
