// SPDX-License-Identifier: AGPL-3.0-or-later
// Select Patients: who gets the card, by age, visits, contact method, status and billing type (FormAdvertisingPatientList).
import { useEffect, useRef, useState } from "react";
import { ask as read } from "../../../api/client";
import { defsOf, useLists } from "../../../app/lists";
import { troubleOf } from "../../../app/problems";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Card, PageHead } from "../../../ui/Card";
import { DateField } from "../../../ui/DateField";
import { addMonths, type Day, shortDate, useToday } from "../../../ui/dates";
import { CheckField, RadioField, TextField } from "../../../ui/Field";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import type { Key } from "../../../ui/grid/select";
import { PickManyField } from "../../../ui/PickField";
import { Failed, Loading } from "../../../ui/States";
import { ifRead, useWrongFields } from "../../../ui/wrong";
import styles from "./Postcards.module.css";
import {
  addressText,
  type Filter,
  filterFault,
  firstFilter,
  isMailable,
  nameOf,
  type Patient,
  questionOf,
  statuses,
} from "./postcards";

const keyOf = ({ PatNum }: Patient) => PatNum;
const contacts = (["Any", "Email", "None"] as const).map((value) => ({ value, text: value }));

/** All of them, a page after the other. */
async function readAll(filter: Filter): Promise<readonly Patient[]> {
  const all: Patient[] = [];
  for (;;) {
    const { data } = await read("listPatientsForMailing", {
      Query: { ...questionOf(filter), Limit: 1000, Offset: all.length },
    });
    all.push(...data.Items);
    if (!data.Next || data.Items.length === 0) return all.filter(isMailable);
  }
}

const text = (id: string, head: string, width: number, of: (one: Patient) => string): Column<Patient> => ({
  id,
  head,
  width,
  text: of,
});
const day = (id: string, head: string, of: (one: Patient) => Day | null | undefined): Column<Patient> => ({
  id,
  head,
  width: 120,
  text: (one) => shortDate(of(one)),
  sortBy: (one) => of(one) ?? "",
});
const columns: readonly Column<Patient>[] = [
  text("name", "Name", 160, nameOf),
  day("birthdate", "Birthdate", (one) => one.Birthdate),
  text("email", "Email", 180, (one) => one.Email),
  { ...text("address", "Address", 240, addressText), grow: 1 },
  text("contact", "Contact Method", 110, (one) => one.PreferContactMethod),
  text("status", "Status", 90, (one) => one.PatStatus),
  day("last", "Last Appointment", (one) => one.DateLastVisit),
  day("next", "Next Appointment", (one) => one.DateNextAppointment),
];

