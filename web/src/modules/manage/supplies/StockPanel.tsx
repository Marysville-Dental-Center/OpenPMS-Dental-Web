// SPDX-License-Identifier: AGPL-3.0-or-later
// Supply Stock: the lots of one supply and every movement, with Adjust Stock and the correction of a lot (FormSupplyStock, FormSupplyAdjust).
import { useMemo, useState } from "react";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { useForm } from "../../../app/form";
import { useTell } from "../../../app/notice";
import { useUnsaved } from "../../../app/panel";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { type Screen, useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { shortDate, useToday } from "../../../ui/dates";
import { CheckField, TextField } from "../../../ui/Field";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import { Panel, Section } from "../../../ui/Panel";
import { PickField } from "../../../ui/PickField";
import { Failed, Loading, Nothing } from "../../../ui/States";
import { whenText } from "../messages/messages";
import styles from "./Supplies.module.css";
import { most, qtyText, readQty, signedText, supplyWords, tooLarge } from "./words";

type Lot = Schemas["SupplyLotShown"];
type Movement = Schemas["SupplyLedgerShown"];

const kinds: Record<string, string> = { CountAdjust: "Count" };
const keyOf = (one: Movement) => one.SupplyLedgerNum ?? 0;

/** The order as staff know it, by its day. */
export function belongsTo(one: Pick<Movement, "Patient" | "Order" | "SupplyOrderItemNum">): string {
  if (one.Patient) return [one.Patient.LName, one.Patient.FName].filter(Boolean).join(", ");
  if (!one.SupplyOrderItemNum) return "";
  if (!one.Order) return "A deleted order";
  return one.Order.DatePlaced ? `Order of ${shortDate(one.Order.DatePlaced)}` : "Pending order";
}

const lotText = (lot: Lot): string =>
  `${lot.LotNumber}${lot.DateExpiry ? `, exp ${shortDate(lot.DateExpiry)}` : ""} (${qtyText(lot.QtyOnHand)})`;

export function StockPanel({
  SupplyNum,
  screens,
  onClose,
}: {
  SupplyNum: number;
  screens: readonly Screen[];
  onClose: () => void;
}) {
  const today = useToday();
  const { missing } = useRights();
  const inputs = { Path: { SupplyNum }, Query: { Last: true } };
  const answer = useApi("getSupplyStock", inputs);
  const [withEmpty, setWithEmpty] = useState(false);
  const [doing, setDoing] = useState<"adjust" | Lot | null>(null);
  const stock = answer.data?.data;
  const all: readonly Screen[] = [{ name: "getSupplyStock", inputs }, ...screens];
  const columns = useMemo<readonly Column<Movement>[]>(() => {
    const lots = new Map(stock?.Lots.map((one) => [one.SupplyLotNum, one.LotNumber]));
    return [
      { id: "date", head: "Date", width: 130, text: (one) => whenText(one.DateTimeEntry, today) },
      { id: "type", head: "Type", width: 72, text: (one) => kinds[one.LedgerType ?? ""] ?? one.LedgerType ?? "" },
      { id: "qty", head: "Qty", width: 52, align: "right", text: (one) => signedText(one.Quantity ?? 0) },
      { id: "lot", head: "Lot", width: 84, text: (one) => lots.get(one.SupplyLotNum ?? 0) ?? "" },
      { id: "of", head: "Patient / Order", width: 130, grow: 1, text: belongsTo },
      { id: "user", head: "User", width: 84, text: (one) => one.UserName ?? "" },
      { id: "reason", head: "Reason", width: 130, grow: 2, isWrapped: true, text: (one) => one.Reason ?? "" },
    ];
  }, [stock, today]);
  const trouble = answer.error ? troubleOf(answer.error) : null;
  if (!stock)
    return (
      <Panel title="Supply Stock" onClose={onClose} isWide>
        {trouble ? (
          <Failed title={trouble.title} request={trouble.request} onRetry={() => void answer.refetch()}>
            <p>{trouble.text}</p>
          </Failed>
        ) : (
          <Loading />
        )}
      </Panel>
    );
  const lots = stock.Lots.filter((one) => withEmpty || (one.QtyOnHand ?? 0) > 0);
  const noAdjust = missing("InventoryAdjust");
  const onHand = `On hand: ${qtyText(stock.Supply.LevelOnHand)} (without a lot: ${qtyText(stock.QtyWithoutLot)})`;
  return (
    <Panel
      title="Supply Stock"
      about={`${stock.Supply.Descript}. ${onHand}`}
      isWide
      onClose={onClose}
      buttons={
        <Button {...noAdjust} onPress={() => setDoing("adjust")}>
          Adjust
        </Button>
      }
    >
      <div className={styles.form}>
        {doing === "adjust" && (
          <Adjust
            SupplyNum={SupplyNum}
            lots={stock.Lots}
            screens={all}
            onDone={() => setDoing(null)}
            readAgain={() => void answer.refetch()}
          />
        )}
        {doing !== null && doing !== "adjust" && (
          <EditLot
            key={doing.SupplyLotNum}
            lot={doing}
            screens={all}
            readAgain={async () => {
              const { data } = await answer.refetch();
              return data && (data.data.Lots.find((one) => one.SupplyLotNum === doing.SupplyLotNum) ?? null);
            }}
            onDone={() => setDoing(null)}
          />
        )}
        <Section title="Lots">
          <CheckField label="Show lots without stock" checked={withEmpty} onChange={setWithEmpty} />
          {lots.length === 0 ? (
            <Nothing>No lots.</Nothing>
          ) : (
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Lot</th>
                  <th scope="col">Expires</th>
                  <th scope="col" className={styles.number}>
                    On Hand
                  </th>
                  <td />
                </tr>
              </thead>
              <tbody>
                {lots.map((lot) => (
                  <tr key={lot.SupplyLotNum}>
                    <th scope="row">{lot.LotNumber}</th>
                    <td>{shortDate(lot.DateExpiry)}</td>
                    <td>{qtyText(lot.QtyOnHand)}</td>
                    <td>
                      <Button
                        kind="link"
                        {...noAdjust}
                        aria={{ "aria-label": `Edit lot ${lot.LotNumber}` }}
                        onPress={() => setDoing(lot)}
                      >
                        Edit
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Section>
        <Section title="Movements">
          {stock.Offset > 0 && <p className={styles.quiet}>{`The last ${stock.Items.length} of ${stock.Count}.`}</p>}
          <div className={styles.movements}>
            <Grid
              label="Movements"
              rows={stock.Items}
              columns={columns}
              rowKey={keyOf}
              keepsOrder
              startsAtEnd
              startsCompact
              empty="Nothing was received, used or counted yet."
            />
          </div>
        </Section>
      </div>
    </Panel>
  );
}

function Adjust({
  SupplyNum,
  lots,
  screens,
  onDone,
  readAgain,
}: {
  SupplyNum: number;
  lots: readonly Lot[];
  screens: readonly Screen[];
  onDone: () => void;
  readAgain: () => void;
}) {
  const tell = useTell();
  const { save, isSaving } = useSave("adjustSupplyStock");
  const [lot, setLot] = useState<number | null>(null);
  const [change, setChange] = useState("");
  const [reason, setReason] = useState("");
  const [fault, setFault] = useState<{ change?: string; reason?: string; all?: string }>({});
  useUnsaved(change !== "" || reason !== "");
  const go = async () => {
    const Quantity = readQty(change, { mayBeLess: true });
    if (!Quantity) {
      setFault({ change: "Please enter the quantity to add (or, with a minus sign, to take away)." });
      return;
    }
    if (Math.abs(Quantity) > most) {
      setFault({ change: tooLarge });
      return;
    }
    if (!reason.trim()) {
      setFault({ reason: "Please enter a reason." });
      return;
    }
    const Body = { Quantity, Reason: reason.trim(), ...(lot !== null && { SupplyLotNum: lot }) };
    const saved = await save({ Path: { SupplyNum }, Body }, { screens });
    if (!saved.ok) {
      setFault({ all: `${supplyWords(saved.error)} Look at the movements before you adjust again.` });
      readAgain();
      return;
    }
    tell({ kind: "done", text: `The stock is adjusted by ${signedText(Quantity)}.` });
    onDone();
  };
  return (
    <Section title="Adjust Stock">
      {fault.all && <Bar kind="danger">{fault.all}</Bar>}
      <PickField
        label="Lot"
        none="(no lot)"
        canBeNone
        value={lot}
        choices={lots.map((one) => ({ value: one.SupplyLotNum ?? 0, text: lotText(one) }))}
        onChange={setLot}
      />
      <TextField
        label="Change"
        hint="For example 5 to add, -2 to take away"
        letters={10}
        value={change}
        fault={fault.change}
        onChange={setChange}
      />
      <TextField label="Reason" maxLength={255} value={reason} fault={fault.reason} onChange={setReason} />
      <div className={styles.buttons}>
        <Button kind="primary" busy={isSaving} onPress={() => void go()}>
          Adjust Stock
        </Button>
        <Button onPress={onDone}>Cancel</Button>
      </div>
    </Section>
  );
}

const fieldsOf = (lot: Lot) => ({ LotNumber: lot.LotNumber ?? "", DateExpiry: lot.DateExpiry ?? null });

function EditLot({
  lot,
  screens,
  readAgain,
  onDone,
}: {
  lot: Lot;
  screens: readonly Screen[];
  /** Null: it is gone. */
  readAgain: () => Promise<Lot | null | undefined>;
  onDone: () => void;
}) {
  const { save } = useSave("updateSupplyLot");
  const form = useForm({
    stored: { fields: fieldsOf(lot), etag: lot.ETag },
    isNew: false,
    check: ({ LotNumber }) => ({ LotNumber: LotNumber.trim() ? null : "Please enter a lot number." }),
    send: (_, { LotNumber, ...others }, etag) =>
      save(
        {
          Path: { SupplyLotNum: lot.SupplyLotNum ?? 0 },
          Body: { ...others, ...(LotNumber !== undefined && { LotNumber: LotNumber.trim() }) },
        },
        { etag, screens },
      ),
    readAgain: async () => {
      const now = await readAgain();
      return now && { fields: fieldsOf(now), etag: now.ETag };
    },
    words: supplyWords,
  });
  return (
    <Section title="Edit lot">
      {form.trouble && <Bar kind="danger">{form.trouble}</Bar>}
      <TextField
        label="Lot number"
        maxLength={255}
        value={form.mine.LotNumber}
        fault={form.faults.LotNumber}
        onChange={form.take("LotNumber")}
      />
      <DateField
        label="Expiry date (blank for none)"
        value={form.mine.DateExpiry}
        fault={form.faults.DateExpiry}
        onChange={form.take("DateExpiry")}
      />
      <div className={styles.buttons}>
        <Button
          kind="primary"
          busy={form.isSaving}
          onPress={() => void form.save().then((isDone) => isDone && onDone())}
        >
          Save lot
        </Button>
        <Button onPress={onDone}>Cancel</Button>
      </div>
    </Section>
  );
}
