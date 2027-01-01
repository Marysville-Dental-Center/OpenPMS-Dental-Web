// SPDX-License-Identifier: AGPL-3.0-or-later
// Receive Order: what arrived is scanned or typed, with the lots of what is tracked by lot, and posted in one save (FormSupplyReceive).
import { useRef, useState } from "react";
import { useApi } from "../../../app/data";
import { wordsFor } from "../../../app/form";
import { useTell } from "../../../app/notice";
import { troubleOf } from "../../../app/problems";
import { isCancelled, useSaveAsking } from "../../../app/questions";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { useAsk } from "../../../ui/Dialog";
import { TextField } from "../../../ui/Field";
import { Panel } from "../../../ui/Panel";
import { Failed, Loading } from "../../../ui/States";
import { type Arrival, arrivalsOf, linesOf, orderName, scanned, withLot } from "./order";
import { ScanField } from "./ScanField";
import styles from "./Supplies.module.css";
import { findScanned, unknownCode } from "./scan";
import type { Practice } from "./usePractice";
import {
  isLarge,
  largeQuestion,
  type Order,
  type OrderWhole,
  qtyText,
  readQty,
  supplierName,
  supplyWords,
} from "./words";

export function ReceivePanel({
  order,
  practice,
  readOrders,
  onClose,
}: {
  order: Order;
  practice: Practice;
  readOrders: () => void;
  onClose: () => void;
}) {
  const SupplyOrderNum = order.SupplyOrderNum ?? 0;
  const inputs = { Path: { SupplyOrderNum } };
  const answer = useApi("getSupplyOrderWhole", inputs);
  const about = orderName(order, supplierName(practice.suppliers, order.SupplierNum));
  const whole = answer.data?.data;
  const trouble = answer.error ? troubleOf(answer.error) : null;
  if (whole)
    return (
      <Receive
        whole={whole}
        about={about}
        readAgain={async () => {
          readOrders();
          return (await answer.refetch()).isSuccess;
        }}
        onClose={onClose}
      />
    );
  return (
    <Panel title="Receive Order" about={about} onClose={onClose} isWide>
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

function Receive({
  whole,
  about,
  readAgain,
  onClose,
}: {
  whole: OrderWhole;
  about: string;
  /** Whether what was received could be read. */
  readAgain: () => Promise<boolean>;
  onClose: () => void;
}) {
  const ask = useAsk();
  const tell = useTell();
  const saveAsking = useSaveAsking();
  const { save, isSaving } = useSave("receiveSupplies", { hasOwnRule: true });
  const [arrivals, setArrivals] = useState(() => arrivalsOf(whole.Items));
  const [marked, setMarked] = useState<number | null>(null);
  const [trouble, setTrouble] = useState<{ text: string; key?: number | undefined } | null>(null);
  /** What was received isn't known, so nothing can be posted here any more. */
  const [isClosed, setClosed] = useState(false);
  const last = useRef({ arrivals, marked });
  last.current = { arrivals, marked };
  const isUnsaved = arrivals.some((one) => one.quantity.trim() !== "");
  const set = (key: number, change: Partial<Arrival>) => {
    setTrouble(null);
    setArrivals((before) => before.map((one) => (one.key === key ? { ...one, ...change } : one)));
  };
  const queue = useRef(Promise.resolve());
  const onScan = (code: string) => {
    queue.current = queue.current.then(async () => {
      try {
        const numbers = await findScanned(code);
        const next = scanned(last.current.arrivals, numbers, last.current.marked);
        if (!next) {
          setTrouble({ text: numbers.length === 0 ? unknownCode(code) : `This supply is not on the order: ${code}` });
          return;
        }
        last.current = { arrivals: next.arrivals, marked: next.key };
        setArrivals(next.arrivals);
        setMarked(next.key);
        setTrouble(null);
      } catch (error) {
        setTrouble({ text: `${code}: ${wordsFor(error)}` });
      }
    });
  };
  const post = async () => {
    const made = linesOf(arrivals, whole.Items);
    if ("why" in made) {
      setTrouble({ text: made.why, key: made.key });
      return;
    }
    for (const { Quantity, SupplyOrderItemNum } of made.Lines) {
      const ordered = whole.Items.find(({ Item }) => Item.SupplyOrderItemNum === SupplyOrderItemNum)?.Item.Qty ?? 0;
      if (isLarge(Quantity, ordered) && !(await ask(largeQuestion(Quantity)))) return;
    }
    const { saved } = await saveAsking<"receiveSupplies">((Answers) =>
      save({ Body: { Lines: made.Lines, ...(Object.keys(Answers).length > 0 && { Answers }) } }),
    );
    // More than was ordered, and somebody said no: all stays as it was typed.
    if (!saved.ok && isCancelled(saved.error)) return;
    const isRead = await readAgain();
    // What was received is read from the stock again, and nothing stands ready to be posted a second time.
    setArrivals(arrivalsOf(whole.Items));
    setMarked(null);
    if (!isRead) setClosed(true);
    if (saved.ok) {
      setTrouble(null);
      tell({ kind: "done", text: "Received. Stock is updated." });
      return;
    }
    setTrouble({
      text: [
        supplyWords(saved.error),
        isRead
          ? "Part of it may have been received. Received was read again and Receive Now cleared: check Received, then enter and post only what is missing."
          : "The order could not be read again. Close this and open Receive again to see what was received.",
      ].join(" "),
    });
  };
  return (
    <Panel
      title="Receive Order"
      about={about}
      isWide
      isUnsaved={isUnsaved}
      onClose={onClose}
      message={trouble && <Bar kind="danger">{trouble.text}</Bar>}
      buttons={
        <Button
          kind="primary"
          busy={isSaving}
          {...(isClosed && { why: "Close this and open Receive again to see what was received." })}
          onPress={() => void post()}
        >
          Post
        </Button>
      }
    >
      <div className={styles.form}>
        <ScanField
          onScan={onScan}
          readOnly={isClosed}
          hint="Each scan adds one to the item. Enter the lot number and expiry date of supplies tracked by lot"
        />
        <div className={styles.scrolled}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Catalog #</th>
                <th scope="col">Description</th>
                <th scope="col" className={styles.number}>
                  Ordered
                </th>
                <th scope="col" className={styles.number}>
                  Received
                </th>
                <th scope="col" className={styles.number}>
                  Receive Now
                </th>
                <th scope="col">Lot</th>
                <th scope="col">Expires</th>
                <td />
              </tr>
            </thead>
            <tbody>
              {arrivals.map((one) => {
                const line = whole.Items.find(({ Item }) => Item.SupplyOrderItemNum === one.SupplyOrderItemNum);
                const name = line?.Supply?.Descript ?? "(deleted supply)";
                return (
                  <tr
                    key={one.key}
                    aria-current={one.key === marked || undefined}
                    className={one.key === marked ? styles.marked : undefined}
                    onFocus={() => setMarked(one.key)}
                  >
                    <td>{line?.Supply?.CatalogNumber}</td>
                    <th scope="row">{`${name}${line?.IsLotTracked ? " (lot)" : ""}`}</th>
                    <td className={styles.number}>{line?.Item.Qty}</td>
                    <td className={styles.number}>{qtyText(line?.QuantityReceived)}</td>
                    <td className={styles.number}>
                      <TextField
                        label={`Receive now, ${name}`}
                        labelHidden
                        align="right"
                        inputMode="decimal"
                        value={one.quantity}
                        fault={
                          readQty(one.quantity) === undefined
                            ? "0 or more"
                            : trouble?.key === one.key
                              ? "Look above"
                              : null
                        }
                        onChange={(quantity) => set(one.key, { quantity })}
                      />
                    </td>
                    <td>
                      <TextField
                        label={`Lot, ${name}`}
                        labelHidden
                        maxLength={255}
                        value={one.lot}
                        onChange={(lot) => set(one.key, { lot })}
                      />
                    </td>
                    <td className={styles.day}>
                      <DateField
                        label={`Expires, ${name}`}
                        labelHidden
                        value={one.expires}
                        fault={one.expiresFault}
                        onChange={(expires, expiresFault) => set(one.key, { expires, expiresFault })}
                      />
                    </td>
                    <td>
                      <Button
                        kind="subtle"
                        icon="add"
                        iconOnly
                        onPress={() => setArrivals((before) => withLot(before, one))}
                      >
                        {`Add Lot Row, ${name}`}
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </Panel>
  );
}
