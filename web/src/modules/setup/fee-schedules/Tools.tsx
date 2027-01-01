// SPDX-License-Identifier: AGPL-3.0-or-later
// Fee Tools (FormFeeSchedTools.cs): one tool at a time, for the fees chosen above. What it does is said before anything is changed.

import { type ReactNode, useMemo, useState } from "react";
import { clinicsOf } from "../../../app/clinics";
import { useApi } from "../../../app/data";
import { defsOf, isPrefOn, type Lists, useLists } from "../../../app/lists";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { Bar } from "../../../ui/Bar";
import { type Blocked, Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { DateField } from "../../../ui/DateField";
import { useAsk } from "../../../ui/Dialog";
import { type Day, shortDate, useToday } from "../../../ui/dates";
import { CheckField, ChoiceField, Fields, RadioField, TextField } from "../../../ui/Field";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import { showMoney } from "../../../ui/money";
import { PickManyField } from "../../../ui/PickField";
import { Segments } from "../../../ui/Segments";
import { Failed, Loading } from "../../../ui/States";
import { ifRead } from "../../../ui/wrong";
import { faultText } from "../asking";
import { CodesField } from "../CodesField";
import { codeOf } from "../codes";
import {
  countAt,
  countWithoutFee,
  type FeeSched,
  type Group,
  groupsIn,
  type Place,
  schedName,
  schedsShown,
} from "../procedure-codes/fees";
import { readAll, useFees } from "../procedure-codes/useFees";
import styles from "./FeeSchedules.module.css";
import {
  type Change,
  changesOf,
  endText,
  fileName,
  fileOf,
  isRunning,
  linesOf,
  type Places,
  type Start,
} from "./feeTools";
import { type ToolRun, useToolRun } from "./useToolRun";

const tools = [
  { value: "Copy", text: "Copy" },
  { value: "Clear", text: "Clear" },
  { value: "Increase", text: "Increase" },
  { value: "File", text: "Export / Import" },
  { value: "CopyCode", text: "Copy Code" },
  { value: "Updates", text: "Global Updates" },
] as const;
type Tool = (typeof tools)[number]["value"];
/** The one that was open last. */
let lastTool: Tool = "Copy";

type Given = Lists<"FeeScheds" | "Clinics" | "Providers" | "Prefs" | "ProcedureCodes" | "Defs">;

/** Whose fees: of a group in the place of a clinic, where the practice has them. */
interface Of {
  sched: number;
  clinic: number;
  group: number;
  provider: number;
}

export function Tools() {
  const { lists, error, refetch } = useLists("FeeScheds", "Clinics", "Providers", "Prefs", "ProcedureCodes", "Defs");
  const me = useApi("getAuthMe", {}).data?.data;
  if (lists && me) return <Ready lists={lists} clinics={me.Clinics} />;
  return error ? (
    <Failed title={troubleOf(error).title} onRetry={refetch}>
      <p>{troubleOf(error).text}</p>
    </Failed>
  ) : (
    <Loading />
  );
}

interface Common {
  lists: Given;
  /** Those one may choose; null where the practice has none. */
  clinics: Given["Clinics"] | null;
  isRestricted: boolean;
  groups: readonly Group[];
  scheds: readonly FeeSched[];
  sched: FeeSched;
  of: Of;
  place: Place;
  /** What the server is told about the fees chosen above. */
  chosen: Pick<Start, "FeeSched" | "ClinicNum" | "FeeSchedGroupNum" | "ProvNum">;
  blocked: Blocked;
  tool: ToolRun;
}

function Ready({
  lists,
  clinics: { Enabled, IsRestricted = false, ClinicNums },
}: {
  lists: Given;
  clinics: { Enabled: boolean; IsRestricted?: boolean; ClinicNums: readonly number[] };
}) {
  const scheds = useMemo(() => schedsShown(lists.FeeScheds), [lists.FeeScheds]);
  const [now, setNow] = useState<Tool>(lastTool);
  const [of, setOf] = useState<Of>({
    sched: scheds[0]?.FeeSchedNum ?? 0,
    clinic: IsRestricted ? (ClinicNums[0] ?? 0) : 0,
    group: 0,
    provider: 0,
  });
  const hasGroups = Enabled && !IsRestricted && isPrefOn(lists.Prefs, "ShowFeeSchedGroups");
  const answer = useApi("listFeeSchedGroups", { Query: { Limit: 1000 } }, { isOn: hasGroups });
  const groups = useMemo(
    () => groupsIn(hasGroups ? (answer.data?.data.Items ?? []) : []).filter(({ clinics: some }) => some.length > 0),
    [answer.data, hasGroups],
  );
  const clinics = Enabled ? clinicsOf(lists, { IsRestricted, ClinicNums }).shown : null;
  const { missing } = useRights();
  const tool = useToolRun();
  const sched = scheds.find(({ FeeSchedNum }) => FeeSchedNum === of.sched) ?? scheds[0];
  if (!sched) return <Bar kind="info">At least one fee schedule is required before using Fee Tools.</Bar>;
  const own: Of = sched.IsGlobal
    ? { sched: sched.FeeSchedNum, clinic: 0, group: 0, provider: 0 }
    : { ...of, sched: sched.FeeSchedNum };
  const group = groups.find(({ key }) => key === own.group);
  const common: Common = {
    lists,
    clinics,
    isRestricted: IsRestricted,
    groups,
    scheds,
    sched,
    of: own,
    place: { sched: own.sched, clinic: group?.clinics[0] ?? own.clinic, provider: own.provider },
    chosen: {
      FeeSched: own.sched,
      ProvNum: own.provider,
      ...(group ? { FeeSchedGroupNum: group.key } : { ClinicNum: own.clinic }),
    },
    blocked: tool.isBusy ? { why: "A tool is running." } : missing("FeeSchedEdit"),
    tool,
  };
  return (
    <>
      <Card title="Select Fees">
        <Who label="" value={own} common={common} onChange={setOf} />
      </Card>
      <div>
        <Segments
          label="Tool"
          most={6}
          value={now}
          segments={tools}
          onChange={(next) => {
            lastTool = next;
            setNow(next);
          }}
        />
      </div>
      <Progress tool={tool} />
      {now === "Copy" && <Copy {...common} />}
      {now === "Clear" && <Clear {...common} />}
      {now === "Increase" && <Increase {...common} />}
      {now === "File" && <FileOf {...common} />}
      {now === "CopyCode" && <CopyCode {...common} />}
      {now === "Updates" && <Updates {...common} />}
    </>
  );
}

/** A schedule, a clinic or group, and a provider. */
function Who({
  label,
  value,
  common: { lists, clinics, groups, scheds, isRestricted },
  children,
  onChange,
}: {
  /** Behind the names, where there are two of them: "To". */
  label: string;
  value: Of;
  common: Pick<Common, "lists" | "clinics" | "groups" | "scheds" | "isRestricted">;
  /** In the place of the clinic. */
  children?: ReactNode;
  onChange: (value: Of) => void;
}) {
  const named = (name: string) => (label ? `${name} ${label}` : name);
  const isGlobal = scheds.find(({ FeeSchedNum }) => FeeSchedNum === value.sched)?.IsGlobal ?? false;
  const own = groups.filter(({ sched }) => sched === value.sched);
  return (
    <div className={styles.who}>
      <ChoiceField
        label={named("Fee Schedule")}
        value={value.sched}
        choices={scheds.map((one) => ({ value: one.FeeSchedNum, text: schedName(one) }))}
        onChange={(sched) => onChange({ ...value, sched, group: 0 })}
      />
      {isGlobal ? (
        <p className={styles.quiet}>One fee for all clinics and providers</p>
      ) : (
        <>
          {own.length > 0 && (
            <ChoiceField
              label={named("Fee Schedule Group")}
              value={value.group}
              choices={[{ value: 0, text: "None" }, ...own.map(({ key, name }) => ({ value: key, text: name }))]}
              onChange={(group) => onChange({ ...value, group })}
            />
          )}
          {clinics &&
            value.group === 0 &&
            (children ?? (
              <ChoiceField
                label={named("Clinic")}
                value={value.clinic}
                choices={[
                  ...(isRestricted ? [] : [{ value: 0, text: "Default" }]),
                  ...clinics.map(({ ClinicNum, Abbr }) => ({ value: ClinicNum, text: Abbr })),
                ]}
                onChange={(clinic) => onChange({ ...value, clinic })}
              />
            ))}
          <ChoiceField
            label={named("Provider")}
            value={value.provider}
            choices={[
              { value: 0, text: "None" },
              ...lists.Providers.filter(({ IsHidden }) => !IsHidden).map(({ ProvNum, Abbr }) => ({
                value: ProvNum,
                text: Abbr,
              })),
            ]}
            onChange={(provider) => onChange({ ...value, provider })}
          />
        </>
      )}
    </div>
  );
}

function Progress({ tool: { kind, run, fault, isBusy, stop } }: { tool: ToolRun }) {
  if (fault) return <Bar kind="danger">{fault}</Bar>;
  if (!kind || (!run && !isBusy)) return null;
  const isNow = !run || isRunning(run);
  return (
    <div role="status">
      <Bar
        kind={isNow ? "info" : run.State === "Done" ? "done" : "warning"}
        {...(isNow && run && { actions: <Button onPress={stop}>Stop</Button> })}
      >
        {isNow ? (
          <>
            {run && run.Total > 0 ? `${run.Done} of ${run.Total}. ` : "It is running. "}
            You may leave this page meanwhile.{" "}
            {run && run.Total > 0 && <progress value={run.Done} max={run.Total} aria-label="How far it is" />}
          </>
        ) : (
          endText(kind, run)
        )}
      </Bar>
    </div>
  );
}

// ---- The tools -----------------------------------------------------------------------------------------------------------------------

function Copy(common: Common) {
  const { clinics, groups, of, chosen, scheds, blocked, tool, place } = common;
  const first = { sched: scheds[0]?.FeeSchedNum ?? 0, clinic: 0, group: 0, provider: 0 };
  const [to, setTo] = useState<Of>(first);
  const [toClinics, setClinics] = useState<ReadonlySet<number>>(new Set([0]));
  const [day, setDay] = useState<Day | null>(null);
  const [fault, setFault] = useState<string | null>(null);
  const ask = useAsk();
  const isGlobal = scheds.find(({ FeeSchedNum }) => FeeSchedNum === to.sched)?.IsGlobal ?? false;
  const target = isGlobal ? { ...to, group: 0, provider: 0 } : to;
  const some = clinics && !isGlobal ? [...toClinics] : [0];
  const wrong = (): string | null => {
    if (Boolean(of.group) !== Boolean(target.group)) return "Please select a Fee Schedule group.";
    if (!target.group && some.length === 0) return 'At least one "Clinic To" clinic must be selected.';
    const isSame =
      of.sched === target.sched &&
      of.provider === target.provider &&
      (target.group ? of.group === target.group : some.includes(place.clinic));
    return isSame
      ? "Fee Schedules are not allowed to be copied into themselves. Please choose another fee schedule to copy."
      : null;
  };
  const run = async () => {
    const refused = wrong();
    setFault(refused);
    if (refused) return;
    const text = day
      ? `Fees that exactly match the "Copy To" combination and take effect on or after ${shortDate(day)} will be deleted. Then the fees in effect today will be copied in with that effective date. Earlier fees are kept. Are you sure you want to continue?`
      : 'All fees that exactly match the "Copy To" fee schedule/clinic/provider combination will be deleted, including fees with a future effective date. Then new fees will be copied in. Are you sure you want to continue?';
    if (!(await ask({ title: "Copy the fees?", text, yes: "Copy", isCareful: true }))) return;
    const isDone = await tool.start({
      Kind: "Copy",
      ...chosen,
      ToFeeSched: target.sched,
      ToProvNum: target.provider,
      ...(target.group ? { ToFeeSchedGroupNum: target.group } : { ToClinicNums: some }),
      DateEffective: day,
    });
    if (isDone) setTo(first);
  };
  return (
    <Card title="Copy To">
      {fault && <Bar kind="danger">{fault}</Bar>}
      <Who label="To" value={to} common={{ ...common, groups: of.group ? groups : [] }} onChange={setTo}>
        <PickManyField
          label="Clinic To"
          things="clinics"
          values={toClinics}
          choices={[
            ...(common.isRestricted ? [] : [{ value: 0, text: "Default" }]),
            ...(clinics ?? []).map(({ ClinicNum, Abbr }) => ({ value: ClinicNum, text: Abbr })),
          ]}
          onChange={setClinics}
        />
      </Who>
      <DateField label="Effective Date" hint="Blank: always in effect" value={day} onChange={ifRead(setDay)} />
      <div>
        <Button kind="primary" {...blocked} onPress={() => void run()}>
          Copy
        </Button>
      </div>
    </Card>
  );
}

function Clear({ clinics, groups, of, chosen, blocked, tool }: Common) {
  const ask = useAsk();
  const [isCounting, setCounting] = useState(false);
  const run = async () => {
    setCounting(true);
    const places = groups.find(({ key }) => key === of.group)?.clinics ?? [of.clinic];
    const count = await readAll({ FeeSched: of.sched }, undefined, false).then(
      ({ data }) => countAt(data, places, of.provider).toLocaleString("en-US"),
      () => null,
    );
    setCounting(false);
    const number = count === null ? "How many fees these are can't be told now." : `These are ${count} fees.`;
    const text = `This will clear all values from the selected fee schedule for the currently selected ${clinics ? "clinic and provider" : "provider"}, including fees with a future effective date. ${number} Are you sure you want to continue?`;
    if (await ask({ title: "Clear the fees?", text, yes: "Clear", isDanger: true }))
      void tool.start({ Kind: "Clear", ...chosen });
  };
  return (
    <Card title="Clear">
      <p>Clears all values of the fees selected above: past, current and future ones.</p>
      <div>
        <Button kind="danger" busy={isCounting} {...blocked} onPress={() => void run()}>
          Clear
        </Button>
      </div>
    </Card>
  );
}

const rounds = [
  { value: 0, text: "$1" },
  { value: 1, text: "$.10" },
  { value: 2, text: "$.01" },
] as const;

function Increase({ lists, place, sched, chosen, blocked, tool }: Common) {
  const today = useToday();
  const [percent, setPercent] = useState("");
  const [places, setPlaces] = useState<Places>(0);
  const [base, setBase] = useState<Day | null>(today);
  const [from, setFrom] = useState<Day | null>(null);
  const [fault, setFault] = useState<string | null>(null);
  const ask = useAsk();
  const asOf = base ?? today;
  const fees = useFees([sched.FeeSchedNum], asOf);
  const number = /^-?\d+$/.test(percent.trim()) ? Number(percent) : null;
  const isPercent = number !== null && number >= -99 && number <= 99;
  const changes = useMemo(
    () => changesOf(fees.index, place, isPercent ? number : 0, places),
    [fees.index, place, isPercent, number, places],
  );
  const run = async () => {
    const wrong =
      percent.trim() === ""
        ? "Please enter a percent first."
        : number === null
          ? "Percent is not a valid number."
          : !isPercent
            ? "Percent must be between -99 and 99."
            : null;
    setFault(wrong);
    if (wrong) return;
    const text = from
      ? `The increased fees will take effect on ${shortDate(from)}. The fees in effect before that date are not changed. Are you sure you want to continue?`
      : asOf !== today
        ? `The increased fees will take effect today (${shortDate(today)}). Base fees that are also in effect today are overwritten. For the other codes, a fee dated today is saved and the base fees are not changed. Are you sure you want to continue?`
        : "This will overwrite all values of the selected fee schedule/clinic/provider combo. Previously entered fee amounts will be lost. It is recommended to first create a backup copy of the original fee schedule, then update the original fee schedule with the new fees. Are you sure you want to continue?";
    if (!(await ask({ title: `Increase ${changes.length} fees?`, text, yes: "Increase", isCareful: true }))) return;
    void tool.start({
      Kind: "Increase",
      ...chosen,
      Percent: number,
      RoundTo: places,
      AsOf: asOf,
      DateEffective: from,
    });
  };
  const codeIn = ({ fee }: Change) => lists.ProcedureCodes.find(({ CodeNum }) => CodeNum === fee.CodeNum);
  const columns: readonly Column<Change>[] = [
    { id: "code", head: "Code", width: 54, text: (one) => codeIn(one)?.ProcCode ?? "" },
    { id: "name", head: "Description", width: 100, grow: 1, text: (one) => codeIn(one)?.Descript ?? "" },
    { id: "now", head: "Now", width: 62, align: "right", text: ({ now }) => showMoney(now), sortBy: ({ now }) => now },
    {
      id: "next",
      head: "New",
      width: 62,
      align: "right",
      text: ({ next }) => showMoney(next),
      sortBy: ({ next }) => next,
    },
    {
      id: "change",
      head: "Change",
      width: 62,
      align: "right",
      text: ({ now, next }) => showMoney(next - now),
      sortBy: ({ now, next }) => next - now,
    },
  ];
  return (
    <div className={styles.beside}>
      <Card title="Increase by %">
        {fault && <Bar kind="danger">{fault}</Bar>}
        <Fields>
          <TextField
            label="Percent"
            hint="-5 makes them less"
            inputMode="numeric"
            maxLength={3}
            value={percent}
            onChange={(next) => {
              setPercent(next);
              setFault(null);
            }}
          />
          <ChoiceField<Places> label="Round to nearest" value={places} choices={rounds} onChange={setPlaces} />
          <DateField
            label="Base Fees Date"
            hint="Raises the fees in effect then"
            value={base}
            onChange={() => {}}
            onDone={setBase}
          />
          <DateField label="New Effective Date" hint="Blank: at once" value={from} onChange={ifRead(setFrom)} />
        </Fields>
        <div>
          <Button
            kind="primary"
            {...blocked}
            {...(!blocked.why &&
              !blocked.needs &&
              (!fees.isReady
                ? { why: "The fees are on their way." }
                : changes.length === 0 && { why: "There are no fees of just this clinic and provider." }))}
            onPress={() => void run()}
          >
            {`Increase ${changes.length} fees`}
          </Button>
        </div>
      </Card>
      <Card title="What it does">
        {fees.error ? (
          <Bar kind="danger" actions={<Button onPress={fees.retry}>Try again</Button>}>
            {faultText(fees.error)}
          </Bar>
        ) : (
          <div className={styles.grid}>
            <Grid
              label="What the increase does"
              rows={changes}
              columns={columns}
              rowKey={({ fee }) => fee.FeeNum ?? 0}
              startsCompact
              empty={
                fees.isReady
                  ? "There are no fees of just this clinic and provider. To create some, first enter or copy fees."
                  : "The fees are on their way."
              }
            />
          </div>
        )}
      </Card>
    </div>
  );
}

function FileOf({ lists, place, sched, chosen, blocked, tool }: Common) {
  const today = useToday();
  const [withFuture, setFuture] = useState(false);
  const [isReading, setReading] = useState(false);
  const [day, setDay] = useState<Day | null>(null);
  const [fault, setFault] = useState<string | null>(null);
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const ask = useAsk();
  const save = async () => {
    setReading(true);
    setFault(null);
    try {
      const { data } = await readAll({ FeeSched: sched.FeeSchedNum }, undefined, false);
      const text = fileOf(lists.ProcedureCodes, data, place, { isGlobal: sched.IsGlobal, withFuture, today });
      const address = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
      const link = document.createElement("a");
      link.href = address;
      link.download = fileName(sched.Description);
      link.click();
      setTimeout(() => URL.revokeObjectURL(address), 10_000);
    } catch (error) {
      setFault(`The fee schedule was not exported: ${faultText(error)}`);
    }
    setReading(false);
  };
  const read = file ? linesOf(file.text, day) : null;
  const store = async () => {
    if (!read) return;
    const text = `If you want a clean slate, you should clear the current fee schedule first. When imported, any fees that are found in the text file will overwrite values of the selected fee schedule/clinic/provider${day ? ` that take effect on ${shortDate(day)}` : ""}. Are you sure you want to continue?`;
    if (!(await ask({ title: "Import the fees?", text, yes: "Import", isCareful: true }))) return;
    await tool.start({ Kind: "Import", ...chosen, DateEffective: day, Lines: [...read.lines] });
  };
  return (
    <div className={styles.beside}>
      <Card title="Export">
        {fault && <Bar kind="danger">{fault}</Bar>}
        <p>A text file with a line for each code: code, fee, abbreviation, description.</p>
        <CheckField label="Include future fees, with their dates" checked={withFuture} onChange={setFuture} />
        <div>
          <Button busy={isReading} onPress={() => void save()}>
            Export
          </Button>
        </div>
      </Card>
      <Card title="Import">
        <label className={styles.file}>
          File
          <input
            type="file"
            accept=".txt,.tsv"
            onChange={(event) => {
              const chosenFile = event.target.files?.[0];
              if (!chosenFile) return setFile(null);
              void chosenFile.text().then((text) => setFile({ name: chosenFile.name, text }));
            }}
          />
        </label>
        <DateField
          label="Effective Date"
          hint="Blank: always in effect. A line with a date of its own keeps it"
          value={day}
          onChange={ifRead(setDay)}
        />
        {read && (
          <p role="status">
            {`${read.lines.length} codes in the file, ${read.lines.filter(({ Amount }) => Amount === null).length} of them without a fee: theirs will be deleted.`}
          </p>
        )}
        {read && read.wrong.length > 0 && (
          <Bar kind="warning">{`Left out, as these are no amounts: ${read.wrong.slice(0, 20).join(", ")}`}</Bar>
        )}
        <div>
          <Button
            kind="primary"
            {...blocked}
            {...(!blocked.why &&
              !blocked.needs &&
              (!read ? { why: "Choose the file first." } : !read.lines.length && { why: "There are no fees in it." }))}
            onPress={() => void store()}
          >
            Import
          </Button>
        </div>
      </Card>
    </div>
  );
}

function CopyCode({ lists, sched, isRestricted, blocked, tool }: Common) {
  const [from, setFrom] = useState<readonly string[]>([]);
  const [to, setTo] = useState<readonly string[]>([]);
  const [isAll, setAll] = useState(true);
  const [fault, setFault] = useState<string | null>(null);
  const ask = useAsk();
  const run = async () => {
    const one = codeOf(lists.ProcedureCodes, from[0] ?? "");
    const other = codeOf(lists.ProcedureCodes, to[0] ?? "");
    const wrong =
      !one || !other
        ? "Enter or pick a valid procedure code to copy from and one to copy to."
        : one.CodeNum === other.CodeNum
          ? "The procedure code to copy to must be another code."
          : null;
    setFault(wrong);
    if (!one || !other || wrong) return;
    const where = isAll ? "every fee schedule" : `the fee schedule ${sched.Description}`;
    const text =
      "In each fee schedule where the first code has fees, the second code gets exactly the same fees for every clinic, provider and effective date, and its other fees in that fee schedule are deleted. Fee schedules where the first code has no fee are not changed. Every change is recorded in the audit trail.";
    const title = `Copy the fees of ${one.ProcCode} to ${other.ProcCode} in ${where}?`;
    if (!(await ask({ title, text, yes: "Copy", isCareful: true }))) return;
    void tool.start({
      Kind: "CopyCode",
      CodeNum: one.CodeNum,
      ToCodeNum: other.CodeNum,
      FeeSched: isAll ? null : sched.FeeSchedNum,
    });
  };
  const limited = "Copy Code changes the fees of every clinic. It needs a user who is not restricted to clinics.";
  return (
    <Card title="Copy Code">
      {fault && <Bar kind="danger">{fault}</Bar>}
      <div className={styles.beside}>
        <CodesField label="Copy from" isOne codes={lists.ProcedureCodes} value={from} onChange={setFrom} />
        <CodesField label="Copy to" isOne codes={lists.ProcedureCodes} value={to} onChange={setTo} />
      </div>
      <RadioField
        label="Where"
        value={isAll ? "all" : "one"}
        choices={[
          { value: "all", text: "Every fee schedule" },
          { value: "one", text: `Only ${sched.Description}, selected above` },
        ]}
        onChange={(next) => setAll(next === "all")}
      />
      <div>
        <Button kind="primary" {...blocked} {...(isRestricted && { why: limited })} onPress={() => void run()}>
          Copy Code
        </Button>
      </div>
    </Card>
  );
}

/** What would be set to $0.00. Which schedule counts for a procedure decides the server; those of the providers can be looked at before. */
async function zeroes({ lists, scheds }: Pick<Common, "lists" | "scheds">, today: Day): Promise<string> {
  const rule =
    "planned procedures with these codes go to $0.00, also fees typed by hand. How many procedures that are can't be told before.";
  const shown = new Set(defsOf(lists.Defs, "ProcCodeCats").map(({ DefNum }) => DefNum));
  const codes = lists.ProcedureCodes.filter(({ ProcCat }) => shown.has(ProcCat ?? 0)).map(({ CodeNum }) => CodeNum);
  const used = new Set(lists.Providers.filter(({ IsHidden }) => !IsHidden).map(({ FeeSched }) => FeeSched));
  const own = scheds.filter(({ FeeSchedNum }) => used.has(FeeSchedNum));
  const isTwin = (one: FeeSched) => own.filter((other) => schedName(other) === schedName(one)).length > 1;
  const nameOf = (one: FeeSched) => `${schedName(one)}${isTwin(one) ? ` (#${one.FeeSchedNum})` : ""}`;
  try {
    const counts = await Promise.all(
      own.map(async (one) => {
        const { data } = await readAll({ FeeSched: one.FeeSchedNum, EffectiveOn: today }, undefined, false);
        return { one, count: countWithoutFee(codes, data, today) };
      }),
    );
    const words = (count: number) => count.toLocaleString("en-US");
    const most = Math.max(0, ...counts.map(({ count }) => count));
    const each = counts.map(({ one, count }) => `${words(count)} in ${nameOf(one)}`).join(", ");
    return most === 0
      ? `Some codes can have no fee in the fee schedules of insurance plans and patients: ${rule}`
      : `Up to ${words(most)} codes have no fee in a provider's fee schedule (${each}), and there can be others in those of insurance plans and patients: ${rule}`;
  } catch {
    return `Some codes can have no fee: ${rule}`;
  }
}

function Updates({ lists, scheds, clinics, isRestricted, blocked, tool }: Common) {
  const today = useToday();
  const [isCounting, setCounting] = useState(false);
  const all = (clinics ?? []).map(({ ClinicNum }) => ClinicNum);
  const choices = [
    ...(isRestricted ? [] : [{ value: 0, text: "No clinic" }]),
    ...(clinics ?? []).map(({ ClinicNum, Abbr }) => ({ value: ClinicNum, text: Abbr })),
  ];
  const [some, setSome] = useState<ReadonlySet<number>>(() => new Set(choices.map(({ value }) => value)));
  const ask = useAsk();
  // every clinic: what belongs to a hidden one can't be chosen, so it stays as it is.
  const hasHidden = clinics !== null && lists.Clinics.some(({ IsHidden }) => IsHidden);
  const left = hasHidden ? " Those of hidden clinics stay as they are." : "";
  const none: Blocked =
    clinics && some.size === 0 && !blocked.why && !blocked.needs ? { why: "Please select a clinic." } : {};
  const run = async (Kind: "UpdateFees" | "UpdateWriteoffs") => {
    setCounting(true);
    const zero = Kind === "UpdateFees" ? await zeroes({ lists, scheds }, today) : "";
    setCounting(false);
    const whose = clinics
      ? "The treatment planned procedures of all patients in the chosen clinics"
      : "All treatment planned procedures for all patients";
    const text =
      Kind === "UpdateFees"
        ? `${whose} will be updated.${left} Only the fee will be updated, not the insurance estimate. ${zero} It can't be undone. It might take a few minutes. Continue?`
        : "The insurance estimates of all treatment planned procedures will be recalculated: not the write-offs alone, but also what insurance covers and pays. This tool should only be run if you have updated fee schedules and want to run reports on write-off estimates for patients that have not been viewed. This could take a very long time. Continue?";
    if (!(await ask({ title: "For all patients?", text, yes: "Continue", isCareful: true }))) return;
    void tool.start({
      Kind,
      ...(clinics && { ClinicNums: [...some], AllClinics: !isRestricted && some.size === choices.length }),
    });
  };
  return (
    <Card title="Global Updates">
      <p>{`For the treatment planned procedures of all patients.${left} The fees selected above don't matter here.`}</p>
      {clinics && all.length > 0 && (
        <PickManyField label="Clinics" things="clinics" values={some} choices={choices} onChange={setSome} />
      )}
      <div className={styles.line}>
        <Button busy={isCounting} {...blocked} {...none} onPress={() => void run("UpdateFees")}>
          Update Fees
        </Button>
        <Button {...blocked} {...none} onPress={() => void run("UpdateWriteoffs")}>
          Update Write-offs
        </Button>
      </div>
    </Card>
  );
}
