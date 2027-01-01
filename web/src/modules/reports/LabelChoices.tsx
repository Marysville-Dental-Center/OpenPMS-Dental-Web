// SPDX-License-Identifier: AGPL-3.0-or-later
// The four kinds of labels, each with its questions. Each tells the page which labels come of it.
import { useEffect, useMemo, useState } from "react";
import { ask } from "../../api/client";
import type { Schemas } from "../../api/types";
import { useLists } from "../../app/lists";
import { PatientField } from "../../app/PatientField";
import { useSidePanel } from "../../app/panel";
import { troubleOf } from "../../app/problems";
import { Button } from "../../ui/Button";
import { useToday } from "../../ui/dates";
import { CheckField, SwitchField, TextField } from "../../ui/Field";
import { Panel } from "../../ui/Panel";
import { PickField, PickManyField } from "../../ui/PickField";
import { Segments } from "../../ui/Segments";
import { Failed, Loading } from "../../ui/States";
import styles from "./LaserLabels.module.css";
import {
  type Birthdays,
  type Carrier,
  carriersBetween,
  type Label,
  monthDayText,
  monthsOn,
  nextMonth,
  ofCarrier,
  ofPerson,
  readMonthDay,
} from "./labels";

type Status = Schemas["PatientStatus"];
type Query = Schemas["PatientsForLabelsQuery"];

/** What comes of the choices: labels, or why there are none yet. */
export interface Result {
  labels: readonly Label[];
  /** In words: what is missing, or that it is under way. */
  says?: string | undefined;
}
export interface ChoicesProps {
  onResult: (result: Result) => void;
}

const statuses: readonly { value: Status; text: string }[] = [
  { value: "Patient", text: "Patient" },
  { value: "NonPatient", text: "NonPatient" },
  { value: "Inactive", text: "Inactive" },
  { value: "Archived", text: "Archived" },
  { value: "Deceased", text: "Deceased" },
  { value: "Prospective", text: "Prospective" },
];

function StatusFields({
  isOnlyActive,
  chosen,
  onOnlyActive,
  onChange,
}: {
  isOnlyActive: boolean;
  chosen: readonly Status[];
  onOnlyActive: (is: boolean) => void;
  onChange: (chosen: readonly Status[]) => void;
}) {
  return (
    <>
      <SwitchField label="Only Active Patients" checked={isOnlyActive} onChange={onOnlyActive} />
      {!isOnlyActive && (
        <fieldset>
          <legend>Patient status</legend>
          {statuses.map(({ value, text }) => (
            <CheckField
              key={value}
              label={text}
              checked={chosen.includes(value)}
              onChange={(is) => onChange(is ? [...chosen, value] : chosen.filter((one) => one !== value))}
            />
          ))}
        </fieldset>
      )}
    </>
  );
}

const wait = 500;
const most = 1000;

/** The patients for what is asked, a moment after the last change; `null`: nothing is asked yet. */
function usePeople(query: Query | null, missing: string | undefined, onResult: (result: Result) => void) {
  const asked = query && JSON.stringify(query);
  const [count, setCount] = useState(0);
  const [error, setError] = useState<unknown>();
  // biome-ignore lint/correctness/useExhaustiveDependencies: `count` is the wish to read it once more
  useEffect(() => {
    setError(undefined);
    if (asked === null) return onResult({ labels: [], says: missing });
    const control = new AbortController();
    onResult({ labels: [], says: "Loading the addresses" });
    const read = async () => {
      const labels: Label[] = [];
      for (;;) {
        const Body: Query = { ...JSON.parse(asked), Offset: labels.length, Limit: most };
        const { data } = await ask("listPatientsForLabels", { Body }, { signal: control.signal });
        labels.push(...data.Items.map(ofPerson));
        if (!data.HasMore || data.Items.length === 0) return labels;
      }
    };
    const timer = setTimeout(
      () =>
        read().then(
          (labels) => !control.signal.aborted && onResult({ labels }),
          (wrong) => {
            if (control.signal.aborted) return;
            setError(wrong);
            onResult({ labels: [], says: "The addresses couldn't be read." });
          },
        ),
      wait,
    );
    return () => {
      clearTimeout(timer);
      control.abort();
    };
  }, [asked, missing, onResult, count]);
  if (!error) return null;
  const { title, text, request } = troubleOf(error);
  return (
    <Failed title={title} request={request} onRetry={() => setCount((before) => before + 1)}>
      <p>{text}</p>
    </Failed>
  );
}

/** A name as it is typed, or that of a patient. */
function NameField({ label, value, onChange }: { label: string; value: string; onChange: (name: string) => void }) {
  const { open, close } = useSidePanel();
  const find = () =>
    void open(
      <Panel title={label} onClose={close}>
        <PatientField
          label="Patient"
          value={null}
          onChange={(_, row) => {
            if (!row) return;
            onChange(`${row.LName}, ${[row.FName, row.MiddleI].filter(Boolean).join(" ")}`);
            close();
          }}
        />
      </Panel>,
      { name: label },
    );
  return (
    <div className={styles.line}>
      <TextField label={label} value={value} maxLength={255} onChange={onChange} />
      <Button icon="search" iconOnly onPress={find}>
        {`${label}: find a patient`}
      </Button>
    </div>
  );
}

