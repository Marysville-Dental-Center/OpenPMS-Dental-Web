// SPDX-License-Identifier: AGPL-3.0-or-later
// View Tx Credits: how much of which procedure a patient plan with a fixed schedule is for, and what is left of each. It is stored with the plan.
import { Fragment, useMemo, useState } from "react";
import type { Schemas } from "../../../api/types";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { narrow, useMedia } from "../../../app/useMedia";
import { type Blocked, Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import type { Day } from "../../../ui/dates";
import { CheckField } from "../../../ui/Field";
import { MenuButton } from "../../../ui/Menu";
import { type Cents, showMoney } from "../../../ui/money";
import { Loading } from "../../../ui/States";
import type { Lists } from "../lists";
import styles from "../payments/Payment.module.css";
import { date } from "../words";
import { CreditPanel } from "./CreditPanel";
import {
  type Credit,
  creditFor,
  creditsForAll,
  freeCredit,
  lockedText,
  totalTx,
  type WorkRow,
  workRows,
} from "./credits";
import type { PlanWindow } from "./usePlanWindow";

const withoutRest = ({ left: _, ...credit }: WorkRow["credits"][number]): Credit => credit;
const onOther = "This procedure is already linked to a payment plan.";

export function TxCredits({
  window,
  charges,
  credits,
  lists,
  today,
  locked,
  blocked,
  onChange,
}: {
  window: PlanWindow;
  /** What is left of the patient's procedures; undefined while it is read. */
  charges: readonly Schemas["AccountCharge"][] | undefined;
  credits: readonly Credit[];
  lists: Lists;
  today: Day;
  /** The last day that is closed (`lockedUntil`). */
  locked: Day | null;
  blocked: Blocked;
  onChange: (act: (credits: readonly Credit[]) => readonly Credit[]) => void;
}) {
  const panel = useSidePanel();
  const tell = useTell();
  const [isAttachedOnly, setAttachedOnly] = useState(false);
  const [isImplicit, setImplicit] = useState(false);
  const [chosen, setChosen] = useState<ReadonlySet<number>>(new Set());
  const isNarrow = useMedia(narrow);
  const rows = useMemo(
    () => workRows(window, charges ?? [], credits, lists, { isImplicit, isAttachedOnly }),
    [window, charges, credits, lists, isImplicit, isAttachedOnly],
  );
  const ticked = rows.filter((one) => chosen.has(one.ProcNum));
  const isOff = Boolean(blocked.needs || blocked.why);

  const open = (credit: Credit, about: string, isPlanned: boolean) =>
    void panel.open(
      <CreditPanel
        credit={credit}
        about={about}
        isPlanned={isPlanned}
        lists={lists}
        locked={locked}
        onDone={(next) =>
          onChange((now) =>
            now.some((one) => one.num === next.num)
              ? now.map((one) => (one.num === next.num ? next : one))
              : [...now, next],
          )
        }
        onClose={panel.close}
      />,
      { name: `credit ${credit.num}`, keepsPage: true },
    );
  const addAll = () => {
    const closed = ticked.some((one) => !one.isPlanned) ? lockedText(today, locked) : undefined;
    if (closed) return tell({ kind: "danger", text: closed });
    const { credits: next, skipped } = creditsForAll(ticked, credits, today);
    onChange(() => next);
    setChosen(new Set());
    if (skipped > 0)
      tell({
        kind: "info",
        text: "Credits were not made for some procedures because they were linked to one or more payment plans.",
      });
  };
  const money = (amount: Cents | null) => <td className={styles.amount}>{amount === null ? "" : showMoney(amount)}</td>;
  const columns = isNarrow ? 8 : 10;
  const head = (row: WorkRow) => (
    <tr className={styles.group}>
      <td>
        {row.ProcNum !== 0 && row.before !== null && (
          <CheckField
            label={`Choose ${row.text} ${row.date}`}
            labelHidden
            checked={chosen.has(row.ProcNum)}
            readOnly={isOff}
            onChange={(is) =>
              setChosen((now) => {
                const next = new Set(now);
                if (is) next.add(row.ProcNum);
                else next.delete(row.ProcNum);
                return next;
              })
            }
          />
        )}
      </td>
      <th scope="rowgroup">{row.date || "No date"}</th>
      {!isNarrow && <td>{row.provider}</td>}
      <td>{row.isPlanned ? "Treatment Planned" : row.ProcNum !== 0 && "Completed"}</td>
      <td className={styles.name}>{row.text}</td>
      {!isNarrow && money(row.fee)}
      {money(row.before)}
      <td />
      <td />
      <td className={styles.more}>
        {row.ProcNum !== 0 && (
          <Button
            icon="add"
            iconOnly
            {...(isOff ? blocked : row.isOnDynamic && { why: onOther })}
            onPress={() => open(creditFor(row, credits, today), row.text, row.isPlanned)}
          >
            {`Add a credit: ${row.text} ${row.date}`}
          </Button>
        )}
      </td>
    </tr>
  );
  const line = (row: WorkRow, credit: WorkRow["credits"][number]) => {
    const name = `${showMoney(credit.amount)} ${row.text || "Unattached"}`;
    const closed = lockedText(credit.day, locked);
    const held = isOff ? blocked : closed ? { why: closed } : {};
    return (
      <tr key={credit.num}>
        <td />
        <td>{credit.day ? date(credit.day) : "None"}</td>
        {!isNarrow && <td />}
        <td>Credit</td>
        <td className={styles.name}>{credit.Note}</td>
        {!isNarrow && <td />}
        <td />
        {money(credit.amount)}
        {money(credit.left)}
        <td className={styles.more}>
          <MenuButton
            icon="more"
            iconOnly
            entries={[
              {
                text: "Edit Credit",
                onSelect: () => open(withoutRest(credit), row.text || "Unattached", row.isPlanned),
                ...held,
              },
              {
                text: "Delete Credit",
                isDanger: true,
                onSelect: () => onChange((now) => now.filter((one) => one.num !== credit.num)),
                ...held,
              },
            ]}
          >
            {`More: ${name}`}
          </MenuButton>
        </td>
      </tr>
    );
  };
  return (
    <Card
      title="Tx Credits"
      isFlush
      actions={
        <>
          <Button
            {...(isOff ? blocked : ticked.length === 0 && { why: "Choose the procedures first." })}
            onPress={addAll}
          >
            Add for what is left
          </Button>
          <Button icon="add" {...blocked} onPress={() => open(freeCredit(credits, today), "Unattached", false)}>
            Add Unattached
          </Button>
        </>
      }
    >
      <div className={styles.above}>
        <div className={styles.tools}>
          <CheckField label="Hide Unattached Procedures" checked={isAttachedOnly} onChange={setAttachedOnly} />
          <CheckField
            label="Show procedures that have not been explicitly paid off"
            checked={isImplicit}
            onChange={setImplicit}
          />
        </div>
      </div>
      <div className={styles.scroll}>
        <table className={styles.list} aria-label="Tx Credits">
          <thead>
            <tr>
              <th scope="col">
                <span className="only-read">Choose</span>
              </th>
              {["Date", ...(isNarrow ? [] : ["Prov"]), "Status", "Description"].map((one) => (
                <th key={one} scope="col">
                  {one}
                </th>
              ))}
              {[...(isNarrow ? [] : ["Fee"]), "Rem Before", "Amount", "Rem After"].map((one) => (
                <th key={one} scope="col" className={styles.amount}>
                  {one}
                </th>
              ))}
              <th scope="col">
                <span className="only-read">More</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <Fragment key={row.ProcNum}>
                {head(row)}
                {row.credits.map((credit) => line(row, credit))}
              </Fragment>
            ))}
            {rows.length === 0 && charges && (
              <tr>
                <td className={styles.none} colSpan={columns}>
                  Nothing of this patient is open, and the plan is for no procedure.
                </td>
              </tr>
            )}
          </tbody>
          <tfoot>
            <tr>
              <td />
              <th scope="row" colSpan={columns - 4}>
                Total Tx Amt
              </th>
              {money(totalTx(credits))}
              <td />
              <td />
            </tr>
          </tfoot>
        </table>
        {!charges && <Loading />}
      </div>
    </Card>
  );
}
