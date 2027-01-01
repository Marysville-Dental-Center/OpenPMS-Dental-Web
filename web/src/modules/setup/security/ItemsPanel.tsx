// SPDX-License-Identifier: AGPL-3.0-or-later
// Two permissions are given item by item: which reports a group may run, and which adjustment types it may not use (FormReportSetup.cs,
// FormDefinitionPicker.cs).
import { defsOf } from "../../../app/lists";
import { useSave } from "../../../app/saving";
import { CheckField, SwitchField } from "../../../ui/Field";
import { faultText, useListsAgain } from "../asking";
import { RecordPanel } from "../RecordPanel";
import type { Change, GroupLists } from "./Groups";
import styles from "./Security.module.css";
import { areAll, type OfItems } from "./tree";

interface Draft {
  isAll: boolean;
  chosen: readonly number[];
}

export function ItemsPanel({
  permission,
  group,
  lists,
  chosen,
  onDeny,
  onSaved,
  onClose,
}: {
  permission: OfItems;
  group: GroupLists["UserGroups"][number];
  lists: GroupLists;
  /** 0 is all of them. */
  chosen: readonly number[];
  onDeny: (change: Change) => Promise<string | null>;
  onSaved: () => void;
  onClose: () => void;
}) {
  const { save, isSaving } = useSave("setItemPermissions");
  const again = useListsAgain();
  const isReports = permission === "Reports";
  const rows = isReports
    ? lists.DisplayReports.filter((one) => !one.IsHidden || chosen.includes(one.DisplayReportNum)).map((one) => ({
        value: one.DisplayReportNum,
        text: one.Description,
      }))
    : defsOf(lists.Defs, "AdjTypes", { withHidden: true }).map((one) => ({
        value: one.DefNum,
        text: one.IsHidden ? `${one.ItemName} (hidden)` : one.ItemName,
      }));
  const first: Draft = { isAll: chosen.includes(0), chosen: chosen.filter((one) => one !== 0) };
  const store = async (draft: Draft): Promise<string | null> => {
    if (!isReports) {
      const isAll =
        draft.isAll ||
        areAll(
          new Set(draft.chosen),
          rows.map(({ value }) => value),
        );
      return onDeny(isAll ? { AreAllAdjustmentTypesDenied: true } : { DeniedAdjustmentTypes: [...draft.chosen] });
    }
    const Group = {
      UserGroupNum: group.UserGroupNum,
      FKeys: draft.isAll ? [] : [...draft.chosen],
      IsAll: draft.isAll,
      FKeysOld: first.isAll ? [] : [...first.chosen],
      IsAllOld: first.isAll,
    };
    const saved = await save({ Body: { PermType: "Reports", Groups: [Group] } });
    if (!saved.ok) return faultText(saved.error);
    again("GroupPermissions");
    onSaved();
    return null;
  };
  return (
    <RecordPanel<Draft>
      title={isReports ? "Reports" : "Adjustment types denied"}
      about={group.Description}
      first={first}
      faultOf={() => null}
      onSave={store}
      isSaving={isSaving}
      onClose={onClose}
      fields={(draft) => [
        {
          kind: "own",
          label: "items",
          show: (_, set) => (
            <>
              <SwitchField
                label="All"
                hint="Those that are added later too"
                checked={draft.isAll}
                onChange={(isAll) => set({ isAll })}
              />
              <fieldset className={styles.ticks}>
                <legend className="only-read">Single ones</legend>
                {rows.map(({ value, text }) => (
                  <CheckField
                    key={value}
                    label={text}
                    checked={draft.isAll || draft.chosen.includes(value)}
                    readOnly={draft.isAll}
                    onChange={(isOn) =>
                      set({ chosen: isOn ? [...draft.chosen, value] : draft.chosen.filter((one) => one !== value) })
                    }
                  />
                ))}
              </fieldset>
            </>
          ),
        },
      ]}
    />
  );
}
