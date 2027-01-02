// SPDX-License-Identifier: AGPL-3.0-or-later
// What the payer pays on one claim goes on the account: the payer's words above, the rows to enter below, and their sums that must be equal.
import { type KeyboardEvent, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Inside } from "../../../app/Inside";
import { useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSidePanel, useUnsaved } from "../../../app/panel";
import { nameOf } from "../../../app/patient";
import { isCancelled, useSaveAsking } from "../../../app/questions";
import { questionOf, type Saved, useSave } from "../../../app/saving";
import { toothShown } from "../../../app/teeth";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { shortDate, useToday } from "../../../ui/dates";
import { CheckField, ChoiceField, TextField } from "../../../ui/Field";
import { Status } from "../../../ui/Mark";
import { MenuButton } from "../../../ui/Menu";
import { showMoney, toCents } from "../../../ui/money";
import { Panel } from "../../../ui/Panel";
import { Empty } from "../../../ui/States";
import styles from "../Billing.module.css";
import type { Words } from "../lists";
import { wordsFor } from "../parts";
import tables from "../Tables.module.css";
import { type Already, alreadyText, enteredFromThis } from "./already";
import { amountText, sumOf } from "./amounts";
import { takesSame } from "./before";
import { EraClaimDetails, Table } from "./EraClaimDetails";
import * as entry from "./entry";
import { codeText, type EraClaim, type EraProcedure } from "./era";
import lines from "./Lines.module.css";

export type Given = Record<string, string>;
const longestRemark = 255;
const heads: Record<entry.AmountColumn, string> = {
  deduct: "Deduct",
  allowed: "Allowed",
  insPay: "Ins Pay",
  writeOff: "Writeoff",
};
type Extra = "tracking" | "remarks";

export interface Entering {
  EtransNum: number;
  claim: EraClaim;
  /** All of the ERA. */
  claims: readonly EraClaim[];
  ClaimNum: number;
  preview: entry.Preview;
  /** What insurance has paid on the claim before. */
  already: Already | null;
  /** What was answered before the rows came. The same question isn't asked twice. */
  given: Given;
  /** Whether the server may offer "same payment": as it was told before the rows came. */
  mayBeSame: boolean;
  /** Why no procedure can go on a claim of its own: when the rows came, and as the claim is now. */
  noSplit: string | null;
  whyNoSplitNow: () => Promise<string | null>;
  words: Words;
  /** Who comes next, in a word at the foot. */
  next: string | undefined;
  onSaved: () => void;
  /** The claim has fewer procedures now. */
  onSplit: () => void;
}

