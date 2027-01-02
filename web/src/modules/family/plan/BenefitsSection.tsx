// SPDX-License-Identifier: AGPL-3.0-or-later
// The benefits of a plan: a box for each common one, lines for frequencies and ages, and the rest as rows; or everything as rows.
import { useState } from "react";
import { useSidePanel } from "../../../app/panel";
import { rangeShown } from "../../../app/teeth";
import { useMedia } from "../../../app/useMedia";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { CheckField, ChoiceField, TextField } from "../../../ui/Field";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import { MenuButton } from "../../../ui/Menu";
import { MoneyField } from "../../../ui/MoneyField";
import { toDollars } from "../../../ui/money";
import { PickField } from "../../../ui/PickField";
import { Segments } from "../../../ui/Segments";
import { amount, nameFL } from "../words";
import {
  ageRows,
  amountRows,
  type Box,
  boxValue,
  categoryRows,
  codesOfGroup,
  type Frequency,
  frequencies,
  frequencyOf,
  frequencyRows,
  type GroupRow,
  inYear,
  newAgeLimit,
  newFrequency,
  notSimple,
  otherRows,
  placeOf,
  put,
  quickGroups,
  type Row,
  readTeeth,
  setBox,
  shownRows,
  subjectOf,
  withFrequency,
} from "./benefits";
import type { Benefit } from "./draft";
import { areas, centsOf, EditBenefit, numberingOf } from "./EditBenefit";
import { NumberField } from "./NumberField";
import styles from "./Plan.module.css";
import type { PlanForm } from "./usePlan";

const months = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
].map((text, at) => ({ value: at + 1, text }));

type Change = (next: (benefits: readonly Benefit[]) => readonly Benefit[]) => void;

interface Given {
  form: PlanForm;
  readOnly: boolean;
}

