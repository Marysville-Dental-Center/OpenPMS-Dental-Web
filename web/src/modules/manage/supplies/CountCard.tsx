// SPDX-License-Identifier: AGPL-3.0-or-later
// What Supply Inventory says of the stock count that is open (FormSupplyInventory.FillStockCount).
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { useToday } from "../../../ui/dates";
import { whenText } from "../messages/messages";
import styles from "./Supplies.module.css";

export function countText(open: Schemas["SupplyCountOpen"], today: string): string {
  const { Count, UserName, CountLines, IsPostStopped } = open;
  if (!Count) return "No stock count is open.";
  const lines = `${CountLines} ${CountLines === 1 ? "line" : "lines"} counted`;
  const when = whenText(Count.DateTimeEntry, today);
  const at = Count.DateTimeEntry?.startsWith(today) ? `at ${when}` : `on ${when || "an unknown day"}`;
  const began = `Started ${UserName ? `by ${UserName} ` : ""}${at}, ${lines}.`;
  if (Count.CountStatus !== "Posting") return began;
  return `${began} ${IsPostStopped ? "Its post did not finish." : "It is being posted now."}`;
}

export function CountCard({ onOpen }: { onOpen: () => void }) {
  const today = useToday();
  const { data, error } = useApi("getSupplyCountOpen", { Query: {} });
  return (
    <Card title="Stock Count">
      <p className={styles.plain}>
        {data ? countText(data.data, today) : error ? "The stock count could not be read." : "..."}
      </p>
      <div>
        <Button onPress={onOpen}>{data?.data.Count ? "Resume Count" : "Stock Count"}</Button>
      </div>
    </Card>
  );
}
