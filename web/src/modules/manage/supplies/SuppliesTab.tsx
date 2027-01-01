// SPDX-License-Identifier: AGPL-3.0-or-later
// The list of all supplies, with what to order (FormSupplies), and beside it what staff noted as running low and the open count.

import { useMemo, useRef, useState } from "react";
import { useAddress } from "../../../app/address";
import { useApi } from "../../../app/data";
import { useTell } from "../../../app/notice";
import { PrintList } from "../../../app/PrintList";
import { useSidePanel } from "../../../app/panel";
import { troubleOf } from "../../../app/problems";
import { type Screen, useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { shortDate, useToday } from "../../../ui/dates";
import { SwitchField, TextField } from "../../../ui/Field";
import { Grid, type GridHandle } from "../../../ui/grid/Grid";
import type { Key } from "../../../ui/grid/select";
import { MenuButton, type MenuEntries } from "../../../ui/Menu";
import { PickManyField } from "../../../ui/PickField";
import { Failed, Loading } from "../../../ui/States";
import { CountCard } from "./CountCard";
import { columnsOf } from "./columns";
import { NeededCard } from "./NeededCard";
import { Quantities } from "./Quantities";
import styles from "./Supplies.module.css";
import { SupplyPanel } from "./SupplyPanel";
import { wayOf } from "./supply";
import type { Practice } from "./usePractice";
import { useWait } from "./useWait";
import { type Supply, supplyWords } from "./words";

const keyOf = (one: Supply) => one.SupplyNum ?? 0;
const nobody: ReadonlySet<Key> = new Set();
const noRows: readonly Supply[] = [];
const numbersIn = (text: string | undefined): readonly number[] => (text ?? "").split(",").map(Number).filter(Boolean);
const inAddress = (numbers: ReadonlySet<number>) => (numbers.size > 0 ? [...numbers].join(",") : undefined);

export function SuppliesTab({ practice, onTab }: { practice: Practice; onTab: (tab: string) => void }) {
  const [address, setAddress] = useAddress();
  const [typed, setTyped] = useState("");
  const search = useWait(typed.trim());
  // An alert leads to its supply: /supplies?supply=12
  const [selected, setSelected] = useState<ReadonlySet<Key>>(() => new Set(numbersIn(address.supply)));
  const [isEntering, setEntering] = useState(false);
  const tell = useTell();
  const { open, close } = useSidePanel();
  const suppliers = numbersIn(address.sup);
  const categories = numbersIn(address.cat);
  const withHidden = address.hidden === "1";
  const Query = {
    ...(suppliers.length > 0 && { SupplierNums: [...suppliers] }),
    ...(categories.length > 0 && { Categories: [...categories] }),
    ...(withHidden && { IncludeHidden: true }),
    ...(search && { Search: search }),
  };
  const inputs = { Query };
  const answer = useApi("listSuppliesShown", inputs, { keepsLast: true });
  const rows = answer.data?.data.Items ?? noRows;
  const screens: readonly Screen[] = [{ name: "listSuppliesShown", inputs }];
  const { save: create, isSaving: isCreating } = useSave("createSupplyOrders");
  const { save: move, isSaving: isMoving } = useSave("moveSupplies");
  const columns = useMemo(() => columnsOf(practice, rows, withHidden), [practice, rows, withHidden]);
  const marked = rows.filter((one) => selected.has(keyOf(one)));
  const withQty = rows.filter((one) => one.OrderQty);

  const today = useToday();
  const grid = useRef<GridHandle>(null);
  const edit = (supply: Supply) =>
    void open(
      <SupplyPanel
        of={{ supply }}
        practice={practice}
        screens={screens}
        onSaved={() => void answer.refetch()}
        onClose={close}
      />,
      { name: `supply ${supply.SupplyNum}` },
    );
  const add = () => {
    const [before] = marked;
    const category = before?.Category ?? categories[0] ?? practice.categories[0]?.DefNum ?? null;
    const [only, ...others] = suppliers;
    const supplier = others.length === 0 ? (only ?? null) : null;
    void open(
      <SupplyPanel
        of={{ supplier, category, before: before?.SupplyNum ?? null }}
        practice={practice}
        screens={screens}
        onSaved={(SupplyNum) => setSelected(new Set([SupplyNum]))}
        onClose={close}
      />,
      { name: "new supply" },
    );
  };
  const order = async (of: readonly Supply[], FromOrderQty: boolean) => {
    const saved = await create({ Body: { SupplyNums: of.map(keyOf), FromOrderQty } });
    void answer.refetch();
    if (!saved.ok) {
      tell({ kind: "danger", text: supplyWords(saved.error) });
      return;
    }
    const count = saved.data.Items.length;
    tell({ kind: "done", text: `Done. Added ${count} ${count === 1 ? "order" : "orders"}.` });
    setSelected(nobody);
    onTab("orders");
  };
  const go = async (of: readonly Supply[], Direction: "Up" | "Down", past: number) => {
    const Body = { SupplyNums: of.map(keyOf), Direction, SupplyNumPast: past };
    const saved = await move({ Body }, { screens });
    if (!saved.ok) tell({ kind: "danger", text: supplyWords(saved.error) });
  };
  const moving = (Direction: "Up" | "Down", of: readonly Supply[]): MenuEntries[number] => {
    const way = wayOf(rows, of, Direction, { isSearched: search !== "", isAllSuppliers: suppliers.length === 0 });
    return {
      text: Direction,
      icon: Direction === "Up" ? "up" : "down",
      ...("why" in way && way),
      onSelect: () => "past" in way && !isMoving && void go(of, Direction, way.past),
    };
  };
  const noAdd =
    practice.categories.length === 0
      ? { why: "No supply categories have been created. Enter at least one supply category first." }
      : practice.suppliers.length === 0
        ? { why: "No suppliers have been created. Add suppliers first." }
        : {};
  const trouble = answer.error ? troubleOf(answer.error) : null;
  const list = () => {
    if (!answer.data)
      return trouble ? (
        <Failed title={trouble.title} request={trouble.request} onRetry={() => void answer.refetch()}>
          <p>{trouble.text}</p>
        </Failed>
      ) : (
        <Loading />
      );
    if (isEntering)
      return <Quantities practice={practice} rows={rows} screens={screens} readAgain={() => void answer.refetch()} />;
    return (
      <div className={styles.grid} aria-busy={answer.isPlaceholderData || isMoving}>
        <Grid
          handle={grid}
          label="Supplies"
          rows={rows}
          columns={columns}
          rowKey={keyOf}
          keepsOrder
          startsCompact
          selection="many"
          hasChecks
          selected={selected}
          onSelect={setSelected}
          onOpen={edit}
          menu={(of) => {
            const [one] = of;
            if (!one) return [];
            return [
              ...(of.length === 1 ? [{ text: "Edit", icon: "edit" as const, onSelect: () => edit(one) }] : []),
              moving("Up", of),
              moving("Down", of),
            ];
          }}
          empty="No supply fits."
        />
      </div>
    );
  };
  return (
    <div className={styles.beside}>
      <div className={styles.main}>
        <div className={styles.filters}>
          <TextField label="Search" type="search" value={typed} onChange={setTyped} />
          <PickManyField
            label="Categories"
            none="All categories"
            things="categories"
            values={new Set(categories)}
            choices={practice.categories.map((one) => ({ value: one.DefNum, text: one.ItemName }))}
            onChange={(values) => setAddress({ cat: inAddress(values) }, { replace: true })}
          />
          <PickManyField
            label="Suppliers"
            none="All suppliers"
            things="suppliers"
            values={new Set(suppliers)}
            choices={practice.suppliers.map((one) => ({ value: one.SupplierNum ?? 0, text: one.Name ?? "" }))}
            onChange={(values) => setAddress({ sup: inAddress(values) }, { replace: true })}
          />
        </div>
        <div className={styles.filters}>
          <SwitchField
            label="Show Hidden"
            checked={withHidden}
            onChange={(is) => setAddress({ hidden: is ? "1" : undefined }, { replace: true })}
          />
          <SwitchField label="Enter Quantities" checked={isEntering} onChange={setEntering} />
          <div className={styles.end}>
            <MenuButton
              entries={[
                {
                  text: "With Qty",
                  note: "One for each supplier, from all supplies with Quantities entered",
                  ...(withQty.length === 0 && { why: "Please enter quantities for supplies first." }),
                  onSelect: () => void order(withQty, true),
                },
                {
                  text: marked.length > 0 ? `Selected (${marked.length})` : "Selected",
                  note: "One for each supplier, from all the selected supplies",
                  ...(marked.length === 0 && { why: "Please select supplies, first." }),
                  onSelect: () => void order(marked, false),
                },
              ]}
            >
              {isCreating ? "Creating" : "Create new Orders"}
            </MenuButton>
            <PrintList
              grid={grid}
              log={{ Kind: "SupplyList" }}
              title="Supply List"
              about={[
                `Date: ${shortDate(today)}`,
                ...(search ? [`Search: ${search}`] : []),
                ...((answer.data?.data.Count ?? 0) > rows.length ? [`The first ${rows.length}`] : []),
              ]}
              isRead={answer.data !== undefined && !answer.isPlaceholderData}
              {...(isEntering && { why: "Turn off Enter Quantities first." })}
            />
            <Button icon="add" {...noAdd} onPress={add}>
              Add Supply
            </Button>
          </div>
        </div>
        {trouble && answer.data && (
          <Bar kind="danger" actions={<Button onPress={() => void answer.refetch()}>Retry</Button>}>
            {`${trouble.title}. What you see may have changed since.`}
          </Bar>
        )}
        {(answer.data?.data.Count ?? 0) > rows.length && (
          <Bar kind="warning">{`These are the first ${rows.length}. Search to see the others.`}</Bar>
        )}
        {list()}
      </div>
      <aside className={styles.side} aria-label="Needed and counted">
        <NeededCard />
        <CountCard onOpen={() => onTab("count")} />
      </aside>
    </div>
  );
}