export function PatientLabels({ onResult }: ChoicesProps) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [byFamily, setByFamily] = useState(true);
  const [isOnlyActive, setOnlyActive] = useState(true);
  const [chosen, setChosen] = useState<readonly Status[]>([]);
  const [isAll, setAll] = useState(true);
  const [provs, setProvs] = useState<ReadonlySet<number>>(new Set());
  const { lists } = useLists("Providers");
  const missing = !to.trim()
    ? "Enter the name to end with."
    : !isOnlyActive && chosen.length === 0
      ? "At least one patient status must be selected."
      : !isAll && provs.size === 0
        ? "At least one provider must be selected."
        : undefined;
  const trouble = usePeople(
    missing
      ? null
      : {
          PatStatuses: isOnlyActive ? ["Patient"] : [...chosen],
          ...(from.trim() && { NameFrom: from.trim() }),
          NameTo: to.trim(),
          ByFamily: byFamily,
          ...(!isAll && { PriProvNums: [...provs] }),
        },
    missing,
    onResult,
  );
  return (
    <>
      <NameField label="Start Name (L, F)" value={from} onChange={setFrom} />
      <NameField label="End Name (L, F)" value={to} onChange={(name) => setTo(name)} />
      <SwitchField label="Group by Family" checked={byFamily} onChange={setByFamily} />
      <StatusFields isOnlyActive={isOnlyActive} chosen={chosen} onOnlyActive={setOnlyActive} onChange={setChosen} />
      <SwitchField label="All Providers" checked={isAll} onChange={setAll} />
      {!isAll && (
        <PickManyField
          label="Providers"
          things="providers"
          values={provs}
          choices={(lists?.Providers ?? [])
            .filter(({ IsHidden }) => !IsHidden)
            .toSorted((one, other) => one.ItemOrder - other.ItemOrder)
            .map((one) => ({
              value: one.ProvNum,
              short: one.Abbr,
              text: [one.LName, one.FName].filter(Boolean).join(", "),
            }))}
          onChange={setProvs}
        />
      )}
      {trouble}
    </>
  );
}

export function BirthdayLabels({ onResult }: ChoicesProps) {
  const today = useToday();
  const [days, setDays] = useState<Birthdays>(() => nextMonth(today));
  const [typed, setTyped] = useState({ from: monthDayText(days.from), to: monthDayText(days.to) });
  const [isOnlyActive, setOnlyActive] = useState(true);
  const [chosen, setChosen] = useState<readonly Status[]>([]);
  const show = (next: Birthdays) => {
    setDays(next);
    setTyped({ from: monthDayText(next.from), to: monthDayText(next.to) });
  };
  const faults = { from: readMonthDay(typed.from), to: readMonthDay(typed.to) };
  const missing =
    !faults.from || !faults.to
      ? "Enter each day as 12/31."
      : faults.to < faults.from
        ? "To date cannot be before From date."
        : !isOnlyActive && chosen.length === 0
          ? "At least one patient status must be selected."
          : undefined;
  const trouble = usePeople(
    missing
      ? null
      : {
          PatStatuses: isOnlyActive ? ["Patient"] : [...chosen],
          BirthdayFrom: faults.from ?? null,
          BirthdayTo: faults.to ?? null,
        },
    missing,
    onResult,
  );
  const type = (key: "from" | "to") => (text: string) => {
    setTyped({ ...typed, [key]: text });
    const day = readMonthDay(text);
    if (day) setDays({ ...days, [key]: day });
  };
  const fault = (key: "from" | "to") => (faults[key] ? undefined : "Such as 12/31.");
  return (
    <>
      <fieldset>
        <legend>Birthdays, without the year</legend>
        <TextField label="From" letters={6} value={typed.from} fault={fault("from")} onChange={type("from")} />
        <TextField label="To" letters={6} value={typed.to} fault={fault("to")} onChange={type("to")} />
      </fieldset>
      <div className={styles.line}>
        <Button icon="left" iconOnly onPress={() => show(monthsOn(days, -1))}>
          A month earlier
        </Button>
        <Button onPress={() => show(nextMonth(today))}>Next Month</Button>
        <Button icon="right" iconOnly onPress={() => show(monthsOn(days, 1))}>
          A month later
        </Button>
      </div>
      <StatusFields isOnlyActive={isOnlyActive} chosen={chosen} onOnlyActive={setOnlyActive} onChange={setChosen} />
      {trouble}
    </>
  );
}

const mostCopies = 100;
/** How many of one label; nothing where it is no such number. */
const copiesIn = (text: string): number | undefined =>
  /^\d{1,3}$/.test(text.trim()) && Number(text) >= 1 && Number(text) <= mostCopies ? Number(text) : undefined;
