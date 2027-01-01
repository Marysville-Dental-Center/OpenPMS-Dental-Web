// SPDX-License-Identifier: AGPL-3.0-or-later
// One supply, or a new one (FormSupplyEdit).
import { useState } from "react";
import { ask as askApi } from "../../../api/client";
import { useForm } from "../../../app/form";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { type Screen, useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { CheckField, Fields as FieldGrid, TextField } from "../../../ui/Field";
import { MoneyField } from "../../../ui/MoneyField";
import { Panel, Section } from "../../../ui/Panel";
import { PickField } from "../../../ui/PickField";
import { StockPanel } from "./StockPanel";
import styles from "./Supplies.module.css";
import { bodyOf, type Fields, faultsOf, fieldsOf, newFields } from "./supply";
import type { Practice } from "./usePractice";
import { categoryName, type Supply, supplierName, supplyWords } from "./words";

export function SupplyPanel({
  of,
  practice,
  screens,
  onSaved,
  onClose,
}: {
  of: { supply: Supply } | { supplier: number | null; category: number | null; before: number | null };
  practice: Practice;
  /** The list that it was opened from. */
  screens: readonly Screen[];
  onSaved?: (SupplyNum: number) => void;
  onClose: () => void;
}) {
  const supply = "supply" in of ? of.supply : null;
  const SupplyNum = supply?.SupplyNum ?? null;
  const ask = useAsk();
  const tell = useTell();
  const { open } = useSidePanel();
  const { save } = useSave("saveSupply");
  const { save: remove } = useSave("deleteSupply");
  const [stored, setStored] = useState(supply ? fieldsOf(supply) : null);
  const form = useForm<Fields>({
    stored: {
      fields: "supply" in of ? fieldsOf(of.supply) : newFields(of.supplier, of.category),
      etag: supply?.ETag,
    },
    isNew: supply === null,
    check: faultsOf,
    send: async (mine, _changes, etag) => {
      const InsertBefore = "before" in of ? of.before : null;
      const saved = await save({ Body: bodyOf(mine, stored, { SupplyNum, InsertBefore }) }, { etag, screens });
      if (saved.ok && saved.data.Supply.SupplyNum) onSaved?.(saved.data.Supply.SupplyNum);
      return saved;
    },
    readAgain: async () => {
      if (SupplyNum === null) return undefined;
      try {
        const { data } = await askApi("getSupplyStock", { Path: { SupplyNum }, Query: { Limit: 0 } });
        setStored(fieldsOf(data.Supply));
        return { fields: fieldsOf(data.Supply), etag: data.Supply.ETag };
      } catch {
        return undefined;
      }
    },
    words: supplyWords,
  });
  const { mine, faults, set } = form;
  const isFixed = practice.isTracking && supply !== null;
  const categories = practice.categories.map((one) => ({ value: one.DefNum, text: one.ItemName }));
  // A category that is hidden by now stays until somebody chooses another one.
  if (mine.category !== null && !categories.some(({ value }) => value === mine.category))
    categories.push({ value: mine.category, text: categoryName(practice.defs, mine.category) || "(gone)" });

  const onDelete = async () => {
    if (SupplyNum === null) return;
    if (!(await ask({ title: "Delete?", text: `${mine.description} is deleted.`, yes: "Delete" }))) return;
    const isDone = await form.sendWith((_, etag) => remove({ Path: { SupplyNum } }, { etag }), { isAnyway: true });
    if (!isDone) return;
    tell({ kind: "done", text: "The supply is deleted." });
    onSaved?.(0);
    onClose();
  };
  const text = (field: "level" | "orderQty" | "onHand" | "reorder", label: string, hint?: string) => (
    <TextField
      label={label}
      hint={hint}
      inputMode="decimal"
      value={mine[field]}
      fault={faults[field]}
      onChange={(value) => set({ [field]: value })}
    />
  );
  return (
    <Panel
      title={supply ? "Supply" : "Add Supply"}
      onClose={onClose}
      isUnsaved={form.isUnsaved}
      isSaving={form.isSaving}
      onSave={async () => {
        const isDone = await form.save();
        if (isDone) {
          tell({ kind: "done", text: "The supply is saved." });
          onClose();
        }
        return isDone;
      }}
      message={form.trouble && <Bar kind="danger">{form.trouble}</Bar>}
      buttons={
        SupplyNum !== null && (
          <>
            <Button
              onPress={() =>
                void open((close) => <StockPanel SupplyNum={SupplyNum} screens={screens} onClose={close} />, {
                  name: `stock ${SupplyNum}`,
                  comesBack: true,
                })
              }
            >
              Stock...
            </Button>
            <Button kind="danger" onPress={() => void onDelete()}>
              Delete
            </Button>
          </>
        )
      }
    >
      <div className={styles.form}>
        {supply ? (
          <TextField
            label="Supplier"
            value={supplierName(practice.suppliers, mine.supplier)}
            readOnly
            onChange={() => {}}
          />
        ) : (
          <PickField
            label="Supplier"
            required
            value={mine.supplier}
            fault={faults.supplier}
            choices={practice.suppliers.map((one) => ({ value: one.SupplierNum ?? 0, text: one.Name ?? "" }))}
            onChange={(supplier) => set({ supplier })}
          />
        )}
        <PickField
          label="Category"
          required
          value={mine.category}
          fault={faults.category}
          choices={categories}
          onChange={(category) => set({ category })}
        />
        <TextField
          label="Description (include units)"
          required
          maxLength={255}
          value={mine.description}
          fault={faults.description}
          onChange={(description) => set({ description })}
        />
        <FieldGrid>
          <TextField
            label="Catalog Item Number"
            maxLength={255}
            value={mine.catalog}
            onChange={(catalog) => set({ catalog })}
          />
          <TextField label="Barcode" maxLength={255} value={mine.barcode} onChange={(barcode) => set({ barcode })} />
          <MoneyField label="Price" min={0} value={mine.price} fault={faults.price} onChange={form.take("price")} />
          {text("orderQty", "Order Qty", "For the next order, which takes it back to 0")}
          {text("level", "Stock Level", "To which an order brings it back up. Decimals allowed")}
          {isFixed ? (
            <TextField
              label="On Hand Qty"
              value={mine.onHand || "0"}
              readOnly
              hint="Changed by receiving, use, counts and adjustments (Stock)"
              onChange={() => {}}
            />
          ) : (
            text("onHand", "On Hand Qty")
          )}
          {text("reorder", "Reorder Level", "An alert comes when on hand is at or below this level. Blank: no alert")}
        </FieldGrid>
        <Section title="Tracking">
          <CheckField
            label="Tracked by lot and expiry"
            checked={mine.isLotTracked}
            readOnly={mine.isImplant}
            onChange={(isLotTracked) => set({ isLotTracked })}
          />
          <CheckField
            label="Implant (lot on procedure)"
            checked={mine.isImplant}
            onChange={(isImplant) => set({ isImplant, ...(isImplant && { isLotTracked: true }) })}
          />
          <CheckField label="Hidden" checked={mine.isHidden} onChange={(isHidden) => set({ isHidden })} />
        </Section>
      </div>
    </Panel>
  );
}
