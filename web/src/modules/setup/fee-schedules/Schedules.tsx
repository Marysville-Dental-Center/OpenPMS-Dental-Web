// SPDX-License-Identifier: AGPL-3.0-or-later
// The fee schedules in their order (FormFeeScheds.cs).
import { useState } from "react";
import { prefOf, useLists } from "../../../app/lists";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { useAsk } from "../../../ui/Dialog";
import { CheckField } from "../../../ui/Field";
import { Mark } from "../../../ui/Mark";
import { MenuButton } from "../../../ui/Menu";
import { Segments } from "../../../ui/Segments";
import { useListsAgain, useSaid } from "../asking";
import { EditList } from "../EditList";
import { ListPage } from "../ListPage";
import { orderIn } from "../order";
import styles from "./FeeSchedules.module.css";
import { SchedPanel } from "./SchedPanel";
import {
  blueBook,
  byTypeAndName,
  type FeeSched,
  keysOf,
  placesOf,
  schedsIn,
  type Type,
  typeName,
  types,
} from "./sched";
import { useBackupBefore } from "./useBackup";

export function Schedules() {
  const { lists, error, refetch } = useLists("FeeScheds", "Prefs", "Providers", "Clinics", "Userods");
  const { missing, may } = useRights();
  const { open, close } = useSidePanel();
  const [type, setType] = useState<Type | "all">("all");
  const [withHidden, setHidden] = useState(false);
  const reorder = useSave("reorderFeeScheds");
  const clean = useSave("cleanUpFeeScheds");
  const hide = useSave("hideUnusedFeeScheds");
  const again = useListsAgain();
  const said = useSaid();
  const ask = useAsk();
  const before = useBackupBefore();
  const hasBlueBook = lists !== undefined && prefOf(lists.Prefs, "AllowedFeeSchedsAutomate") === blueBook;
  const own = type === "all" ? null : type;
  const all = lists?.FeeScheds ?? [];
  const rows = schedsIn(all, { type: own, withHidden, hasBlueBook });
  const mayEdit = may("FeeSchedEdit");

  const edit = (row?: FeeSched) =>
    lists &&
    void open(
      <SchedPanel
        key={row?.FeeSchedNum ?? 0}
        row={row}
        type={own}
        place={all.length}
        lists={lists}
        hasBlueBook={hasBlueBook}
        readOnly={!mayEdit}
        onClose={close}
      />,
    );
  const setOrder = async (keys: readonly number[]) => {
    const Items = placesOf(keys, all);
    if (Items.length > 0) said(await reorder.save({ Body: { Items } }));
    again("FeeScheds");
  };
  const sort = async () => {
    const text = "All fee schedules are put in order by type, and by name within each. Their order now is lost.";
    if (await ask({ title: "Sort all?", text, yes: "Sort" })) void setOrder(byTypeAndName(all));
  };
  const cleanUp = async () => {
    const text = "Delete allowed fee schedules that are not in use or that are attached to hidden insurance plans?";
    if (!(await ask({ title: "Clean up?", text, yes: "Delete them", isDanger: true }))) return;
    const saved = await clean.save({});
    said(saved, saved.ok ? `${saved.data.Count} unused fee schedules deleted.` : "");
    again("FeeScheds");
  };
  const hideUnused = async () => {
    const question = {
      title: "Hide the unused ones?",
      text: "Hide fee schedules that are not in use by insurance plans, patients, or providers? They come back one by one with Show Hidden.",
      yes: "Hide them",
    };
    if (!(await before("HideUnusedFeeSchedules", question))) return;
    const saved = await hide.save({});
    said(saved, saved.ok ? `${saved.data.Count} unused fee schedules hidden.` : "");
    again("FeeScheds");
  };
  return (
    <ListPage
      title="Fee Schedules"
      where="Setup > Account"
      about="Fees of single codes are in Lists > Procedure Codes."
      isReady={lists !== undefined}
      error={error}
      onRetry={refetch}
      allowed={missing("FeeSchedEdit")}
      onAdd={() => edit()}
      actions={
        <MenuButton
          label="More for fee schedules"
          entries={[
            { text: "Sort by type and name", ...missing("FeeSchedEdit"), onSelect: () => void sort() },
            { text: "Clean Up Allowed", ...missing("SecurityAdmin"), onSelect: () => void cleanUp() },
            { text: "Hide Unused", ...missing("SecurityAdmin"), onSelect: () => void hideUnused() },
          ]}
        >
          More
        </MenuButton>
      }
    >
      <div className={styles.sieve}>
        <Segments
          label="Type"
          most={6}
          value={type}
          segments={[{ value: "all" as const, text: "All" }, ...types]}
          onChange={setType}
        />
        <CheckField label="Show Hidden" checked={withHidden} onChange={setHidden} />
      </div>
      <EditList
        label="Fee schedules"
        rows={rows}
        columns={[
          { id: "name", head: "Description", kind: "show", show: (row) => row.Description },
          { id: "type", head: "Type", kind: "show", show: (row) => typeName(row.FeeSchedType) },
          {
            id: "global",
            head: "Fees",
            kind: "show",
            isExtra: true,
            show: (row) => (row.IsGlobal ? "Global" : "By clinic and provider"),
          },
          { id: "hidden", head: "Hidden", kind: "show", show: (row) => row.IsHidden && <Mark>Hidden</Mark> },
        ]}
        rowKey={(row) => row.FeeSchedNum}
        nameOf={(row) => row.Description}
        isQuiet={(row) => row.IsHidden}
        onOpen={edit}
        onOrder={mayEdit ? (keys) => void setOrder(orderIn(keysOf(all), keys)) : undefined}
      />
    </ListPage>
  );
}