export function BenefitsSection({ form, readOnly }: Given) {
  const { draft, change, lists, edit } = form;
  const { Benefits, Plan } = draft;
  const why = notSimple(Benefits, lists, lists.Prefs);
  const [wantsAll, setWantsAll] = useState(false);
  const { open, close } = useSidePanel();
  const ask = useAsk();
  const isNarrow = useMedia("(max-width: 30rem)");
  const isAll = wantsAll || why !== undefined;
  const changeBenefits: Change = (next) => change((now) => ({ ...now, Benefits: next(now.Benefits) }));
  const setYear = (MonthRenew: number) =>
    change((now) => ({ ...now, Plan: { ...now.Plan, MonthRenew }, Benefits: inYear(now.Benefits, MonthRenew) }));
  const rows = isAll ? shownRows(Benefits, lists) : otherRows(Benefits, lists);
  const patient = edit.Patient ? nameFL(edit.Patient) : undefined;
  const [general] = lists.CovCats.filter((one) => !one.IsHidden).toSorted(
    (one, other) => one.CovOrder - other.CovOrder,
  );
  const fresh: Benefit = {
    BenefitType: "CoInsurance",
    CoverageLevel: "None",
    TimePeriod: Plan.MonthRenew === 0 ? "CalendarYear" : "ServiceYear",
    CovCatNum: general?.CovCatNum ?? null,
  };
  const deleteIt = async (one: Benefit) => {
    const question = {
      title: "Delete this benefit?",
      text: "It is gone for good once the plan is saved.",
      yes: "Delete",
    };
    if (!(await ask({ ...question, isDanger: true }))) return;
    changeBenefits((all) => put(all, placeOf(one, all), null));
    close();
  };
  /** All that the list shows. What stands in the boxes, and what it doesn't show, stays. */
  const deleteAll = async () => {
    const question = {
      title: "Delete all benefits in list?",
      text: "They are gone for good once the plan is saved.",
      yes: "Delete all",
    };
    if (!(await ask({ ...question, isDanger: true }))) return;
    changeBenefits((all) => rows.reduce((left, { benefit }) => put(left, placeOf(benefit, left), null), all));
    close();
  };
  /** Beside the list. `null`: a new one. */
  const openBenefit = (one: Benefit | null) =>
    void open(
      <EditBenefit
        benefit={one ?? fresh}
        benefits={Benefits}
        lists={lists}
        patient={patient}
        onDone={(next) => {
          changeBenefits((all) => put(all, one && placeOf(one, all), next));
          close();
        }}
        onCancel={close}
        onDelete={one ? () => void deleteIt(one) : undefined}
      />,
      { keepsPage: true, name: `benefit ${one ? (one.BenefitNum ?? JSON.stringify(one)) : "new"}` },
    );
  return (
    <>
      <Card title="Benefit Year" icon="appointments">
        <div className={styles.bar}>
          {readOnly ? (
            <span>{Plan.MonthRenew === 0 ? "Calendar" : `From ${months[Plan.MonthRenew - 1]?.text}`}</span>
          ) : (
            <div>
              <Segments
                label="Benefit Year"
                value={Plan.MonthRenew === 0 ? "calendar" : "service"}
                segments={[
                  { value: "calendar", text: "Calendar" },
                  { value: "service", text: "Service year" },
                ]}
                onChange={(value) => setYear(value === "calendar" ? 0 : Plan.MonthRenew || 1)}
              />
              {Plan.MonthRenew > 0 && (
                <ChoiceField
                  label="Starting month"
                  labelHidden
                  value={Plan.MonthRenew}
                  choices={months}
                  onChange={setYear}
                />
              )}
            </div>
          )}
          {why === undefined && (
            <Segments
              label="View"
              value={isAll ? "all" : "simple"}
              segments={[
                { value: "simple", text: "Simplified View" },
                { value: "all", text: "All rows" },
              ]}
              onChange={(value) => setWantsAll(value === "all")}
            />
          )}
        </div>
        {why !== undefined && <p className={styles.quiet}>{why}</p>}
      </Card>
      {!isAll && (
        <div className={styles.halves}>
          <div className={styles.stack}>
            <Categories {...{ form, readOnly }} />
            <Ages {...{ form, readOnly }} change={changeBenefits} />
          </div>
          <div className={styles.stack}>
            <Amounts {...{ form, readOnly }} />
            <Frequencies {...{ form, readOnly }} change={changeBenefits} />
          </div>
        </div>
      )}
      <Card
        title={isAll ? "Benefits" : "Other Benefits"}
        icon="insurance"
        isFlush
        actions={
          !readOnly && (
            <>
              <Button icon="add" onPress={() => openBenefit(null)}>
                Add
              </Button>
              <MenuButton
                icon="more"
                iconOnly
                entries={[
                  {
                    text: "Delete all",
                    isDanger: true,
                    ...(rows.length === 0 && { why: "No benefits in the list." }),
                    onSelect: () => void deleteAll(),
                  },
                ]}
              >
                {`More for ${isAll ? "Benefits" : "Other Benefits"}`}
              </MenuButton>
            </>
          )
        }
      >
        <div className={styles.rows}>
          <Grid
            label={isAll ? "Benefits" : "Other Benefits"}
            rows={rows}
            columns={columnsOf(form, isNarrow)}
            rowKey={(one) => one.at}
            selection="one"
            {...(!readOnly && {
              onOpen: ({ benefit }: Row) => openBenefit(benefit),
              menu: ([one]: readonly Row[]) =>
                one
                  ? [
                      { text: "Edit benefit", onSelect: () => openBenefit(one.benefit) },
                      { text: "Delete", isDanger: true, onSelect: () => void deleteIt(one.benefit) },
                    ]
                  : [],
            })}
            empty="No other benefits."
          />
        </div>
      </Card>
    </>
  );
}

const word = (value: string | undefined): string => (!value || value === "None" ? "" : value);

/** On a phone the amount stands in view beside what it is of; the others come when the list is moved. */
const firstOnPhone = ["type", "amount", "percent", "category"];

