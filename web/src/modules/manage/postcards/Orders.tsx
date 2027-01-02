// SPDX-License-Identifier: AGPL-3.0-or-later
// Recent Orders: those whose outcome isn't known first, then what the vendor has. One in doubt is settled, one that is pending can be
// canceled.
import { type Ref, useImperativeHandle, useState } from "react";
import type { Operations, Schemas } from "../../../api/types";
import { useInPractice } from "../../../app/clock";
import { useApi } from "../../../app/data";
import { useTell } from "../../../app/notice";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { useAsk, useChoose } from "../../../ui/Dialog";
import { shortDate } from "../../../ui/dates";
import { CheckField } from "../../../ui/Field";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import { Status } from "../../../ui/Mark";
import { dollars } from "../../../ui/money";
import { Loading, Unread } from "../../../ui/States";
import { useWhen } from "../alerts/useAlerts";
import styles from "./Postcards.module.css";
import { type Order, postcardWords, statusOf, type VendorOrder } from "./postcards";

type Row = { key: string } & ({ open: Order } | { open: null; of: VendorOrder });
const keyOf = ({ key }: Row) => key;
const isIso = (text: string) => /^\d{4}-\d\d-\d\d/.test(text);

export function Orders({
  ref,
  ClinicNum,
  state,
  reread,
  onOutcome,
  onTrouble,
}: {
  ref: Ref<{ refetch: () => Promise<void> }>;
  ClinicNum: number;
  state: Schemas["PostcardsState"];
  reread: () => Promise<void>;
  onOutcome: (order: Order) => void;
  onTrouble: (text: string) => void;
}) {
  const ask = useAsk();
  const choose = useChoose();
  const tell = useTell();
  const when = useWhen();
  const inPractice = useInPractice();
  const [isAll, setAll] = useState(false);
  const answer = useApi(
    "listPostcardOrders",
    { Query: { ClinicNum, IsAllClinics: isAll } },
    { isOn: state.IsConfigured, keepsLast: true, old: { types: [] } },
  );
  const { save: resolve, isSaving: isSettling } = useSave("resolvePostcardOrder");
  const { save: cancel, isSaving: isCanceling } = useSave("cancelPostcardOrder");
  const refetch = async () => {
    await Promise.all([answer.refetch(), reread()]);
  };
  useImperativeHandle(ref, () => ({ refetch }));
  const rows: readonly Row[] = [
    ...state.OpenOrders.map((open) => ({ key: `open ${open.PostcardOrderNum}`, open })),
    ...(answer.data?.data.Items ?? []).map((of) => ({ key: `order ${of.OrderID}`, open: null, of })),
  ];
  const busy = isSettling || isCanceling;

  const ending = async (
    { PostcardOrderNum }: Order,
    Outcome: Operations["resolvePostcardOrder"]["Body"]["Outcome"],
  ) => {
    const saved = await resolve({ Body: { PostcardOrderNum, Outcome } });
    await refetch();
    if (!saved.ok) {
      onTrouble(postcardWords(saved.error));
      return null;
    }
    return saved.data;
  };
  /** The server looks for it first. Only when the vendor still doesn't show it is a person asked. */
  const settle = async (order: Order) => {
    const now = await ending(order, "Look");
    if (!now) return;
    if (now.State !== "InDoubt") {
      onOutcome(now);
      return;
    }
    const said = await choose({
      title: "Does the vendor have this order?",
      text: (
        <>
          <p>{`${now.Recipients} recipients, design ${now.DesignID}, ${dollars(now.EstimatedTotal)}, mail date ${shortDate(now.MailDate)}.`}</p>
          <p>{`Sent ${when(now.StartedAt)}. No clear answer came. Reference: ${now.Reference}`}</p>
          <p>Open PMS looked just now and did not find it. Look in the vendor's portal yourself.</p>
          <p>It is there, or you aren't sure? Close this: Open PMS goes on looking, which buys nothing.</p>
        </>
      ),
      choices: [
        { value: "NotPlaced", label: "It isn't there" },
        { value: "SendAgain", label: "Send it again" },
      ],
      // Enter would say that it isn't there, and then the mailing can be ordered a second time.
      isCareful: true,
    });
    if (said === "SendAgain") {
      const isSure = await ask({
        title: "Place the order?",
        text: `This places a paid order with the vendor, only if the vendor still doesn't have it, and under the same reference. Estimated total: ${dollars(now.EstimatedTotal)}.`,
        yes: "Place the order",
        no: "Go back",
        isCareful: true,
      });
      if (!isSure) return;
    }
    if (said !== "NotPlaced" && said !== "SendAgain") return;
    const settled = await ending(now, said);
    if (!settled) return;
    if (said === "NotPlaced") tell({ kind: "done", text: "Nothing was bought. The mailing can be ordered anew." });
    else onOutcome(settled);
  };
  const cancelIt = async ({ OrderID }: VendorOrder) => {
    const isSure = await ask({
      title: "Cancel this order?",
      text: `Order ${OrderID} is canceled at the vendor.`,
      yes: "Cancel the order",
      no: "Keep it",
      isDanger: true,
    });
    if (!isSure) return;
    const saved = await cancel({ Body: { ClinicNum, OrderID } });
    await refetch();
    if (!saved.ok) onTrouble(postcardWords(saved.error));
    else if (saved.data.Status?.toLowerCase() === "canceled") tell({ kind: "done", text: "The order is canceled." });
    else onTrouble(`The order is not canceled. The postcard service says: ${saved.data.Status ?? "?"}`);
  };
  const columns: readonly Column<Row>[] = [
    { id: "order", head: "Order", width: 90, text: (row) => String((row.open ?? row.of).OrderID ?? "") },
    {
      id: "date",
      head: "Date",
      width: 110,
      text: (row) => {
        if (row.open) return shortDate(inPractice(row.open.StartedAt).day);
        const day = row.of.OrderDate ?? "";
        return isIso(day) ? shortDate(day.slice(0, 10)) : day;
      },
    },
    {
      id: "status",
      head: "Status",
      width: 120,
      text: (row) => (row.open ? statusOf(row.open).text : (row.of.Status ?? "")),
      show: (row) =>
        row.open ? <Status kind={statusOf(row.open).kind}>{statusOf(row.open).text}</Status> : (row.of.Status ?? ""),
    },
    { id: "design", head: "Design", width: 90, text: (row) => String((row.open ?? row.of).DesignID ?? "") },
    { id: "batch", head: "Batch", width: 90, text: (row) => String((row.open ?? row.of).BatchID ?? "") },
    { id: "reference", head: "Reference", width: 200, grow: 1, text: (row) => (row.open ?? row.of).Reference ?? "" },
    {
      id: "what",
      head: "To do",
      width: 130,
      text: (row) =>
        row.open?.State === "InDoubt" ? "Settle..." : !row.open && row.of.IsCancelable ? "Cancel order" : "",
      show: (row) => {
        if (row.open)
          return (
            row.open.State === "InDoubt" && (
              <Button busy={busy} onPress={() => void settle(row.open)}>
                Settle...
              </Button>
            )
          );
        return (
          row.of.IsCancelable && (
            <Button busy={busy} onPress={() => void cancelIt(row.of)}>
              Cancel order
            </Button>
          )
        );
      },
    },
  ];
  return (
    <Card
      title="Recent Orders"
      actions={
        <>
          <CheckField label="Show every order on the vendor account" checked={isAll} onChange={setAll} />
          <Button
            {...(!state.IsConfigured && { why: "There is no account with the postcard service." })}
            onPress={() => void refetch()}
          >
            Refresh
          </Button>
        </>
      }
    >
      <p className={styles.quiet}>Pending orders can be canceled until 11:30 PM Eastern on the day they were placed.</p>
      {answer.error && <Unread onRetry={() => void refetch()}>{postcardWords(answer.error)}</Unread>}
      {state.IsConfigured && answer.isPending && !answer.error ? (
        <Loading />
      ) : (
        <div className={styles.orders}>
          <Grid label="Recent Orders" rows={rows} columns={columns} rowKey={keyOf} keepsOrder empty="No order yet." />
        </div>
      )}
    </Card>
  );
}
