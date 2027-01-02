// SPDX-License-Identifier: AGPL-3.0-or-later
// Materials Used: what completed procedures took from the stock is confirmed, and only then deducted (FormMaterialsUsed).
import { useRef, useState } from "react";
import { ask as askApi } from "../../../api/client";
import { useApi } from "../../../app/data";
import { useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { troubleOf } from "../../../app/problems";
import { isCancelled, useSaveAsking } from "../../../app/questions";
import { useSave } from "../../../app/saving";
import { toothShown } from "../../../app/teeth";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { useAsk } from "../../../ui/Dialog";
import { type Day, shortDate } from "../../../ui/dates";
import { TextField } from "../../../ui/Field";
import { Mark } from "../../../ui/Mark";
import { Panel, Section } from "../../../ui/Panel";
import { PickField } from "../../../ui/PickField";
import { Failed, Loading, Nothing } from "../../../ui/States";
import {
  expiredOn,
  implantsWithoutLot,
  isExpired,
  isImplant,
  isLotTracked,
  lacksLot,
  linesOf,
  lotOf,
  lotQuestions,
  lotsFor,
  lotText,
  type Materials,
  procText,
  rowsAtFirst,
  type Used,
  withOne,
  writtenText,
} from "./materials";
import { ScanField } from "./ScanField";
import styles from "./Supplies.module.css";
import { findScanned, unknownCode } from "./scan";
import type { Practice } from "./usePractice";
import { largeQuestion, most, numberingOf, qtyText, readQty, supplyWords, tooLarge } from "./words";

/** Above this somebody is asked. */
const many = 99;

export function MaterialsPanel({
  ProcNums,
  practice,
  onDone,
  onClose,
}: {
  ProcNums: readonly number[];
  practice: Practice;
  onDone: () => void;
  onClose: () => void;
}) {
  const answer = useApi("getSupplyMaterials", { Query: { ProcNums: [...ProcNums] } });
  const trouble = answer.error ? troubleOf(answer.error) : null;
  if (answer.data)
    return <Confirm materials={answer.data.data} practice={practice} onDone={onDone} onClose={onClose} />;
  return (
    <Panel title="Materials Used" onClose={onClose} isWide>
      {trouble ? (
        <Failed title={trouble.title} request={trouble.request} onRetry={() => void answer.refetch()}>
          <p>{trouble.text}</p>
        </Failed>
      ) : (
        <Loading />
      )}
    </Panel>
  );
}

function Confirm({
  materials,
  practice,
  onDone,
  onClose,
}: {
  materials: Materials;
  practice: Practice;
  onDone: () => void;
  onClose: () => void;
}) {
  const ask = useAsk();
  const tell = useTell();
  const saveAsking = useSaveAsking();
  const { lists } = useLists("Prefs");
  const { save, isSaving } = useSave("confirmSupplyMaterials");
  // As it was when the panel opened, and what was added since: another's change is settled by the server.
  const [known, setKnown] = useState(materials);
  const [first] = useState(() => rowsAtFirst(materials));
  const [rows, setRows] = useState(first);
  const [marked, setMarked] = useState<number | null>(first[0]?.key ?? null);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [typing, setTyping] = useState<number | null>(null);
  const last = useRef({ rows, known, marked });
  last.current = { rows, known, marked };
  const { Procs, Supplies, Lots } = known;
  const numbering = numberingOf(lists?.Prefs);
  const textOf = (ProcNum: number): string => {
    const proc = Procs.find((one) => one.ProcNum === ProcNum);
    return proc ? procText(proc, proc.ToothNum ? toothShown(proc.ToothNum, numbering) : "") : "";
  };
  const nameOf = (number: number) => Supplies.find((one) => one.SupplyNum === number)?.Descript ?? "(deleted supply)";
  const set = (key: number, change: Partial<Used>) => {
    setTrouble(null);
    setRows((before) => before.map((one) => (one.key === key ? { ...one, ...change } : one)));
  };
  /** One of it, for the procedure of the marked row. */
  const add = async (SupplyNum: number): Promise<boolean> => {
    try {
      if (!last.current.known.Supplies.some((one) => one.SupplyNum === SupplyNum)) {
        const { data } = await askApi("getSupplyStock", { Path: { SupplyNum }, Query: { Limit: 0 } });
        const next = last.current.known;
        last.current.known = { ...next, Supplies: [...next.Supplies, data.Supply], Lots: [...next.Lots, ...data.Lots] };
        setKnown(last.current.known);
      }
      const now = last.current;
      const ProcNum = now.rows.find((one) => one.key === now.marked)?.ProcNum ?? now.known.Procs[0]?.ProcNum ?? 0;
      const next = withOne(now.rows, now.known, ProcNum, SupplyNum);
      last.current.rows = next;
      setRows(next);
      setTrouble(null);
      return true;
    } catch (error) {
      setTrouble(supplyWords(error));
      return false;
    }
  };
  const queue = useRef(Promise.resolve());
  const onScan = (code: string) => {
    queue.current = queue.current.then(async () => {
      try {
        const [number] = await findScanned(code);
        if (number === undefined) setTrouble(unknownCode(code));
        else await add(number);
      } catch (error) {
        setTrouble(`${code}: ${supplyWords(error)}`);
      }
    });
  };
  const missing = implantsWithoutLot(rows, known);
  const go = async (): Promise<boolean> => {
    const large = rows.find((one) => one.quantity > many);
    if (large && !(await ask(largeQuestion(large.quantity)))) return false;
    if (missing.length > 0 && !reason.trim()) {
      setTrouble(
        `The lot number of an implant is recorded with the procedure. Enter the lot number from the package, or give a reason to deduct it without one: ${missing
          .map((one) => nameOf(one.SupplyNum))
          .join(", ")}.`,
      );
      return false;
    }
    const questions = lotQuestions(rows, known, nameOf);
    const isMeant =
      questions.length === 0 ||
      (await ask({
        title: "Look at the lots",
        text: (
          <>
            {questions.map((text) => (
              <p key={text}>{text}</p>
            ))}
            <p>
              The record has to name what was really used. Another lot can be chosen, or entered from the package. Write
              it down as it is?
            </p>
          </>
        ),
        yes: "Write it down as it is",
        no: "No",
        isCareful: true,
      }));
    if (!isMeant) return false;
    const { saved } = await saveAsking<"confirmSupplyMaterials">((Answers) =>
      save({
        Body: {
          ProcNums: Procs.map((one) => one.ProcNum),
          Lines: linesOf(rows),
          ...(missing.length > 0 && { ReasonImplantWithoutLot: reason.trim() }),
          ...(Object.keys(Answers).length > 0 && { Answers }),
        },
      }),
    );
    if (!saved.ok) {
      if (isCancelled(saved.error)) return false;
      setTrouble(
        `${supplyWords(saved.error)} OK again saves only what is still missing; until then the procedures stay on the Awaiting Materials list.`,
      );
      return false;
    }
    const skipped = saved.data.ProcNumsSkipped ?? [];
    const moved = (saved.data.Items ?? []).filter((one) => !skipped.includes(one.ProcNum ?? 0));
    const written = writtenText(moved, rows, known, nameOf, Procs.length > 1 ? textOf : undefined);
    tell(
      skipped.length > 0
        ? {
            kind: "warning",
            text: `Not written down, because the procedure is no longer complete: ${skipped.map(textOf).join(", ")}. ${moved.length > 0 ? written : ""}`.trim(),
          }
        : {
            kind: "done",
            text: rows.some((one) => one.quantity > 0) || moved.length > 0 ? written : "No materials were used.",
          },
    );
    onDone();
    onClose();
    return true;
  };
  return (
    <Panel
      title="Materials Used"
      about={Procs.length === 1 ? textOf(Procs[0]?.ProcNum ?? 0) : `${Procs.length} procedures`}
      isWide
      isUnsaved={rows !== first}
      onClose={onClose}
      message={trouble && <Bar kind="danger">{trouble}</Bar>}
      buttons={
        <Button
          kind="primary"
          busy={isSaving}
          {...(!practice.isTracking && {
            why: "Stock isn't tracked. It is switched on in Setup > Manage > Inventory.",
          })}
          onPress={() => void go()}
        >
          OK
        </Button>
      }
    >
      <div className={styles.form}>
        <p className={styles.quiet}>
          Confirm the materials used: change a quantity or a lot, scan or add items, remove a row. OK writes them to the
          procedure and takes them from the stock.
        </p>
        <div className={styles.filters}>
          <ScanField onScan={onScan} hint="Each scan adds one, for the procedure of the marked row" />
          <AddMore practice={practice} onAdd={add} />
        </div>
        {rows.length === 0 ? (
          <Nothing>No materials. OK confirms that none were used.</Nothing>
        ) : (
          <div className={styles.scrolled}>
            <table className={styles.table}>
              <thead>
                <tr>
                  {Procs.length > 1 && <th scope="col">Procedure</th>}
                  <th scope="col">Supply</th>
                  <th scope="col" className={styles.number}>
                    Qty
                  </th>
                  <th scope="col">Lot</th>
                  <th scope="col" className={styles.number}>
                    On Hand
                  </th>
                  <td />
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const name = nameOf(row.SupplyNum);
                  const implant = isImplant(Supplies, row.SupplyNum);
                  const day = Procs.find((one) => one.ProcNum === row.ProcNum)?.ProcDate ?? null;
                  const own = lotsFor(row, Lots, day);
                  const shown = supplyOf(row, own, implant, day);
                  const expired = expiredOn(row, known);
                  const hasOnlyExpired = own.length > 0 && own.every((one) => isExpired(one.DateExpiry, day));
                  return (
                    <tr
                      key={row.key}
                      aria-current={row.key === marked || undefined}
                      className={row.key === marked ? styles.marked : undefined}
                      onFocus={() => setMarked(row.key)}
                    >
                      {Procs.length > 1 && <td>{textOf(row.ProcNum)}</td>}
                      <th scope="row">{`${name}${implant ? " (implant)" : ""}`}</th>
                      <td className={styles.number}>
                        <Quantity
                          label={`Qty, ${name}`}
                          value={row.quantity}
                          onChange={(quantity) => set(row.key, { quantity })}
                        />
                      </td>
                      <td>
                        <PickField
                          label={`Lot, ${name}`}
                          labelHidden
                          value={shown.value}
                          choices={shown.choices}
                          onChange={(value) => {
                            if (value === "none") set(row.key, { lot: value });
                            else if (value?.startsWith("lot "))
                              set(row.key, { lot: { number: Number(value.slice(4)) } });
                          }}
                        />
                        {row.lot !== "none" && <p className={styles.lot}>{lotOf(row, Lots)}</p>}
                        {expired && <Mark kind="danger">{`Expired ${shortDate(expired)}`}</Mark>}
                        {lacksLot(row, known) && (
                          <Mark kind="attention">
                            {hasOnlyExpired ? "Only expired lots are left" : "No lot number"}
                          </Mark>
                        )}
                        {isLotTracked(Supplies, row.SupplyNum) && (
                          <Button kind="link" onPress={() => setTyping(row.key)}>
                            Lot Number...
                          </Button>
                        )}
                      </td>
                      <td className={styles.number}>
                        {qtyText(Supplies.find((one) => one.SupplyNum === row.SupplyNum)?.LevelOnHand)}
                      </td>
                      <td>
                        <Button
                          kind="subtle"
                          icon="remove"
                          iconOnly
                          onPress={() => setRows((before) => before.filter((one) => one.key !== row.key))}
                        >
                          {`Remove ${name}`}
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {typing !== null && (
          <TypedLot
            name={nameOf(rows.find((one) => one.key === typing)?.SupplyNum ?? 0)}
            onLot={(typed, expires) => {
              const SupplyNum = rows.find((one) => one.key === typing)?.SupplyNum;
              const lot = Lots.find(
                (one) =>
                  one.SupplyNum === SupplyNum && (one.LotNumber ?? "").trim().toLowerCase() === typed.toLowerCase(),
              );
              set(typing, { lot: lot?.SupplyLotNum ? { number: lot.SupplyLotNum } : { typed, expires } });
              setTyping(null);
            }}
            onCancel={() => setTyping(null)}
          />
        )}
        {missing.length > 0 && (
          <TextField
            label="Reason to deduct the implant without a lot number (kept in the audit trail)"
            maxLength={255}
            value={reason}
            onChange={setReason}
          />
        )}
      </div>
    </Panel>
  );
}

/** What the field of a row's lot offers, and what stands in it. */
function supplyOf(row: Used, lots: ReturnType<typeof lotsFor>, implant: boolean, day: Day | null) {
  const { lot } = row;
  const hasStock = lots.some((one) => (one.QtyOnHand ?? 0) > 0);
  const typed = typeof lot === "object" && "typed" in lot ? lot : null;
  const choices = [
    // The lot of an implant is recorded with the procedure, so it is left out only where there is none.
    ...(!implant || lot === "none" || !hasStock ? [{ value: "none", text: "(no lot)" }] : []),
    ...lots.map((one) => ({ value: `lot ${one.SupplyLotNum}`, text: lotText(one, day) })),
    ...(typed
      ? [{ value: "typed", text: `${typed.typed}${typed.expires ? `, exp ${shortDate(typed.expires)}` : ""} (new)` }]
      : []),
  ];
  const value = typeof lot === "string" ? lot : "number" in lot ? `lot ${lot.number}` : "typed";
  return { value, choices };
}

function Quantity({ label, value, onChange }: { label: string; value: number; onChange: (quantity: number) => void }) {
  const [typed, setTyped] = useState<string | null>(null);
  const read = typed === null ? value : readQty(typed);
  const fault = read === undefined || read === null ? "0 or more" : read > most ? tooLarge : null;
  return (
    <TextField
      label={label}
      labelHidden
      align="right"
      inputMode="decimal"
      value={typed ?? qtyText(value)}
      fault={fault}
      onChange={(next) => {
        setTyped(next);
        const quantity = readQty(next);
        if (quantity !== null && quantity !== undefined && quantity <= most) onChange(quantity);
      }}
      onBlur={() => setTyped(null)}
    />
  );
}

function TypedLot({
  name,
  onLot,
  onCancel,
}: {
  name: string;
  onLot: (typed: string, expires: string | null) => void;
  onCancel: () => void;
}) {
  const [typed, setTyped] = useState("");
  const [fault, setFault] = useState<string | null>(null);
  const [expires, setExpires] = useState<{ day: string | null; fault: string | null }>({ day: null, fault: null });
  const go = () => {
    if (!typed.trim()) setFault("Please enter the lot number.");
    else if (!expires.fault) onLot(typed.trim(), expires.day);
  };
  return (
    <Section title={`Lot number of ${name}`}>
      <TextField
        label="Lot number from the package (type it or scan it)"
        maxLength={255}
        value={typed}
        fault={fault}
        onChange={setTyped}
      />
      <DateField
        label="Expiry date (blank for none)"
        value={expires.day}
        fault={expires.fault}
        onChange={(day, wrong) => setExpires({ day, fault: wrong })}
      />
      <p className={styles.quiet}>A new lot is made when OK is pressed, and not before.</p>
      <div className={styles.buttons}>
        <Button kind="primary" onPress={go}>
          Use this lot
        </Button>
        <Button onPress={onCancel}>Cancel</Button>
      </div>
    </Section>
  );
}

/** Another supply, found by what one types. */
function AddMore({ practice, onAdd }: { practice: Practice; onAdd: (SupplyNum: number) => Promise<boolean> }) {
  const answer = useApi("listSuppliesShown", { Query: {} });
  const choices = (answer.data?.data.Items ?? []).map((one) => ({
    value: one.SupplyNum ?? 0,
    text: one.Descript ?? "",
    short: one.CatalogNumber,
    about: practice.suppliers.find(({ SupplierNum }) => SupplierNum === one.SupplierNum)?.Name,
  }));
  return (
    <PickField
      label="Add"
      none="Another supply"
      value={null}
      choices={choices}
      onChange={(value) => value !== null && void onAdd(value)}
    />
  );
}