function columnsOf({ lists }: PlanForm, isNarrow: boolean): readonly Column<Row>[] {
  const numbering = numberingOf(lists);
  const columns: readonly Column<Row>[] = [
    { id: "pat", head: "Pat", width: 40, text: ({ benefit }) => (benefit.IsPatientOwn ? "X" : "") },
    { id: "level", head: "Level", width: 76, text: ({ benefit }) => word(benefit.CoverageLevel) },
    { id: "type", head: "Type", width: 100, text: ({ benefit }) => benefit.BenefitType },
    {
      id: "category",
      head: "Category",
      width: 130,
      grow: 1,
      text: ({ benefit }) => subjectOf(benefit, lists, lists.ProcedureCodes),
    },
    {
      id: "percent",
      head: "%",
      width: 56,
      align: "right",
      text: ({ benefit: { Percent } }) => (typeof Percent === "number" ? `${Percent}%` : ""),
      sortBy: ({ benefit }) => benefit.Percent ?? null,
    },
    {
      id: "amount",
      head: "Amt",
      width: 84,
      align: "right",
      text: ({ benefit: { MonetaryAmt } }) => (typeof MonetaryAmt === "number" ? amount(MonetaryAmt) : ""),
      sortBy: ({ benefit }) => benefit.MonetaryAmt ?? null,
    },
    {
      id: "yearly",
      head: "Yearly Max",
      width: 84,
      text: ({ benefit: { YearlyMaximum } }) => (YearlyMaximum === "Undecided" ? "" : word(YearlyMaximum)),
    },
    { id: "period", head: "Time Period", width: 110, text: ({ benefit }) => word(benefit.TimePeriod) },
    {
      id: "quantity",
      head: "Qty",
      width: 44,
      align: "right",
      text: ({ benefit: { Quantity } }) => (Quantity ? String(Quantity) : ""),
      sortBy: ({ benefit }) => benefit.Quantity ?? null,
    },
    { id: "qualifier", head: "Qualifier", width: 122, text: ({ benefit }) => word(benefit.QuantityQualifier) },
    { id: "area", head: "Treat Area", width: 80, text: ({ benefit }) => word(benefit.TreatArea) },
    { id: "teeth", head: "Teeth", width: 70, text: ({ benefit }) => rangeShown(benefit.ToothRange ?? "", numbering) },
  ];
  if (!isNarrow) return columns;
  const first = firstOnPhone.flatMap((id) => columns.filter((column) => column.id === id));
  return [...first, ...columns.filter((column) => !first.includes(column))];
}

// ---- The boxes ----

/** Reads a box of the list, and writes into it. */
function useBoxes({ form, readOnly }: Given) {
  const { draft, change, lists, edit, note } = form;
  const set = (boxes: readonly Box[], value: number | null) =>
    change((now) => ({
      ...now,
      Benefits: boxes.reduce(
        (all, box) => setBox(box, value, all, { stored: edit.Benefits, lists, MonthRenew: now.Plan.MonthRenew }),
        now.Benefits,
      ),
    }));
  const read = (box: Box) => boxValue(box, draft.Benefits, lists);
  const number = (label: string, boxes: readonly Box[], max: number) => {
    const values = boxes.map(read);
    const [first = null] = values;
    return (
      <NumberField
        label={label}
        labelHidden
        readOnly={readOnly}
        max={max}
        // Several at once: only where they are all the same.
        value={values.every((one) => one === first) ? first : null}
        onChange={(value, fault) => {
          note(label, fault);
          if (fault === null) set(boxes, value);
        }}
      />
    );
  };
  const money = (label: string, box: Box) => (
    <MoneyField
      label={label}
      labelHidden
      min={0}
      readOnly={readOnly}
      value={centsOf(read(box))}
      onChange={(value, fault) => {
        note(label, fault);
        if (fault === null) set([box], value === null ? null : toDollars(value));
      }}
    />
  );
  return { number, money };
}

