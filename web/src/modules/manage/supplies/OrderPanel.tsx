// SPDX-License-Identifier: AGPL-3.0-or-later
// One order: when it was placed and by whom, its total and shipping, when it came (FormSupplyOrderEdit).
import { ApiError } from "../../../api/client";
import { useApi } from "../../../app/data";
import { useForm } from "../../../app/form";
import { useTell } from "../../../app/notice";
import { troubleOf } from "../../../app/problems";
import { useSave } from "../../../app/saving";
import { useSession } from "../../../app/session";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { useAsk } from "../../../ui/Dialog";
import { useToday } from "../../../ui/dates";
import { Fields as FieldGrid, NoteField, TextField } from "../../../ui/Field";
import { MoneyField } from "../../../ui/MoneyField";
import { Panel } from "../../../ui/Panel";
import { PickField } from "../../../ui/PickField";
import { Failed, Loading } from "../../../ui/States";
import { bodyOf, type Fields, fieldsOf } from "./order";
import styles from "./Supplies.module.css";
import type { Practice } from "./usePractice";
import { isPending, type Order, type OrderWhole, supplierName, supplyWords } from "./words";

export function OrderPanel({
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
  // With the version of the order and its items, which the list doesn't have.
  const answer = useApi("getSupplyOrderWhole", { Path: { SupplyOrderNum: order.SupplyOrderNum ?? 0 } });
  const whole = answer.data?.data;
  if (whole)
    return (
      <Edit
        whole={whole}
        practice={practice}
        readAgain={async () => {
          const { data, error } = await answer.refetch();
          if (error) return error instanceof ApiError && error.status === 404 ? null : undefined;
          return data?.data;
        }}
        readOrders={readOrders}
        onClose={onClose}
      />
    );
  const trouble = answer.error ? troubleOf(answer.error) : null;
  return (
    <Panel title="Supply Order" onClose={onClose}>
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

function Edit({
  whole,
  practice,
  readAgain,
  readOrders,
  onClose,
}: {
  whole: OrderWhole;
  practice: Practice;
  /** `null`: the order is gone. */
  readAgain: () => Promise<OrderWhole | null | undefined>;
  readOrders: () => void;
  onClose: () => void;
}) {
  const order = whole.Order;
  const Path = { SupplyOrderNum: order.SupplyOrderNum ?? 0 };
  const today = useToday();
  const ask = useAsk();
  const tell = useTell();
  const { session } = useSession();
  const { save } = useSave("updateSupplyOrder");
  const { save: remove } = useSave("deleteSupplyOrder");
  const before = fieldsOf(order);
  const form = useForm<Fields>({
    stored: { fields: before, etag: order.ETag },
    isNew: false,
    check: () => ({}),
    send: async (mine, _changes, etag) => {
      const isOpen = whole.Items.some(({ Item }) => !Item.DateReceived);
      const isMarking =
        mine.received !== null &&
        before.received === null &&
        isOpen &&
        (await ask({
          title: "Some items are not marked as received",
          text: "There are some items not marked as received with this order. Mark them received?",
          yes: "Mark them received",
          no: "Leave them",
        }));
      return await save(
        { Path, Body: bodyOf(mine, before, isMarking) },
        { etag, screens: [{ name: "getSupplyOrderWhole", inputs: { Path } }] },
      );
    },
    readAgain: async () => {
      const found = await readAgain();
      return found && { fields: fieldsOf(found.Order), etag: found.Order.ETag };
    },
    words: supplyWords,
  });
  const { mine, set, take, faults } = form;
  const onDelete = async () => {
    const isSure = await ask({
      title: "Delete entire order?",
      text: "Its items go with it. What was received of it stays in the stock.",
      yes: "Delete order",
    });
    if (!isSure) return;
    const isDone = await form.sendWith((_, etag) => remove({ Path }, { etag }), { isAnyway: true });
    if (!isDone) return;
    tell({ kind: "done", text: "The order is deleted." });
    readOrders();
    onClose();
  };
  const people = practice.users.filter((one) => !one.IsHidden || one.UserNum === mine.by);
  return (
    <Panel
      title="Supply Order"
      about={supplierName(practice.suppliers, order.SupplierNum)}
      onClose={onClose}
      isUnsaved={form.isUnsaved}
      isSaving={form.isSaving}
      onSave={async () => {
        const isDone = await form.save();
        if (isDone) {
          readOrders();
          tell({ kind: "done", text: "The order is saved." });
          onClose();
        }
        return isDone;
      }}
      message={form.trouble && <Bar kind="danger">{form.trouble}</Bar>}
      buttons={
        <Button kind="danger" onPress={() => void onDelete()}>
          Delete
        </Button>
      }
    >
      <div className={styles.form}>
        {isPending(order) && mine.placed === null && (
          <div>
            <Button onPress={() => set({ placed: today, by: session.User.UserNum })}>Placed today by me</Button>
          </div>
        )}
        <FieldGrid>
          <DateField
            label="Date Placed"
            hint="Blank: not placed yet, pending"
            value={mine.placed}
            fault={faults.placed}
            onChange={take("placed")}
          />
          <PickField
            label="Placed By"
            none="None"
            canBeNone
            value={mine.by}
            choices={people.map((one) => ({ value: one.UserNum, text: one.UserName }))}
            onChange={(by) => set({ by })}
          />
          <MoneyField
            label="Total Amount"
            hint="Added up from the items until somebody types another one"
            value={mine.total}
            fault={faults.total}
            onChange={take("total")}
          />
          <MoneyField
            label="Shipping Charge"
            value={mine.shipping}
            fault={faults.shipping}
            onChange={take("shipping")}
          />
          <DateField
            label="Date Received"
            hint="It moves no stock: Receive does"
            value={mine.received}
            fault={faults.received}
            onChange={take("received")}
          />
          <TextField
            label="Supplier"
            value={supplierName(practice.suppliers, order.SupplierNum)}
            readOnly
            onChange={() => {}}
          />
        </FieldGrid>
        <div>
          <Button onPress={() => set({ received: today })}>Received today</Button>
        </div>
        <NoteField label="Note" value={mine.note} onChange={(note) => set({ note })} />
      </div>
    </Panel>
  );
}
