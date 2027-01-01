// SPDX-License-Identifier: AGPL-3.0-or-later
// Choosing supplies for an order or a count (FormSupplies with IsSelectMode).
import { useMemo, useState } from "react";
import { useApi } from "../../../app/data";
import { troubleOf } from "../../../app/problems";
import { Button } from "../../../ui/Button";
import { SwitchField, TextField } from "../../../ui/Field";
import { Grid } from "../../../ui/grid/Grid";
import type { Key } from "../../../ui/grid/select";
import { Panel } from "../../../ui/Panel";
import { PickManyField } from "../../../ui/PickField";
import { Failed, Loading } from "../../../ui/States";
import { columnsOf } from "./columns";
import styles from "./Supplies.module.css";
import type { Practice } from "./usePractice";
import { useWait } from "./useWait";
import type { Supply } from "./words";

const keyOf = (one: Supply) => one.SupplyNum ?? 0;
const nobody: ReadonlySet<Key> = new Set();
const noRows: readonly Supply[] = [];
const few = new Set(["category", "catalog", "description", "onHand", "hidden"]);

export function PickSupplies({
  practice,
  supplier,
  onPick,
  onClose,
}: {
  practice: Practice;
  /** Only this one's; `null`: every supplier's. */
  supplier: number | null;
  /** Whether it worked: then the panel closes. */
  onPick: (supplies: readonly Supply[]) => Promise<boolean>;
  onClose: () => void;
}) {
  const [typed, setTyped] = useState("");
  const search = useWait(typed.trim());
  const [categories, setCategories] = useState<ReadonlySet<number>>(new Set());
  const [withHidden, setWithHidden] = useState(false);
  const [selected, setSelected] = useState(nobody);
  const [isBusy, setBusy] = useState(false);
  const Query = {
    ...(supplier !== null && { SupplierNums: [supplier] }),
    ...(categories.size > 0 && { Categories: [...categories] }),
    ...(withHidden && { IncludeHidden: true }),
    ...(search && { Search: search }),
  };
  const answer = useApi("listSuppliesShown", { Query }, { keepsLast: true });
  const rows = answer.data?.data.Items ?? noRows;
  const columns = useMemo(
    () => columnsOf(practice, rows, withHidden).map((one) => (few.has(one.id) ? one : { ...one, isExtra: true })),
    [practice, rows, withHidden],
  );
  const marked = rows.filter((one) => selected.has(keyOf(one)));
  const pick = async (supplies: readonly Supply[]) => {
    if (isBusy) return;
    setBusy(true);
    const isDone = await onPick(supplies);
    setBusy(false);
    if (isDone) onClose();
  };
  const trouble = answer.error ? troubleOf(answer.error) : null;
  return (
    <Panel
      title="Add Supply"
      isWide
      onClose={onClose}
      buttons={
        <Button
          kind="primary"
          busy={isBusy}
          {...(marked.length === 0 && { why: "Please select a supply from the list first." })}
          onPress={() => void pick(marked)}
        >
          {marked.length > 1 ? `Add ${marked.length} supplies` : "Add"}
        </Button>
      }
    >
      <div className={styles.form}>
        <div className={styles.filters}>
          <TextField label="Search" type="search" value={typed} onChange={setTyped} />
          <PickManyField
            label="Categories"
            none="All categories"
            things="categories"
            values={categories}
            choices={practice.categories.map((one) => ({ value: one.DefNum, text: one.ItemName }))}
            onChange={setCategories}
          />
          <SwitchField label="Show Hidden" checked={withHidden} onChange={setWithHidden} />
        </div>
        {answer.data ? (
          <div className={styles.picked}>
            <Grid
              label="Supplies to choose from"
              rows={rows}
              columns={columns}
              rowKey={keyOf}
              keepsOrder
              startsCompact
              selection="many"
              hasChecks
              selected={selected}
              onSelect={setSelected}
              onOpen={(one) => void pick([one])}
              empty="No supply fits."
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
    </Panel>
  );
}