function Categories(given: Given) {
  const { number } = useBoxes(given);
  const [isQuick, setQuick] = useState(false);
  return (
    <Card
      title="Categories"
      icon="columns"
      actions={
        !given.readOnly && (
          <Button pressed={isQuick} onPress={() => setQuick(!isQuick)}>
            Quick %
          </Button>
        )
      }
    >
      {isQuick && (
        <div className={styles.quick}>
          <p className={styles.quiet}>One percentage for several categories.</p>
          {quickGroups.map(({ label, boxes }) => (
            <div key={label} className={styles.bar}>
              <span>{label}</span>
              {number(`Quick %: ${label}`, boxes, 100)}
            </div>
          ))}
        </div>
      )}
      <table className={styles.boxes}>
        <thead>
          <tr>
            <th scope="col">Category</th>
            <th scope="col">%</th>
            <th scope="col">Wait, mo.</th>
          </tr>
        </thead>
        <tbody>
          {categoryRows.map(({ label, percent, wait }) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              <td>{number(`${label}, percent`, [percent], 100)}</td>
              <td>{wait && number(`${label}, months to wait`, [wait], 255)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

function Amounts(given: Given) {
  const { number, money } = useBoxes(given);
  const field = (label: string, box: Box) =>
    box.kind === "percent"
      ? number(label, [box], 100)
      : box.kind === "ortho age"
        ? number(label, [box], 255)
        : money(label, box);
  return (
    <Card title="Amounts" icon="account">
      <table className={styles.boxes}>
        <thead>
          <tr>
            <th scope="col">Amount</th>
            <th scope="col">Individual</th>
            <th scope="col">Family</th>
          </tr>
        </thead>
        <tbody>
          {amountRows.map(({ label, individual, family }) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              <td>{field(family ? `${label}, individual` : label, individual)}</td>
              <td>{family && field(`${label}, family`, family)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

// ---- Lines for code groups ----

/** Adds a line for a code group, also a second one for the same. */
function AddGroup({ form, label, onAdd }: { form: PlanForm; label: string; onAdd: (CodeGroupNum: number) => void }) {
  return (
    <PickField
      label={label}
      none="Choose a code group"
      value={null}
      choices={form.lists.CodeGroups.filter((one) => !one.IsHidden)
        .toSorted((one, other) => one.ItemOrder - other.ItemOrder)
        .map((one) => ({ value: one.CodeGroupNum, text: one.GroupName }))}
      onChange={(CodeGroupNum) => CodeGroupNum !== null && onAdd(CodeGroupNum)}
    />
  );
}

/** The same while the first number is typed into an empty line, so that the field stays. */
const keyer = (rows: readonly GroupRow[]) => (row: GroupRow) =>
  `${row.group.CodeGroupNum} ${rows.filter((one) => one.group === row.group).indexOf(row)}`;
/** What is read out of a field in a line: also which of two lines of the same group it is. */
const namer = (rows: readonly GroupRow[]) => (row: GroupRow, what: string) => {
  const same = rows.filter((one) => one.group === row.group);
  const which = same.length > 1 ? ` ${same.indexOf(row) + 1}` : "";
  return `${row.group.GroupName}${which}, ${what}`;
};

function Frequencies({ form, readOnly, change }: Given & { change: Change }) {
  const { draft, lists, note, edit } = form;
  const rows = frequencyRows(draft.Benefits, lists);
  const name = namer(rows);
  const { MonthRenew } = draft.Plan;
  const isOfPatient = edit.PatPlan !== null && edit.PatPlan !== undefined;
  const [hasCodes, setHasCodes] = useState(false);
  return (
    <Card
      title="Frequencies"
      icon="clock"
      actions={<CheckField label="Show Procedure Codes" checked={hasCodes} onChange={setHasCodes} />}
    >
      <div className={styles.holder}>
        <table className={`${styles.boxes} ${styles.frequencies}`}>
          <thead>
            <tr>
              <th scope="col">Code Group</th>
              <th scope="col">#</th>
              <th scope="col">Frequency</th>
              <th scope="col">Treat Area</th>
              {isOfPatient && <th scope="col">Pat</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const { at, benefit, group } = row;
              const set = (next: Benefit) => change((all) => put(all, at, next));
              return (
                <tr key={keyer(rows)(row)}>
                  <th scope="row">
                    {group.GroupName}
                    {hasCodes && (
                      <span className={styles.codes}>
                        {codesOfGroup(group.ProcCodes, lists.ProcedureCodes).join("\n") || "No codes"}
                      </span>
                    )}
                  </th>
                  <td className={styles.number}>
                    <NumberField
                      label={name(row, "number")}
                      labelHidden
                      readOnly={readOnly}
                      max={255}
                      value={benefit.Quantity || null}
                      onChange={(Quantity, fault) => {
                        note(name(row, "number"), fault);
                        if (fault === null) set({ ...benefit, Quantity: Quantity ?? 0 });
                      }}
                    />
                  </td>
                  <td className={styles.broad}>
                    <ChoiceField<Frequency>
                      label={name(row, "frequency")}
                      labelHidden
                      readOnly={readOnly}
                      value={frequencyOf(benefit)}
                      choices={frequencies.map((value) => ({ value, text: value }))}
                      onChange={(value) => set(withFrequency(benefit, value, MonthRenew))}
                    />
                  </td>
                  <td className={styles.broad}>
                    <ChoiceField
                      label={name(row, "treatment area")}
                      labelHidden
                      readOnly={readOnly}
                      value={benefit.TreatArea ?? "None"}
                      choices={areas}
                      onChange={(TreatArea) => set({ ...benefit, TreatArea })}
                    />
                  </td>
                  {isOfPatient && (
                    <td className={styles.tick}>
                      <span className={styles.tickWord} aria-hidden="true">
                        Pat
                      </span>
                      <CheckField
                        label={name(row, "only for this patient")}
                        labelHidden
                        readOnly={readOnly}
                        checked={benefit.IsPatientOwn ?? false}
                        onChange={(IsPatientOwn) => set({ ...benefit, IsPatientOwn })}
                      />
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!readOnly && (
        <AddGroup
          form={form}
          label="Add a frequency"
          onAdd={(CodeGroupNum) => change((all) => put(all, null, { ...newFrequency(CodeGroupNum), Quantity: 1 }))}
        />
      )}
    </Card>
  );
}

function Ages({ form, readOnly, change }: Given & { change: Change }) {
  const { draft, lists, note } = form;
  const numbering = numberingOf(lists);
  const rows = ageRows(draft.Benefits, lists);
  const name = namer(rows);
  return (
    <Card title="Age Limits" icon="person">
      <table className={styles.boxes}>
        <thead>
          <tr>
            <th scope="col">Code Group</th>
            <th scope="col">Age</th>
            <th scope="col">Teeth</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const { at, benefit } = row;
            const set = (next: Benefit) => change((all) => put(all, at, next));
            return (
              <tr key={keyer(rows)(row)}>
                <th scope="row">{row.group.GroupName}</th>
                <td>
                  <NumberField
                    label={name(row, "age")}
                    labelHidden
                    readOnly={readOnly}
                    max={255}
                    value={benefit.Quantity || null}
                    onChange={(Quantity, fault) => {
                      note(name(row, "age"), fault);
                      if (fault === null) set({ ...benefit, Quantity: Quantity ?? 0 });
                    }}
                  />
                </td>
                <td className={styles.broad}>
                  <Teeth
                    label={name(row, "teeth")}
                    readOnly={readOnly || !benefit.Quantity}
                    shown={rangeShown(benefit.ToothRange ?? "", numbering)}
                    onChange={(typed) => {
                      const { stored, fault } = readTeeth(typed, numbering);
                      note(name(row, "teeth"), fault);
                      if (fault === null) set({ ...benefit, ToothRange: stored });
                      return fault;
                    }}
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {!readOnly && (
        <AddGroup
          form={form}
          label="Add an age limit"
          onAdd={(CodeGroupNum) => change((all) => put(all, null, { ...newAgeLimit(CodeGroupNum), Quantity: 18 }))}
        />
      )}
    </Card>
  );
}

/** Empty is every tooth. What was typed is tidied when one leaves the field. */
function Teeth({
  label,
  shown,
  readOnly,
  onChange,
}: {
  label: string;
  shown: string;
  readOnly: boolean;
  onChange: (typed: string) => string | null;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  const [fault, setFault] = useState<string | null>(null);
  return (
    <TextField
      label={label}
      labelHidden
      readOnly={readOnly}
      placeholder="All"
      fault={fault}
      value={typed ?? shown}
      onChange={(value) => {
        setTyped(value);
        setFault(onChange(value));
      }}
      onBlur={() => fault === null && setTyped(null)}
    />
  );
}