export function SelectPatients({
  before,
  onDone,
  onBack,
}: {
  before: readonly Patient[];
  onDone: (chosen: readonly Patient[]) => void;
  onBack: () => void;
}) {
  const today = useToday();
  const threeYearsAgo = addMonths(today, -36);
  const { lists } = useLists("Defs");
  const [filter, setFilter] = useState<Filter>(() => firstFilter(threeYearsAgo));
  const [found, setFound] = useState<readonly Patient[] | null>(before.length > 0 ? before : null);
  const [selected, setSelected] = useState<ReadonlySet<Key>>(new Set(before.map(keyOf)));
  const [isReading, setReading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [fault, setFault] = useState<string | null>(null);
  const fields = useWrongFields();
  const turn = useRef(0);
  const put = (change: Partial<Filter>) => setFilter((was) => ({ ...was, ...change }));
  const refresh = async () => {
    // The list would go by another day than the one that stands there.
    const wrong = fields.refuse() ?? filterFault(filter);
    setFault(wrong);
    if (wrong) return;
    turn.current += 1;
    const mine = turn.current;
    setReading(true);
    setError(null);
    try {
      const all = await readAll(filter);
      if (turn.current !== mine) return;
      setFound(all);
      setSelected(new Set());
    } catch (wrongAnswer) {
      if (turn.current === mine) setError(wrongAnswer);
    } finally {
      if (turn.current === mine) setReading(false);
    }
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when nobody was chosen before; then by the button
  useEffect(() => {
    if (found === null) void refresh();
    return () => {
      turn.current += 1;
    };
  }, []);
  const chosen = (found ?? []).filter((one) => selected.has(keyOf(one)));
  const trouble = error ? troubleOf(error) : null;
  return (
    <div className={styles.page}>
      <PageHead
        title="Select Patients"
        actions={
          <>
            <span role="status">{`${chosen.length} selected`}</span>
            <Button onPress={() => setSelected(new Set((found ?? []).map(keyOf)))}>Select All</Button>
            <Button onPress={() => setSelected(new Set())}>Clear All</Button>
            <Button
              kind="primary"
              onPress={() => {
                const wrong = fields.refuse();
                setFault(wrong);
                if (!wrong) onDone(chosen);
              }}
            >
              OK
            </Button>
            <Button onPress={onBack}>Cancel</Button>
          </>
        }
      />
      <div className={styles.beside}>
        <Card title="Who">
          <div className={styles.stack}>
            <TextField
              label="Patient Age, from"
              inputMode="numeric"
              letters={4}
              value={filter.ageFrom}
              onChange={(ageFrom) => put({ ageFrom })}
            />
            <TextField
              label="Patient Age, to"
              inputMode="numeric"
              letters={4}
              value={filter.ageTo}
              onChange={(ageTo) => put({ ageTo })}
            />
            <CheckField
              label="Hide patients with future appointments"
              checked={filter.withoutNext}
              onChange={(withoutNext) => put({ withoutNext })}
            />
            <Since
              label="Exclude patients not seen since"
              value={filter.seenSince}
              usual={threeYearsAgo}
              onChange={(seenSince) => put({ seenSince })}
            />
            <Since
              label="Exclude patients seen since"
              value={filter.notSeenSince}
              usual={threeYearsAgo}
              onChange={(notSeenSince) => put({ notSeenSince })}
            />
            <RadioField
              label="Preferred Contact Method"
              value={filter.contact}
              choices={contacts}
              onChange={(contact) => put({ contact })}
            />
            <PickManyField
              label="Patient Status"
              things="statuses"
              values={filter.statuses}
              choices={statuses}
              onChange={(values) => put({ statuses: values })}
            />
            <PickManyField
              label="Patient Billing Type"
              things="billing types"
              none="All"
              values={filter.billingTypes}
              choices={defsOf(lists?.Defs ?? [], "BillingTypes").map(({ DefNum, ItemName }) => ({
                value: DefNum,
                text: ItemName,
              }))}
              onChange={(billingTypes) => put({ billingTypes })}
            />
            {fault && <p role="alert">{fault}</p>}
            <Button busy={isReading} onPress={() => void refresh()}>
              Refresh
            </Button>
          </div>
        </Card>
        <div className={styles.stack}>
          <p className={styles.quiet}>Only patients with a complete address in the United States are listed.</p>
          {trouble && found && (
            <Bar kind="danger">{`${trouble.title}. The list is still that of the choices before.`}</Bar>
          )}
          {found ? (
            <div className={styles.grid}>
              <Grid
                label="Patients for the mailing"
                rows={found}
                columns={columns}
                rowKey={keyOf}
                selection="many"
                hasChecks
                startsCompact
                selected={selected}
                onSelect={setSelected}
                empty="No patient fits."
              />
            </div>
          ) : trouble ? (
            <Failed title={trouble.title} request={trouble.request} onRetry={() => void refresh()}>
              <p>{trouble.text}</p>
            </Failed>
          ) : (
            <Loading />
          )}
        </div>
      </div>
    </div>
  );
}

function Since({
  label,
  value,
  usual,
  onChange,
}: {
  label: string;
  value: Day | null;
  usual: Day;
  onChange: (value: Day | null) => void;
}) {
  const [last, setLast] = useState(value ?? usual);
  return (
    <>
      <CheckField label={label} checked={value !== null} onChange={(is) => onChange(is ? last : null)} />
      {value !== null && (
        <DateField
          label={`${label}: day`}
          labelHidden
          value={value}
          onChange={ifRead((next) => {
            if (!next) return;
            setLast(next);
            onChange(next);
          })}
        />
      )}
    </>
  );
}
