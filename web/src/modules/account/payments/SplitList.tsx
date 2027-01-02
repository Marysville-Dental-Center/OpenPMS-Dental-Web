// SPDX-License-Identifier: AGPL-3.0-or-later
// Splits: what is owed, and beside each charge what this payment takes of it. A check mark pays it, an amount pays a part. Below stand the splits
// that are on no charge.
import { Fragment, type ReactNode, useEffect, useRef, useState } from "react";
import type { Schemas } from "../../../api/types";
import { narrow, useMedia } from "../../../app/useMedia";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { DateField } from "../../../ui/DateField";
import { CheckField, Fields, TextField } from "../../../ui/Field";
import { Icon } from "../../../ui/Icon";
import { MenuButton, type MenuEntries } from "../../../ui/Menu";
import { MoneyField, type MoneyFieldProps } from "../../../ui/MoneyField";
import { type Cents, showMoney } from "../../../ui/money";
import { PickField, PickManyField } from "../../../ui/PickField";
import { Segments } from "../../../ui/Segments";
import type { Lists } from "../lists";
import { cents, currency, date } from "../words";
import styles from "./Payment.module.css";
import {
  atOnce,
  type Column,
  countOf,
  type Filter,
  filtered,
  firstOf,
  type Group,
  type GroupBy,
  grouped,
  invoicesFor,
  nextOrder,
  noFilter,
  type Order,
  sorted,
} from "./rows";
import { type ChargeRow, isOn, outstanding, planned, type Split } from "./splits";

const typeNames = {
  Procedure: "Procedure",
  Adjustment: "Adjustment",
  PayPlanCharge: "Payment Plan",
} as const;
const amounts: ReadonlySet<Column> = new Set(["AmtOrig", "AmtEnd", "This payment"]);

/**
 * An amount in the list. It shows what is typed until that is laid, and then what the payment has there, which can be less. Its end is told, as
 * what is typed in it goes with it.
 */
function Amount({
  here,
  typed,
  isWrong,
  onReplaced,
  onEnd,
  ...field
}: Omit<MoneyFieldProps, "labelHidden" | "value"> & {
  here: Cents;
  /** `undefined`: nothing is being typed. */
  typed: Cents | null | undefined;
  isWrong: boolean;
  /** Something else has changed the amount while it was typed wrong. */
  onReplaced: () => void;
  onEnd: () => void;
}) {
  const now = useRef({ onEnd, onReplaced, isWrong });
  now.current = { onEnd, onReplaced, isWrong };
  useEffect(() => () => now.current.onEnd(), []);
  const before = useRef(here);
  useEffect(() => {
    if (before.current === here) return;
    before.current = here;
    if (now.current.isWrong) now.current.onReplaced();
  }, [here]);
  const value = typed === undefined ? here || null : typed;
  // Nothing that is typed wrong is an amount; another value here would take its text away.
  return <MoneyField {...field} labelHidden value={isWrong ? null : value} />;
}