const copiesFault = `1 to ${mostCopies}.`;

export function CarrierLabels({ onResult }: ChoicesProps) {
  const { lists, error, refetch } = useLists("Carriers");
  const [isRange, setRange] = useState(false);
  const [first, setFirst] = useState<number | null>(null);
  const [last, setLast] = useState<number | null>(null);
  const [copies, setCopies] = useState("1");
  const result = useMemo((): Result => {
    const all: readonly Carrier[] = lists?.Carriers ?? [];
    const byNum = (number: number | null) => all.find(({ CarrierNum }) => CarrierNum === number);
    const [from, to] = [byNum(first), byNum(last)];
    if (!from) return { labels: [], says: "Choose an insurance company." };
    if (!isRange) {
      const count = copiesIn(copies);
      return count
        ? { labels: Array.from({ length: count }, () => ofCarrier(from)) }
        : { labels: [], says: "Enter how many labels." };
    }
    if (!to) return { labels: [], says: "Choose the company to end with." };
    const some = carriersBetween(all, from, to);
    return some.length > 0
      ? { labels: some.map(ofCarrier) }
      : { labels: [], says: "No matching carriers found: the first one comes after the last one." };
  }, [lists, isRange, first, last, copies]);
  useEffect(() => onResult(result), [result, onResult]);
  if (!lists)
    return error ? (
      <Failed title={troubleOf(error).title} onRetry={refetch} />
    ) : (
      <Loading>Loading the insurance companies</Loading>
    );
  const choices = lists.Carriers.toSorted((one, other) =>
    one.CarrierName.localeCompare(other.CarrierName, "en-US"),
  ).map((one) => ({
    value: one.CarrierNum,
    text: one.CarrierName,
    about: [one.Address, one.City].filter(Boolean).join(", "),
  }));
  return (
    <>
      <Segments
        label="Which insurance companies"
        value={isRange ? "range" : "one"}
        segments={[
          { value: "one", text: "Single Company" },
          { value: "range", text: "Range of Companies" },
        ]}
        onChange={(next) => setRange(next === "range")}
      />
      <PickField label={isRange ? "Start Name" : "Name"} value={first} choices={choices} onChange={setFirst} />
      {isRange ? (
        <PickField label="End Name" value={last} choices={choices} onChange={setLast} />
      ) : (
        <TextField
          label="Label Count"
          letters={4}
          inputMode="numeric"
          value={copies}
          fault={copiesIn(copies) ? undefined : copiesFault}
          onChange={setCopies}
        />
      )}
    </>
  );
}

const nothing: Label = { name: "", address: "", address2: "", city: "", state: "", zip: "" };
const fields = [
  ["name", "Name"],
  ["address", "Address"],
  ["address2", "Address 2"],
  ["city", "City"],
  ["state", "State"],
  ["zip", "Zip"],
] as const;

export function CustomLabels({ onResult }: ChoicesProps) {
  const [made, setMade] = useState<readonly { key: number; label: Label; count: number }[]>([]);
  const [label, setLabel] = useState(nothing);
  const [copies, setCopies] = useState("1");
  const [fault, setFault] = useState<string>();
  useEffect(
    () =>
      onResult({
        labels: made.flatMap((one) => Array.from({ length: one.count }, () => one.label)),
        says: made.length === 0 ? "Add what is to stand on a label." : undefined,
      }),
    [made, onResult],
  );
  const count = copiesIn(copies);
  const add = () => {
    if (!Object.values(label).some((one) => one.trim())) return setFault("Enter a name or an address.");
    if (!count) return;
    setMade([...made, { key: (made.at(-1)?.key ?? 0) + 1, label, count }]);
    setLabel(nothing);
    setCopies("1");
  };
  return (
    <>
      {fields.map(([key, name]) => (
        <TextField
          key={key}
          label={name}
          maxLength={100}
          value={label[key]}
          fault={key === "name" ? fault : undefined}
          onChange={(text) => {
            setLabel({ ...label, [key]: text });
            setFault(undefined);
          }}
          onKeyDown={(event) => event.key === "Enter" && add()}
        />
      ))}
      <TextField
        label="Label Count"
        letters={4}
        inputMode="numeric"
        value={copies}
        fault={count ? undefined : copiesFault}
        onChange={setCopies}
      />
      <div>
        <Button icon="add" onPress={add}>
          Add
        </Button>
      </div>
      {made.length > 0 && (
        <ul className={styles.list} aria-label="Added">
          {made.map((one) => {
            const name = one.label.name || one.label.address || one.label.city;
            return (
              <li key={one.key}>
                <span>{one.count > 1 ? `${name} (${one.count})` : name}</span>
                <Button
                  kind="subtle"
                  icon="delete"
                  iconOnly
                  onPress={() => setMade(made.filter(({ key }) => key !== one.key))}
                >
                  {`Remove ${name}`}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
