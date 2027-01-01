// SPDX-License-Identifier: AGPL-3.0-or-later
// Supply Orders: the orders above, the items of the marked one below (FormSupplyOrders).
import { useMemo, useState } from "react";
import { useAddress } from "../../../app/address";
import { useApi } from "../../../app/data";
import { useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { troubleOf } from "../../../app/problems";
import { useSave } from "../../../app/saving";
import { useSession } from "../../../app/session";
import { Button } from "../../../ui/Button";
import { shortDate } from "../../../ui/dates";
import { SwitchField } from "../../../ui/Field";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import { Status } from "../../../ui/Mark";
import { dollars } from "../../../ui/money";
import { PickField } from "../../../ui/PickField";
import { Failed, Loading, Nothing } from "../../../ui/States";
import { OrderItems } from "./OrderItems";
import { OrderPanel } from "./OrderPanel";
import { inOrder } from "./order";
import styles from "./Supplies.module.css";
import type { Practice } from "./usePractice";
import { isPending, type Order, supplierName, supplyWords } from "./words";

const keyOf = (one: Order) => one.SupplyOrderNum ?? 0;

export function OrdersTab({ practice }: { practice: Practice }) {
  const [address, setAddress] = useAddress();
  const { session } = useSession();
  const { open, close, mayLeave } = useSidePanel();
  const tell = useTell();
  const { lists } = useLists("UserOdPrefs");
  const { save: keep } = useSave("setUserOdPrefs");
  const { save: create, isSaving } = useSave("createSupplyOrder");
  const supplier = Number(address.supplier) || null;
  // Each person's own choice, the same as in the Windows app.
  const stored = lists?.UserOdPrefs.find(
    (one) => one.FkeyType === "ReceivedSupplyOrders" && one.UserNum === session.User.UserNum,
  )?.ValueString;
  const [chosen, setChosen] = useState<boolean | null>(null);
  const withReceived = chosen ?? stored === "1";
  const Query = {
    Limit: 1000,
    ...(supplier !== null && { SupplierNum: supplier }),
    ...(!withReceived && { Received: false }),
  };
  const answer = useApi(
    "listSupplyOrders",
    { Query },
    { keepsLast: true, old: { types: ["supplyorder.*", "supplyorderitem.*"] } },
  );
  const rows = useMemo(() => inOrder(answer.data?.data.Items ?? []), [answer.data]);
  const [marked, setMarked] = useState<number | null>(Number(address.order) || null);
  const current = rows.find((one) => keyOf(one) === marked);
  const { suppliers, users } = practice;
  const columns = useMemo<readonly Column<Order>[]>(
    () => [
      {
        id: "placed",
        head: "Date Placed",
        width: 96,
        text: (one) => (isPending(one) ? "pending" : shortDate(one.DatePlaced)),
        show: (one) => (isPending(one) ? <Status kind="attention">pending</Status> : shortDate(one.DatePlaced)),
      },
      { id: "received", head: "Date Received", width: 100, text: (one) => shortDate(one.DateReceived) },
      { id: "amount", head: "Amount", width: 84, align: "right", text: (one) => dollars(one.AmountTotal ?? 0) },
      { id: "shipping", head: "Shipping", width: 76, align: "right", text: (one) => dollars(one.ShippingCharge ?? 0) },
      {
        id: "supplier",
        head: "Supplier",
        width: 120,
        grow: 1,
        text: (one) => supplierName(suppliers, one.SupplierNum),
      },
      { id: "note", head: "Note", width: 140, grow: 2, text: (one) => one.Note ?? "" },
      {
        id: "by",
        head: "Placed By",
        width: 90,
        text: (one) =>
          isPending(one) ? "" : (users.find(({ UserNum }) => UserNum === (one.UserNum ?? 0))?.UserName ?? ""),
      },
    ],
    [suppliers, users],
  );
  const edit = (order: Order) =>
    void open(
      <OrderPanel order={order} practice={practice} readOrders={() => void answer.refetch()} onClose={close} />,
      { name: `supply order ${keyOf(order)}` },
    );
  const pending = rows.some(isPending);
  const noNew =
    supplier === null
      ? { why: "Please select a supplier first." }
      : pending
        ? {
            why: "Not allowed to add a new order when there is already one pending. Please finish the other order instead.",
          }
        : {};
  const add = async () => {
    const saved = await create({ Body: { SupplierNum: supplier } });
    await answer.refetch();
    if (saved.ok) setMarked(saved.data.SupplyOrderNum ?? null);
    else tell({ kind: "danger", text: supplyWords(saved.error) });
  };
  const mark = (selected: ReadonlySet<string | number>) => {
    const next = Number([...selected][0]) || null;
    // What was typed into the items of the other order would be lost.
    void mayLeave().then((may) => may && setMarked(next));
  };
  const trouble = answer.error ? troubleOf(answer.error) : null;
  return (
    <div className={styles.main}>
      <div className={styles.filters}>
        <PickField
          label="Supplier"
          none="All suppliers"
          canBeNone
          value={supplier}
          choices={suppliers.map((one) => ({ value: one.SupplierNum ?? 0, text: one.Name ?? "" }))}
          onChange={(value) => setAddress({ supplier: value ? String(value) : undefined }, { replace: true })}
        />
        <SwitchField
          label="Show received"
          checked={withReceived}
          onChange={(is) => {
            setChosen(is);
            void keep({ Body: { Items: [{ FkeyType: "ReceivedSupplyOrders", ValueString: is ? "1" : "0" }] } });
          }}
        />
        <div className={styles.end}>
          <Button kind="primary" icon="add" busy={isSaving} {...noNew} onPress={() => void add()}>
            New Order
          </Button>
        </div>
      </div>
      {!answer.data ? (
        trouble ? (
          <Failed title={trouble.title} request={trouble.request} onRetry={() => void answer.refetch()}>
            <p>{trouble.text}</p>
          </Failed>
        ) : (
          <Loading />
        )
      ) : (
        <>
          <div className={styles.orders}>
            <Grid
              label="Orders"
              rows={rows}
              columns={columns}
              rowKey={keyOf}
              keepsOrder
              startsAtEnd
              startsCompact
              selected={new Set(current ? [keyOf(current)] : [])}
              onSelect={mark}
              onOpen={edit}
              menu={([one]) => (one ? [{ text: "Edit order", icon: "edit", onSelect: () => edit(one) }] : [])}
              empty="No orders."
            />
          </div>
          {current ? (
            <OrderItems
              key={keyOf(current)}
              order={current}
              practice={practice}
              readOrders={() => void answer.refetch()}
            />
          ) : (
            <Nothing>Select an order to see its supplies.</Nothing>
          )}
        </>
      )}
    </div>
  );
}
