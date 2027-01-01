// SPDX-License-Identifier: AGPL-3.0-or-later
// Splits: what is owed, and beside each charge what this payment takes of it. A check mark pays it, an amount pays a part. Below stand the splits
// that are on no charge.
import { Fragment, type ReactNode, useState } from "react";
import { narrow, useMedia } from "../../../app/useMedia";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { DateField } from "../../../ui/DateField";
import { CheckField, Fields, TextField } from "../../../ui/Field";
import { MenuButton, type MenuEntries } from "../../../ui/Menu";
import { MoneyField } from "../../../ui/MoneyField";
import { type Cents, showMoney } from "../../../ui/money";
import { PickField } from "../../../ui/PickField";
import { Segments } from "../../../ui/Segments";
import type { Lists } from "../lists";
import styles from "./Payment.module.css";
import { atOnce, countOf, type Filter, filtered, firstOf, type Group, type GroupBy, grouped, noFilter } from "./rows";
import { type ChargeRow, isOn, outstanding, planned, type Split } from "./splits";

const typeNames = {
  Procedure: "Procedure",
  Adjustment: "Adjustment",
  PayPlanCharge: "Payment Plan",
  PaySplit: "Split",
};

export function SplitList({
  rows,
  free,
  splits,
  lists,
  people,
  nameOf,
  foot,
  isLocked,
  isAllocating,
  attachedOnly,
  onAttachedOnly,
  isSuper,
  onSuper,
  onPay,
  onAmount,
  onEdit,
  onDelete,
}: {
  rows: readonly ChargeRow[];
  /** On no charge that stands here. */
  free: readonly Split[];
  splits: readonly Split[];
  lists: Lists;
  people: readonly number[];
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
  onAmount: (row: ChargeRow, amount: Cents, fault: string | null) => void;
  onEdit: (split: Split) => void;
  onDelete: (split: Split) => void;
}) {
  const [tab, setTab] = useState<"Outstanding" | "TreatPlan">("Outstanding");
  const [by, setBy] = useState<GroupBy>("None");
  const [filter, setFilter] = useState<Filter>(noFilter);
  const [showsFilter, setShowsFilter] = useState(false);
  const change = (more: Partial<Filter>) => setFilter((now) => ({ ...now, ...more }));
  const shown = filtered(tab === "Outstanding" ? outstanding(rows) : planned(rows), filter);
  const [most, setMost] = useState(atOnce);
  const { groups, hidden } = firstOf(grouped(shown, by, lists, nameOf), most);
  const count = countOf(filter) + Number(attachedOnly && !isAllocating) + Number(isSuper);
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

  const row = (one: ChargeRow) => {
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
            onChange={(is) => onPay([one], is)}
          />
        </td>
        <td>{one.date || "None"}</td>
        <td>{nameOf(one.PatNum)}</td>
        {!isNarrow && <td>{one.provider}</td>}
        {lists.hasClinics && <td>{lists.clinic(one.charge.ClinicNum)?.Abbr ?? "Unassigned"}</td>}
        <td>{one.code || (isNarrow ? typeNames[one.charge.Type] : "")}</td>
        <td>{one.tooth}</td>
        {!isNarrow && (
          <>
            <td>{typeNames[one.charge.Type]}</td>
            <td className={styles.amount}>{showMoney(one.original)}</td>
          </>
        )}
        <td className={styles.amount}>{showMoney(one.open)}</td>
        <td className={styles.field}>
          <MoneyField
            label={`This payment, ${name}`}
            labelHidden
            value={one.here === 0 ? null : one.here}
            readOnly={isLocked}
            onChange={(amount, fault) => onAmount(one, amount ?? 0, fault)}
          />
        </td>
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
          onChange={(is) => onPay(own, is)}
        />
      </td>
      <th scope="rowgroup" colSpan={columns - 4}>
        {name}
      </th>
      <td className={styles.amount}>{showMoney(open)}</td>
      <td className={styles.amount}>{showMoney(here)}</td>
      <td />
    </tr>
  );

  return (
    <Card
      title="Splits"
      isFlush
      actions={
        <>
          <Segments
            label="Splits"
            value={tab}
            segments={[
              { value: "Outstanding", text: "Outstanding" },
              { value: "TreatPlan", text: "Treat Plan" },
            ]}
            onChange={setTab}
          />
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
        </>
      }
    >
      {showsFilter && (
        <section className={styles.filter} aria-label="Filter">
          <Fields columns={4}>
            <DateField label="From" value={filter.from} onChange={(from, fault) => !fault && change({ from })} />
            <DateField label="To" value={filter.to} onChange={(to, fault) => !fault && change({ to })} />
            <PickField
              label="Patient"
              none="All"
              canBeNone
              value={filter.PatNum || null}
              choices={people.map((PatNum) => ({ value: PatNum, text: nameOf(PatNum) }))}
              onChange={(PatNum) => change({ PatNum: PatNum ?? 0 })}
            />
            <PickField
              label="Provider"
              none="All"
              canBeNone
              value={filter.ProvNum || null}
              choices={[...new Map(rows.map((one) => [one.charge.ProvNum ?? 0, one.provider]))]
                .filter(([ProvNum]) => ProvNum)
                .map(([value, text]) => ({ value, text }))}
              onChange={(ProvNum) => change({ ProvNum: ProvNum ?? 0 })}
            />
            {lists.hasClinics && (
              <PickField
                label="Clinic"
                none="All"
                canBeNone
                value={filter.ClinicNum || null}
                choices={lists
                  .all("Clinics")
                  .filter((one) => !one.IsHidden)
                  .map((one) => ({ value: one.ClinicNum, text: one.Abbr }))}
                onChange={(ClinicNum) => change({ ClinicNum: ClinicNum ?? 0 })}
              />
            )}
            <TextField label="Code" value={filter.codes} onChange={(codes) => change({ codes })} />
            <MoneyField
              label="AmtEnd from"
              value={filter.least}
              onChange={(least, fault) => !fault && change({ least })}
            />
            <MoneyField label="AmtEnd to" value={filter.most} onChange={(most, fault) => !fault && change({ most })} />
          </Fields>
          <div className={styles.tools}>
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
              {[
                "Date",
                "Patient",
                ...(isNarrow ? [] : ["Prov"]),
                ...(lists.hasClinics ? ["Clinic"] : []),
                "Code",
                "Tth",
                ...(isNarrow ? [] : ["Type"]),
              ].map((head) => (
                <th key={head} scope="col">
                  {head}
                </th>
              ))}
              {[...(isNarrow ? [] : ["AmtOrig"]), "AmtEnd", "This payment"].map((head) => (
                <th key={head} scope="col" className={styles.amount}>
                  {head}
                </th>
              ))}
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
                {group.shown.map(row)}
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
                  <td colSpan={isNarrow ? 3 : 5}>{one.UnearnedType ? `Unearned (${name})` : name}</td>
                  <td className={styles.amount}>{showMoney(one.amount)}</td>
                  <td className={styles.more}>{more([one], name)}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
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
