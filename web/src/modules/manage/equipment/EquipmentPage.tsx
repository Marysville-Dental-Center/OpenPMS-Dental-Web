// SPDX-License-Identifier: AGPL-3.0-or-later
// Equipment: what the practice owns, for the property tax (docs/pages/equipment.md).

import { useMemo, useRef, useState } from "react";
import { useAddress } from "../../../app/address";
import { useApi } from "../../../app/data";
import { daysOnPaper, PrintList } from "../../../app/PrintList";
import { useSidePanel } from "../../../app/panel";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { PageHead } from "../../../ui/Card";
import { DateField } from "../../../ui/DateField";
import { shortDate } from "../../../ui/dates";
import { TextField } from "../../../ui/Field";
import type { Column } from "../../../ui/grid/arrange";
import { Grid, type GridHandle } from "../../../ui/grid/Grid";
import { showMoney, toCents } from "../../../ui/money";
import { Segments } from "../../../ui/Segments";
import { Failed, Loading, Locked } from "../../../ui/States";
import styles from "../supplies/Supplies.module.css";
import { EquipmentPanel } from "./EquipmentPanel";
import { type Equipment, type Mode, shownOf } from "./equipment";

const keyOf = (one: Equipment) => one.EquipmentNum ?? 0;
const modes: readonly Mode[] = ["Purchased", "Sold", "All"];
const amount = (dollars: number | undefined) => showMoney(toCents(dollars ?? 0));
const noRows: readonly Equipment[] = [];

export function EquipmentPage() {
  const { missing, isKnown } = useRights();
  const blocked = missing("EquipmentSetup");
  if (isKnown && blocked.needs)
    return (
      <div className={styles.page}>
        <PageHead title="Equipment" />
        <Locked {...blocked} />
      </div>
    );
  return <List />;
}

function List() {
  const [address, setAddress] = useAddress();
  const mode = modes.find((one) => one.toLowerCase() === address.show) ?? "All";
  const from = address.from ?? null;
  const to = address.to ?? null;
  const [search, setSearch] = useState("");
  const { open, close } = useSidePanel();
  const answer = useApi("listEquipments", { Query: { Limit: 1000 } }, { old: { types: ["equipment.*"] } });
  const all = answer.data?.data.Items ?? noRows;
  const rows = useMemo(() => shownOf(all, { mode, from, to, search }), [all, mode, from, to, search]);
  const columns = useMemo<readonly Column<Equipment>[]>(() => {
    // What was purchased goes to the tax authority: then only these columns.
    const more = mode !== "Purchased";
    const value = rows.reduce((sum, one) => sum + toCents(one.MarketValue ?? 0), 0);
    return [
      {
        id: "description",
        head: "Description",
        width: 160,
        grow: 2,
        text: (one) => one.Description ?? "",
        total: "Total",
      },
      { id: "serial", head: "Serial Number", width: 110, text: (one) => one.SerialNumber ?? "" },
      { id: "year", head: "Yr", width: 40, text: (one) => one.ModelYear ?? "" },
      {
        id: "purchased",
        head: "Date Purchased",
        width: 104,
        text: (one) => shortDate(one.DatePurchased),
        sortBy: (one) => one.DatePurchased ?? "",
      },
      {
        id: "sold",
        head: "Date Sold",
        width: 88,
        isExtra: !more,
        text: (one) => shortDate(one.DateSold),
        sortBy: (one) => one.DateSold ?? "",
      },
      {
        id: "cost",
        head: "Cost",
        width: 84,
        align: "right",
        text: (one) => amount(one.PurchaseCost),
        sortBy: (one) => one.PurchaseCost ?? 0,
      },
      {
        id: "value",
        head: "Est Value",
        width: 84,
        align: "right",
        text: (one) => amount(one.MarketValue),
        sortBy: (one) => one.MarketValue ?? 0,
        total: showMoney(value),
      },
      { id: "location", head: "Location", width: 110, grow: 1, isExtra: !more, text: (one) => one.Location ?? "" },
      { id: "status", head: "Status", width: 130, grow: 1, text: (one) => one.Status ?? "" },
    ];
  }, [mode, rows]);
  const grid = useRef<GridHandle>(null);
  const value = rows.reduce((sum, one) => sum + toCents(one.MarketValue ?? 0), 0);
  const taken = new Set(all.map((one) => (one.SerialNumber ?? "").toLowerCase()));
  const edit = (one: Equipment | null) =>
    void open(
      <EquipmentPanel
        EquipmentNum={one ? keyOf(one) : null}
        taken={taken}
        readList={() => void answer.refetch()}
        onClose={close}
      />,
      { name: `equipment ${one ? keyOf(one) : "new"}` },
    );
  const trouble = answer.error ? troubleOf(answer.error) : null;
  return (
    <div className={styles.page}>
      <PageHead
        title="Equipment"
        actions={
          <>
            <PrintList
              grid={grid}
              log={{ Kind: "Equipment" }}
              title="Equipment List"
              about={[mode === "All" ? "All equipment" : mode, ...(from || to ? [daysOnPaper(from, to)] : [])]}
              after={[`Total Est Value: $${showMoney(value)}`]}
              isAcross
              isRead={answer.data !== undefined}
            />
            <Button kind="primary" icon="add" onPress={() => edit(null)}>
              Add
            </Button>
          </>
        }
      >
        <Segments
          label="Which equipment"
          value={mode}
          segments={modes.map((value) => ({ value, text: value }))}
          onChange={(value) =>
            setAddress({ show: value === "All" ? undefined : value.toLowerCase() }, { replace: true })
          }
        />
      </PageHead>
      <div className={styles.filters}>
        <TextField label="Serial number, description or location" type="search" value={search} onChange={setSearch} />
        <DateField
          label="From"
          value={from}
          onChange={() => {}}
          onDone={(day) => setAddress({ from: day ?? undefined }, { replace: true })}
        />
        <DateField
          label="To"
          value={to}
          onChange={() => {}}
          onDone={(day) => setAddress({ to: day ?? undefined }, { replace: true })}
        />
        <p className={styles.quiet}>This list tracks equipment for payment of property taxes.</p>
      </div>
      {trouble && answer.data && (
        <Bar kind="danger" actions={<Button onPress={() => void answer.refetch()}>Retry</Button>}>
          {`${trouble.title}. What you see may have changed since.`}
        </Bar>
      )}
      {answer.data?.data.Next && <Bar kind="warning">There is more equipment than these 1,000 pieces.</Bar>}
      {answer.data ? (
        <div className={styles.grid}>
          <Grid
            handle={grid}
            label="Equipment"
            rows={rows}
            columns={columns}
            rowKey={keyOf}
            onOpen={edit}
            menu={([one]) => (one ? [{ text: "Edit", icon: "edit", onSelect: () => edit(one) }] : [])}
            empty="No equipment fits."
          />
        </div>
      ) : trouble ? (
        <Failed title={trouble.title} request={trouble.request} onRetry={() => void answer.refetch()}>
          <p>{trouble.text}</p>
        </Failed>
      ) : (
        <Loading />
      )}
    </div>
  );
}