export function EnterPayment(props: Entering) {
  const { EtransNum, claim, claims, ClaimNum, preview, words, next, mayBeSame } = props;
  const { open, close } = useSidePanel();
  const ask = useAsk();
  const tell = useTell();
  const today = useToday();
  const window = useMemo(() => entry.windowOf(preview, claims, claim), [preview, claims, claim]);
  const [rows, setRows] = useState(() => entry.rowsOf(preview));
  const [isChanged, setChanged] = useState(false);
  const [withWriteOffs, setWithWriteOffs] = useState(() => entry.writeOffsAtFirst(preview));
  const [focused, setFocused] = useState<string | null>(null);
  const [isSplitting, setSplitting] = useState(false);
  const [noSplit, setNoSplit] = useState(props.noSplit);
  const [isLooking, setLooking] = useState(false);
  const [extras, setExtras] = useState<readonly Extra[]>([]);
  const [hasDetails, setDetails] = useState(false);
  const [fault, setFault] = useState<entry.Fault | null>(null);
  const [wrong, setWrong] = useState<string | null>(null);
  useUnsaved(isChanged);
  // The next claim opens once this panel is gone, and with it what counted as unsaved.
  const isSaved = useRef(false);
  const onSaved = useRef(props.onSaved);
  onSaved.current = props.onSaved;
  useEffect(
    () => () => {
      if (isSaved.current) onSaved.current();
    },
    [],
  );
  const receive = useSave("receiveEraClaim");
  const split = useSave("splitEraClaim");
  const sendAnswered = useAnswered(props.given);
  const isSaving = receive.isSaving || split.isSaving;
  const which = { ClpSegmentIndex: claim.ClpSegmentIndex, ClaimNum };

  const change = (next: readonly entry.Row[] | ((now: readonly entry.Row[]) => entry.Row[])) => {
    setRows(typeof next === "function" ? next : [...next]);
    setChanged(true);
    setFault(null);
    setWrong(null);
  };
  /** Before anything is done with what was typed. */
  const isFine = (): boolean => {
    const found = entry.faultOf(rows, window, longestRemark);
    setFault(found);
    setWrong(found?.text ?? null);
    return found === null;
  };
  const save = async () => {
    const marked = entry.stillMarked(rows);
    if (marked) setWrong(marked);
    if (marked || !isFine()) return false;
    const saved = await sendAnswered((answers) =>
      receive.save({
        Path: { EtransNum },
        Body: { ...takesSame(mayBeSame), ...entry.receiveBody(rows, window, which, withWriteOffs, answers) },
      }),
    );
    if (!saved.ok) {
      if (!isCancelled(saved.error)) setWrong(wordsFor(saved.error));
      return false;
    }
    setChanged(false);
    tell({
      kind: "done",
      text: rows.length > 0 ? "The payment is entered." : "The payment on the claim is this ERA's now.",
    });
    isSaved.current = true;
    close();
    return true;
  };
  /** The rows when the splitting began. */
  const beforeSplit = useRef<readonly entry.Row[]>([]);
  const putBack = (some: readonly entry.Row[]) =>
    entry.notSplit(some, beforeSplit.current, entry.withWriteOffs(entry.rowsOf(preview), withWriteOffs));
  const endSplitting = () => {
    setRows(putBack);
    setSplitting(false);
  };
  /** Somebody may have received the claim since the rows came. */
  const maySplit = async (): Promise<boolean> => {
    setLooking(true);
    try {
      const why = await props.whyNoSplitNow();
      setNoSplit(why);
      setWrong(why);
      if (why) endSplitting();
      return why === null;
    } catch (error) {
      setWrong(wordsFor(error));
      return false;
    } finally {
      setLooking(false);
    }
  };
  const splitOff = async () => {
    const why = entry.splitOff(rows);
    if (why || !isFine()) return why && setWrong(why);
    if (!(await maySplit())) return;
    const saved = await sendAnswered((answers) =>
      split.save({
        Path: { EtransNum },
        Body: { ...takesSame(mayBeSame), ...entry.splitBody(rows, window, which, answers) },
      }),
    );
    if (!saved.ok) {
      const { error } = saved;
      if (isCancelled(error)) return;
      // The API set them back to what the claim is, and split nothing.
      if ((error as { code?: string }).code === "claimprocs_changed") setRows(entry.backToPreauth(rows));
      return setWrong(wordsFor(error));
    }
    setRows(entry.afterSplit(rows));
    setSplitting(false);
    props.onSplit();
    tell({ kind: "done", text: "Done. The procedures are on a claim of their own." });
  };
  const deductible = () => {
    if (!isFine()) return;
    const moved = entry.withDeductibleOn(rows, focused);
    if ("refused" in moved) setWrong(moved.refused);
    else change(moved.rows);
  };
  /** What is typed has to be amounts first: the form goes on from them. */
  const openRow = (row: entry.Row) => {
    if (!isFine()) return;
    const key = entry.keyOf(row);
    void open(
      (closeIt) => (
        <Inside
          id="claim-procedure-of-payment"
          ClaimNum={ClaimNum}
          row={entry.toEdit(row, window, today)}
          isNew={row.of.IsNew ?? row.of.ClaimProcNum === 0}
          writeOffWhy={withWriteOffs ? undefined : entry.writeOffsLeftOut}
          onBack={(changes, before) =>
            change((now) => now.map((one) => (entry.keyOf(one) === key ? entry.edited(one, changes, before) : one)))
          }
          onDelete={() => change((now) => entry.without(now, key))}
          onClose={closeIt}
        />
      ),
      { name: `payment row ${key}`, comesBack: true, keepsPage: true },
    );
  };
  const whyNoWriteOff = entry.writeOffsOff(preview, withWriteOffs);
  const writeOff = async () => {
    const isSure = await ask({ title: "Write-off", text: entry.writeOffQuestion, yes: "Write off" });
    if (isSure && isFine()) change(entry.withUnpaidWrittenOff(rows));
  };
  const notice = entry.notice(rows, window);
  const isRest = entry.isRest(preview);
  const isNothing = isRest && rows.length === 0;
  // Where only the rest is entered, each row says what is there already.
  const before = isRest
    ? null
    : alreadyText(props.already, entry.addedBy(rows), sumOf(window.claims, "Paid"), enteredFromThis in props.given);
  const patient = preview.Patient ? nameOf(preview.Patient) : "";
  const toggle = (extra: Extra) =>
    setExtras(extras.includes(extra) ? extras.filter((one) => one !== extra) : [...extras, extra]);
  return (
    <Panel
      title={[patient, preview.DateService && `claim of ${shortDate(preview.DateService)}`].filter(Boolean).join(", ")}
      about={
        isRest
          ? "What the payer wrote stands above, what is missing of it below. What is on the claim already stays as it is."
          : "What the payer wrote stands above, what goes on the account below. The sums must be equal."
      }
      isWide
      onClose={close}
      onSave={save}
      isSaving={isSaving}
      isUnsaved={isChanged}
      message={
        wrong && (
          <Bar kind="danger" onClose={() => setWrong(null)}>
            {wrong}
          </Bar>
        )
      }
      buttons={next && <span className={styles.quiet}>{`Next: ${next}`}</span>}
    >
      <div className={styles.stack}>
        {hasDetails && <EraClaimDetails claim={claim} />}
        <Breakdown
          claims={window.claims}
          isSupplemental={preview.IsSupplemental}
          marked={rows.find((row) => entry.keyOf(row) === focused)}
          actions={
            <Button kind="subtle" pressed={hasDetails} onPress={() => setDetails(!hasDetails)}>
              EOB Claim Details
            </Button>
          }
        />
        {before && <Bar kind="warning">{before}</Bar>}
        {notice.length > 0 && (
          <Bar kind="warning">
            <ul className={styles.lines}>
              {notice.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </Bar>
        )}
        <Card
          title={isRest ? "Enter what is missing" : "Enter Payments"}
          level={3}
          isFlush
          actions={
            <MenuButton
              kind="subtle"
              entries={[
                {
                  text: "Pay Tracking",
                  isChecked: extras.includes("tracking"),
                  onSelect: () => toggle("tracking"),
                  ...(!words.isOn("ClaimEditShowPayTracking") && { why: "It is off in Setup." }),
                },
                { text: "Remarks", isChecked: extras.includes("remarks"), onSelect: () => toggle("remarks") },
              ]}
            >
              Columns
            </MenuButton>
          }
        >
          {isNothing ? (
            <Empty title="Nothing is missing">
              <p>Save notes that the payment on the claim is from this ERA. No amount changes.</p>
            </Empty>
          ) : (
            <EntryTable
              rows={rows}
              window={window}
              words={words}
              isSplitting={isSplitting}
              extras={extras}
              fault={fault}
              isWriteOffOpen={whyNoWriteOff === null}
              onFocus={setFocused}
              onOpen={openRow}
              onChange={(key, more) =>
                change(
                  rows.flatMap((row) =>
                    entry.keyOf(row) !== key ? row : more.split === false ? putBack([row]) : { ...row, ...more },
                  ),
                )
              }
            />
          )}
        </Card>
        {isNothing ? null : isSplitting ? (
          <div className={styles.row}>
            <Button kind="primary" busy={isSaving || isLooking} onPress={() => void splitOff()}>
              Put the marked ones on a claim of their own
            </Button>
            <Button
              onPress={() => {
                endSplitting();
                setWrong(null);
              }}
            >
              Cancel
            </Button>
          </div>
        ) : (
          <div className={styles.row}>
            <Button onPress={deductible}>Deductible</Button>
            <Button onPress={() => void writeOff()} why={whyNoWriteOff ?? undefined}>
              Write-off
            </Button>
            <Button
              busy={isLooking}
              onPress={async () => {
                if (!(await maySplit())) return;
                beforeSplit.current = rows;
                setSplitting(true);
              }}
              why={noSplit ?? undefined}
            >
              Split Claim
            </Button>
          </div>
        )}
        {preview.CanLeaveOutWriteOffs && !isNothing && (
          <CheckField
            label="Include Write-offs for Category Percentage and Medicaid/Flat CoPay plans"
            checked={withWriteOffs}
            onChange={(isOn) => {
              if (!isFine()) return;
              setWithWriteOffs(isOn);
              change(entry.withWriteOffs(rows, isOn));
            }}
          />
        )}
      </div>
    </Panel>
  );
}

/** What was answered before the rows came is given again when the same is asked at the save. */
function useAnswered(given: Given) {
  const saveAsking = useSaveAsking();
  return async <N extends "receiveEraClaim" | "splitEraClaim">(
    send: (answers: Given) => Promise<Saved<N>>,
  ): Promise<Saved<N>> => {
    const { saved } = await saveAsking<N, string>(async (answers) => {
      const known: Given = {};
      for (;;) {
        const saved = await send({ ...known, ...answers });
        const code = saved.ok ? undefined : questionOf(saved.error)?.code;
        const before = code && !(code in known) && !(code in answers) ? given[code] : undefined;
        if (!code || before === undefined) return saved;
        known[code] = before;
      }
    });
    return saved;
  };
}

/** The payer's procedures, and those that stand in the row where one types. */
function Breakdown({
  claims,
  isSupplemental,
  marked,
  actions,
}: {
  claims: readonly EraClaim[];
  isSupplemental: boolean;
  marked: entry.Row | undefined;
  actions: ReactNode;
}) {
  const { lists } = useLists("ProcedureCodes");
  const nameOfCode = (code: string) => lists?.ProcedureCodes.find(({ ProcCode }) => ProcCode === code)?.AbbrDesc ?? "";
  const totals = entry.eraTotals({
    preview: { IsSupplemental: isSupplemental, Rows: [] },
    claims,
    isSplit: claims.length > 1,
  });
  const inRow = (claim: EraClaim, { SegmentIndex }: EraProcedure) =>
    marked !== undefined &&
    entry
      .linesIn(marked)
      .some((line) => line.ClpSegmentIndex === claim.ClpSegmentIndex && line.SegmentIndex === SegmentIndex);
  const pay = (claim: EraClaim, one: EraProcedure) => amountText(one, claim.IsPreauth ? "PreauthEstimate" : "Paid");
  const reasons = ({ Adjustments, Remarks }: EraProcedure) =>
    [...Adjustments.flatMap(({ Reason }) => (Reason ? [codeText(Reason)] : [])), ...Remarks.map(codeText)].join("; ");
  return (
    <Card title="EOB Procedure Breakdown" level={3} isFlush actions={actions}>
      <Table
        label="What the payer wrote"
        heads={[
          { text: "Procedure", at: "first" },
          { text: "Description", at: "long" },
          { text: "Fee Billed", isAmount: true, at: "fee" },
          { text: "Deduct", isAmount: true, at: "deduct" },
          { text: "Allowed", isAmount: true, at: "allowed" },
          { text: "Ins Pay", isAmount: true, at: "insPay" },
          { text: "Reason, Remarks", at: "below" },
        ]}
        rows={claims.flatMap((claim) =>
          claim.Procedures.map((one) => ({
            key: `${claim.ClpSegmentIndex} ${one.SegmentIndex}`,
            isMarked: inRow(claim, one),
            cells: [
              one.CodeAdjudicated || one.CodeBilled,
              nameOfCode(one.CodeAdjudicated || one.CodeBilled),
              isSupplemental ? showMoney(0) : amountText(one, "Fee"),
              amountText(one, "Deductible"),
              amountText(one, "Allowed"),
              pay(claim, one),
              reasons(one),
            ],
          })),
        )}
        foot={[
          "EOB Totals",
          "",
          showMoney(totals.fee),
          showMoney(totals.deduct),
          showMoney(totals.allowed),
          showMoney(totals.insPay),
          "",
        ]}
      />
    </Card>
  );
}

const names = { fee: "fee", deduct: "deductible", allowed: "allowed", insPay: "payment" } as const;

function EntryTable({
  rows,
  window,
  words,
  isSplitting,
  extras,
  fault,
  isWriteOffOpen,
  onFocus,
  onOpen,
  onChange,
}: {
  rows: readonly entry.Row[];
  window: entry.Window;
  words: Words;
  isSplitting: boolean;
  extras: readonly Extra[];
  fault: entry.Fault | null;
  isWriteOffOpen: boolean;
  onFocus: (key: string) => void;
  onOpen: (row: entry.Row) => void;
  onChange: (key: string, more: Partial<entry.Row>) => void;
}) {
  const { lists } = useLists("ProcedureCodes");
  const table = useRef<HTMLTableElement>(null);
  const start = useRef(entry.startOf(rows, window));
  // Typing begins at once, where most is typed.
  useEffect(() => {
    if (!start.current) return;
    const { row, column } = start.current;
    const cell = table.current?.querySelectorAll(`[data-column="${column}"]`)[row];
    cell?.querySelector("input")?.select();
    cell?.querySelector("input")?.focus();
  }, []);
  const totals = entry.totalsOf(rows, window);
  const unequal = entry.unequalOf(rows, window);
  const isRest = entry.isRest(window.preview);
  const isEstimate = rows.some(entry.isPreauth);
  // Shown only where it says something: mostly all are of the claim's day, which stands above.
  const hasDates = rows.some((row) => entry.dayOf(row) && entry.dayOf(row) !== window.preview.DateService);
  // More columns than a line has room for, at any width.
  const isLong = hasDates || isSplitting || extras.length > 0;
  // The same for the tooth. What is missing of a payment has no fee of its own.
  const hasTeeth = rows.some(({ of }) => of.ToothNum);
  const before = (hasTeeth ? 1 : 0) + (hasDates ? 1 : 0) + (isSplitting ? 1 : 0);
  const codeOf = ({ of }: entry.Row) => lists?.ProcedureCodes.find(({ CodeNum }) => CodeNum === of.CodeNum);
  const trackings = [
    { value: 0, text: "None" },
    ...words.defs("ClaimPaymentTracking").map(({ num, name }) => ({ value: num, text: name })),
  ];
  return (
    <div className={isLong ? lines.narrow : undefined}>
      <div className={`${tables.table} ${lines.lines}`}>
        <table ref={table}>
          <thead>
            <tr>
              {isSplitting && (
                <th scope="col" data-at="split">
                  Split
                </th>
              )}
              {hasDates && (
                <th scope="col" data-at="date">
                  Date
                </th>
              )}
              <th scope="col" data-at="provider">
                Prov
              </th>
              <th scope="col" data-at="code">
                Code
              </th>
              {hasTeeth && (
                <th scope="col" data-at="tooth">
                  Tth
                </th>
              )}
              <th scope="col" data-at="name">
                Description
              </th>
              {!isRest && (
                <th scope="col" className={tables.amount} data-at="fee">
                  Fee Billed
                </th>
              )}
              {entry.amountColumns.map((column) => (
                <th key={column} scope="col" className={tables.amount} data-at={column}>
                  {column === "insPay" && isEstimate ? "Ins Est" : heads[column]}
                </th>
              ))}
              <th scope="col" data-at="status">
                Status
              </th>
              {extras.includes("tracking") && (
                <th scope="col" data-at="tracking">
                  Pay Tracking
                </th>
              )}
              {extras.includes("remarks") && (
                <th scope="col" data-at="remarks">
                  Remarks
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const key = entry.keyOf(row);
              const code = codeOf(row);
              const name = entry.isTotal(row) ? "Total Payment" : (code?.Descript ?? "");
              const about = code?.ProcCode ?? name;
              const wrongAt = (column: entry.Fault["column"]) =>
                fault?.key === key && fault.column === column ? fault.text : undefined;
              return (
                <tr
                  key={key}
                  className={entry.isMarked(row, window) ? tables.fresh : undefined}
                  onFocus={() => onFocus(key)}
                  onDoubleClick={(event) => {
                    // In a field it marks the word.
                    if (!(event.target as Element).closest("input, select, button")) onOpen(row);
                  }}
                >
                  {isSplitting && (
                    <td data-at="split">
                      <input
                        type="checkbox"
                        aria-label={`Split ${about}`}
                        checked={row.split}
                        onChange={(event) => onChange(key, { split: event.target.checked })}
                      />
                    </td>
                  )}
                  {hasDates && <td data-at="date">{shortDate(entry.dayOf(row))}</td>}
                  <td data-at="provider">{words.provider(entry.providerOf(row))}</td>
                  <td data-at="code">{code?.ProcCode}</td>
                  {hasTeeth && <td data-at="tooth">{toothShown(row.of.ToothNum ?? "", words.numbering)}</td>}
                  <td data-at="name">
                    <Button kind="link" onPress={() => onOpen(row)}>
                      {name || "Procedure"}
                    </Button>
                    {isRest && (
                      <span className={tables.below}>{`There already: ${entry.thereBefore(row) || "nothing"}`}</span>
                    )}
                  </td>
                  {!isRest && (
                    <td className={tables.amount} data-at="fee">
                      {row.more.FeeBilled === undefined
                        ? amountText(row.of, "FeeBilled")
                        : showMoney(toCents(entry.feeOf(row)))}
                    </td>
                  )}
                  {entry.amountColumns.map((column) => (
                    <td
                      key={column}
                      className={`${tables.amount} ${tables.field}`}
                      data-at={column}
                      data-column={column}
                    >
                      <TextField
                        label={`${heads[column]}, ${about}`}
                        labelHidden
                        align="right"
                        inputMode="decimal"
                        value={row[column]}
                        readOnly={column === "writeOff" && !isWriteOffOpen}
                        fault={wrongAt(column) && "Not valid"}
                        onChange={(value) => onChange(key, { [column]: value })}
                        onKeyDown={upAndDown}
                      />
                    </td>
                  ))}
                  <td data-at="status">
                    {entry.statusText(row)}
                    {(row.of.ClaimPaymentNum ?? 0) > 0 && ", on a payment"}
                  </td>
                  {extras.includes("tracking") && (
                    <td className={tables.field} data-at="tracking">
                      <ChoiceField
                        label={`Pay Tracking, ${about}`}
                        labelHidden
                        value={row.tracking}
                        choices={trackings}
                        none={words.def(row.tracking)}
                        onChange={(tracking) => onChange(key, { tracking })}
                      />
                    </td>
                  )}
                  {extras.includes("remarks") && (
                    <td className={tables.field} data-at="remarks">
                      <TextField
                        label={`Remarks, ${about}`}
                        labelHidden
                        letters={20}
                        value={row.remarks}
                        fault={wrongAt("remarks")}
                        onChange={(remarks) => onChange(key, { remarks })}
                      />
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={3 + before} data-at="totals">
                Totals
              </td>
              {!isRest && (
                <td className={tables.amount} data-at="fee">
                  {showMoney(totals.fee)}
                </td>
              )}
              {entry.amountColumns.map((column) => (
                <td key={column} className={tables.amount} data-at={column}>
                  {showMoney(totals[column])}
                </td>
              ))}
              <td colSpan={1 + extras.length} data-at="below">
                {unequal.length === 0 ? (
                  <Status kind="good">{isRest ? "What is missing" : "Equal"}</Status>
                ) : (
                  <Status kind="attention">{`${isRest ? "Not what is missing" : "Not equal"}: ${unequal.map((name) => names[name]).join(", ")}`}</Status>
                )}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

/** Arrow up and down, and Enter, go to the same column of the row above or below. */
function upAndDown(event: KeyboardEvent<HTMLInputElement>) {
  const by = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" || event.key === "Enter" ? 1 : 0;
  if (by === 0 || event.ctrlKey) return;
  const cell = event.currentTarget.closest("td");
  const row = cell?.closest("tr");
  const next = by < 0 ? row?.previousElementSibling : row?.nextElementSibling;
  const input = next?.querySelector<HTMLInputElement>(`[data-column="${cell?.dataset.column}"] input`);
  event.preventDefault();
  input?.focus();
  input?.select();
}