export function SplitList({
  rows,
  free,
  splits,
  lists,
  people,
  isInFamily,
  invoices,
  nameOf,
  foot,
  isLocked,
  isAllocating,
  attachedOnly,
  onAttachedOnly,
  isSuper,
  onSuper,
  onPay,
  onType,
  onDone,
  onLeaveField,
  typing,
  wrong,
  onEdit,
  onDelete,
}: {
  rows: readonly ChargeRow[];
  /** On no charge that stands here. */
  free: readonly Split[];
  splits: readonly Split[];
  lists: Lists;
  people: readonly number[];
  isInFamily: (PatNum: number) => boolean;
  invoices: NonNullable<Schemas["AccountCharges"]["Invoices"]>;
  nameOf: (PatNum: number) => string;
  foot: ReactNode;
  /** Nothing can be changed. */
  isLocked: boolean;
  /** Allocate Unearned: one chooses the charges, and the splits follow. */
  isAllocating: boolean;
  attachedOnly: boolean;
  onAttachedOnly: (is: boolean) => void;
  isSuper: boolean;
  /** Without it there is no super family. */
  onSuper: ((is: boolean) => void) | undefined;
  onPay: (rows: readonly ChargeRow[], isPaid: boolean) => void;
  /** The amount of a charge or a group: at each key, and when the field is left. */
  onType: (key: string, rows: readonly ChargeRow[], amount: Cents | null, fault: string | null) => void;
  onDone: () => void;
  /** The amount of a charge or a group isn't on the screen any more. */
  onLeaveField: (key: string) => void;
  /** The amount that isn't laid yet, and the field it stands in. */
  typing: { key: string; amount: Cents | null } | null;
  /** The fields in which something is typed wrong. */
  wrong: ReadonlySet<string>;
  onEdit: (split: Split) => void;
  onDelete: (split: Split) => void;
}) {
  const [tab, setTab] = useState<"Outstanding" | "TreatPlan">("Outstanding");
  const [by, setBy] = useState<GroupBy>("None");
  const [filter, setFilter] = useState<Filter>(noFilter);
  const [showsFilter, setShowsFilter] = useState(false);
  const [showsAll, setShowsAll] = useState(false);
  const [order, setOrder] = useState<Order | null>(null);
  const [isHidden, setHidden] = useState(!isAllocating && lists.isOn("PaymentWindowDefaultHideSplits"));
  const hasPlanned = lists.isOn("PrePayAllowedForTpProcs");
  const change = (more: Partial<Filter>) => setFilter((now) => ({ ...now, ...more }));
  const patientText = ({ charge: { PatNum, Guarantor } }: ChargeRow) =>
    [nameOf(PatNum), Guarantor && Guarantor !== PatNum && `Guar: ${nameOf(Guarantor)}`].filter(Boolean).join(", ");
  const clinicText = (ClinicNum: number | null) => lists.clinic(ClinicNum)?.Abbr ?? "Unassigned";
  const all = sorted(tab === "Outstanding" ? outstanding(rows, { showsAll }) : planned(rows), order, (one) => ({
    Patient: patientText(one),
    Clinic: clinicText(one.charge.ClinicNum),
    Type: one.type,
  }));
  const shown = filtered(all, filter, invoices);
  const marked = shown.filter((one) => one.here !== 0);
  const [most, setMost] = useState(atOnce);
  const { groups, hidden } = firstOf(grouped(shown, by, lists, nameOf), most);
  const count = countOf(filter) + Number(attachedOnly && !isAllocating) + Number(isSuper) + Number(showsAll);
  // Where there is little room, what tells two charges apart stays, and what this payment does.
  const isNarrow = useMedia(narrow);
  const columns = (lists.hasClinics ? 12 : 11) - (isNarrow ? 3 : 0);
  const groupNames: readonly { value: GroupBy; text: string }[] = [
    { value: "None", text: "None" },
    { value: "Provider", text: "Provider" },
    ...(lists.hasClinics ? [{ value: "ClinicAndProvider", text: "Clinic and Provider" } as const] : []),
  ];
  const sum = (of: readonly Split[]) => of.reduce((all, one) => all + one.amount, 0);

  const menuOf = (own: readonly Split[]): MenuEntries =>
    own.flatMap((one) => {
      const which = own.length > 1 ? ` ${showMoney(one.amount)}` : "";
      return [
        { text: `Edit Split${which}`, onSelect: () => onEdit(one) },
        { text: `Delete Split${which}`, onSelect: () => onDelete(one), isDanger: true },
      ];
    });
  const more = (own: readonly Split[], name: string) =>
    own.length > 0 && !isLocked && !isAllocating ? (
      <MenuButton kind="subtle" icon="more" iconOnly iconAfter={undefined} entries={menuOf(own)}>
        {`More: ${name}`}
      </MenuButton>
    ) : null;

  /** How often the field of a charge or a group has begun anew. */
  const [begun, setBegun] = useState<ReadonlyMap<string, number>>(new Map());
  /** What is typed wrong in these fields goes, as something else takes its place. */
  const renew = (...keys: readonly string[]) => {
    const own = keys.filter((key) => wrong.has(key));
    if (own.length > 0)
      setBegun((now) => new Map([...now, ...own.map((key) => [key, (now.get(key) ?? 0) + 1] as const)]));
  };
  /** `beside`: the fields whose text an amount here takes the place of. */
  const amountField = (
    key: string,
    name: string,
    here: Cents,
    own: readonly ChargeRow[],
    beside: readonly string[],
  ) => (
    <Amount
      key={begun.get(key) ?? 0}
      label={`This payment, ${name}`}
      here={here}
      typed={typing?.key === key ? typing.amount : undefined}
      isWrong={wrong.has(key)}
      readOnly={isLocked}
      onChange={(amount, fault) => {
        onType(key, own, amount, fault);
        if (fault === null) renew(...beside);
      }}
      onDone={onDone}
      onReplaced={() => renew(key)}
      onEnd={() => onLeaveField(key)}
    />
  );

  const row = (one: ChargeRow, group: string) => {
    const name = [one.code, one.tooth && `tooth ${one.tooth}`, one.date].filter(Boolean).join(" ");
    const isPaid = one.here !== 0;
    return (
      <tr key={one.key} data-chosen={isPaid}>
        <td>
          <CheckField
            label={`Pay ${name}`}
            labelHidden
            checked={isPaid}
            readOnly={isLocked}
            onChange={(is) => {
              renew(one.key, group);
              onPay([one], is);
            }}
          />
        </td>
        <td>{one.date || "None"}</td>
        <td className={styles.name}>{patientText(one)}</td>
        {!isNarrow && <td>{one.provider}</td>}
        {lists.hasClinics && <td>{clinicText(one.charge.ClinicNum)}</td>}
        <td className={isNarrow && !one.code ? styles.kind : undefined}>{one.code || (isNarrow ? one.type : "")}</td>
        <td>{one.tooth}</td>
        {!isNarrow && (
          <>
            <td className={styles.kind}>{one.type}</td>
            <td className={styles.amount}>{showMoney(one.original)}</td>
          </>
        )}
        <td className={styles.amount}>{showMoney(one.open)}</td>
        <td className={styles.field}>{amountField(one.key, name, one.here, [one], [group])}</td>
        <td className={styles.more}>
          {more(
            splits.filter((split) => isOn(split, one.charge)),
            name,
          )}
        </td>
      </tr>
    );
  };
  const heading = ({ key, name, rows: own, open, here }: Group) => (
    <tr key={`group ${key}`} className={styles.group}>
      <td>
        <CheckField
          label={`Pay ${name}`}
          labelHidden
          checked={own.every((one) => one.here !== 0)}
          readOnly={isLocked}
          onChange={(is) => {
            renew(`group ${key}`, ...own.map((one) => one.key));
            onPay(own, is);
          }}
        />
      </td>
      <th scope="rowgroup" colSpan={columns - 4}>
        {name}
      </th>
      <td className={styles.amount}>{showMoney(open)}</td>
      <td className={styles.field}>
        {amountField(
          `group ${key}`,
          name,
          here,
          own,
          own.map((one) => one.key),
        )}
      </td>
      <td />
    </tr>
  );

  /** One column after the other way round, and then the oldest first again. */
  const head = (name: Column) => (
    <th
      key={name}
      scope="col"
      className={amounts.has(name) ? styles.amount : undefined}
      aria-sort={order?.by === name ? (order.isDown ? "descending" : "ascending") : undefined}
    >
      <button type="button" className={styles.sorter} onClick={() => setOrder(nextOrder(order, name))}>
        {name}
        {order?.by === name && <Icon name={order.isDown ? "down" : "up"} />}
      </button>
    </th>
  );
  const many = (
    label: string,
    things: string,
    name: "patients" | "providers" | "clinics",
    choices: [number, string][],
  ) => (
    <PickManyField
      label={label}
      none="All"
      things={things}
      values={filter[name]}
      choices={choices.map(([value, text]) => ({ value, text }))}
      onChange={(values) => change({ [name]: values })}
    />
  );
  if (isHidden)
    return (
      <Card title="Splits" isFlush actions={<Button onPress={() => setHidden(false)}>Show Splits</Button>}>
        {foot}
      </Card>
    );

  return (
    <Card
      title="Splits"
      isFlush
      actions={
        <>
          {hasPlanned && (
            <Segments
              label="Splits"
              value={tab}
              segments={[
                { value: "Outstanding", text: "Outstanding" },
                { value: "TreatPlan", text: "Treat Plan" },
              ]}
              onChange={setTab}
            />
          )}
          <MenuButton
            entries={groupNames.map(({ value, text }) => ({
              text,
              isChecked: value === by,
              onSelect: () => setBy(value),
            }))}
          >
            {`Group By: ${groupNames.find((one) => one.value === by)?.text ?? ""}`}
          </MenuButton>
          <Button pressed={showsFilter} onPress={() => setShowsFilter(!showsFilter)}>
            {count > 0 ? `Filter (${count})` : "Filter"}
          </Button>
          {!isAllocating && <Button onPress={() => setHidden(true)}>Hide Splits</Button>}
        </>
      }
    >
      {showsFilter && (
        <section className={styles.filter} aria-label="Filter">
          <Fields columns={4}>
            <DateField label="From" value={filter.from} onChange={(from, fault) => !fault && change({ from })} />
            <DateField label="To" value={filter.to} onChange={(to, fault) => !fault && change({ to })} />
            {many(
              "Patients",
              "patients",
              "patients",
              people.map((PatNum) => [PatNum, nameOf(PatNum)]),
            )}
            {many("Providers", "providers", "providers", [
              ...new Map(rows.map((one) => [one.charge.ProvNum ?? 0, one.provider || "None"])),
            ])}
            {lists.hasClinics &&
              many("Clinics", "clinics", "clinics", [
                ...new Map(rows.map((one) => [one.charge.ClinicNum ?? 0, clinicText(one.charge.ClinicNum)])),
              ])}
            <PickManyField
              label="Types"
              none="All"
              things="types"
              values={filter.types}
              choices={(Object.keys(typeNames) as (keyof typeof typeNames)[]).map((value) => ({
                value,
                text: typeNames[value],
              }))}
              onChange={(types) => change({ types })}
            />
            <PickField
              label="Invoice"
              none="All"
              canBeNone
              value={filter.StatementNum || null}
              choices={invoicesFor(invoices, rows, filter.StatementNum).map((one) => ({
                value: one.StatementNum,
                text: `${date(one.DateSent) || "No date"}, #${one.StatementNum}, ${currency(cents(one.Total))}`,
              }))}
              onChange={(StatementNum) => change({ StatementNum: StatementNum ?? 0 })}
            />
            <TextField label="Code" value={filter.codes} onChange={(codes) => change({ codes })} />
            <MoneyField
              label="AmtEnd from"
              value={filter.least}
              onChange={(least, fault) => !fault && change({ least })}
            />
            <MoneyField label="AmtEnd to" value={filter.most} onChange={(most, fault) => !fault && change({ most })} />
          </Fields>
          <div className={styles.tools}>
            <CheckField label="Show All Charges" checked={showsAll} onChange={setShowsAll} />
            <CheckField
              label="Only what this payment is on"
              checked={filter.isOwn}
              onChange={(isOwn) => change({ isOwn })}
            />
            {!isAllocating && (
              <CheckField label="Only allocated credits" checked={attachedOnly} onChange={onAttachedOnly} />
            )}
            {onSuper && <CheckField label="Show Super Family Charges" checked={isSuper} onChange={onSuper} />}
            <Button kind="subtle" onPress={() => setFilter(noFilter)}>
              Clear
            </Button>
          </div>
        </section>
      )}
      {tab === "TreatPlan" && (
        <p className={styles.above}>
          Treatment Planned Procedures will not be reflected in the total for this account.
        </p>
      )}
      <div className={styles.scroll}>
        <table className={styles.list}>
          <caption className="only-read">
            {tab === "Outstanding" ? "Outstanding charges" : "Treatment planned procedures"}
          </caption>
          <thead>
            <tr>
              <th scope="col">
                <span className="only-read">Pay</span>
              </th>
              {(
                [
                  "Date",
                  "Patient",
                  ...(isNarrow ? [] : (["Prov"] as const)),
                  ...(lists.hasClinics ? (["Clinic"] as const) : []),
                  "Code",
                  "Tth",
                  ...(isNarrow ? [] : (["Type", "AmtOrig"] as const)),
                  "AmtEnd",
                  "This payment",
                ] as const
              ).map(head)}
              <th scope="col">
                <span className="only-read">More</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && (
              <tr>
                <td colSpan={columns} className={styles.none}>
                  {count > 0
                    ? "Nothing with this filter."
                    : tab === "Outstanding"
                      ? "Nothing is owed."
                      : "No planned procedures."}
                </td>
              </tr>
            )}
            {groups.map((group) => (
              <Fragment key={group.key}>
                {by !== "None" && heading(group)}
                {group.shown.map((one) => row(one, `group ${group.key}`))}
              </Fragment>
            ))}
            {hidden.length > 0 && (
              <tr>
                <td colSpan={columns} className={styles.rest}>
                  <span>{`${hidden.length.toLocaleString("en-US")} later ones with ${showMoney(hidden.reduce((all, one) => all + one.open, 0))} are not shown. The total has them.`}</span>
                  <Button
                    onPress={() => setMost(most + atOnce)}
                  >{`Show ${Math.min(atOnce, hidden.length)} more`}</Button>
                  {hidden.length > atOnce && (
                    <Button onPress={() => setMost(Number.POSITIVE_INFINITY)}>Show all</Button>
                  )}
                </td>
              </tr>
            )}
            {free.map((one) => {
              const name = one.UnearnedType ? lists.defName(one.UnearnedType) || "Unearned" : "Unallocated";
              return (
                <tr key={one.key} data-chosen="true">
                  <td />
                  <td />
                  <td>{nameOf(one.PatNum)}</td>
                  {!isNarrow && <td>{lists.provider(one.ProvNum)}</td>}
                  {lists.hasClinics && <td>{lists.clinic(one.ClinicNum)?.Abbr ?? "Unassigned"}</td>}
                  <td colSpan={isNarrow ? 3 : 5}>
                    {one.UnearnedType ? `Unearned (${name})` : <strong className={styles.bad}>{name}</strong>}
                    {one.PayPlanNum !== 0 && ", on a payment plan"}
                    {!isInFamily(one.PatNum) && " (split to another family)"}
                  </td>
                  <td className={styles.amount}>{showMoney(one.amount)}</td>
                  <td className={styles.more}>{more([one], name)}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            {marked.length > 0 && marked.length < shown.length && (
              <tr>
                <td />
                <th scope="row" colSpan={columns - 4}>
                  {`Marked (${marked.length})`}
                </th>
                <td className={styles.amount}>{showMoney(marked.reduce((all, one) => all + one.open, 0))}</td>
                <td className={styles.amount}>{showMoney(marked.reduce((all, one) => all + one.here, 0))}</td>
                <td />
              </tr>
            )}
            <tr>
              <td />
              <th scope="row" colSpan={columns - 4}>
                Total
              </th>
              <td className={styles.amount}>{showMoney(shown.reduce((all, one) => all + one.open, 0))}</td>
              <td className={styles.amount}>{showMoney(sum(splits))}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
      {foot}
    </Card>
  );
}
