// SPDX-License-Identifier: AGPL-3.0-or-later
// Alert Categories (FormAlertCategorySetup.cs, FrmAlertCategoryEdit.xaml.cs): which alerts belong together. Users subscribe to categories.

import { ask as read } from "../../../api/client";
import { useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { CheckField } from "../../../ui/Field";
import { Loading } from "../../../ui/States";
import { faultText, useListsAgain, versionShown } from "../asking";
import { changedSince, useNewest } from "../draft";
import { type EditColumn, EditList } from "../EditList";
import { RecordPanel } from "../RecordPanel";
import { alertTypes } from "./alertTypes";
import styles from "./Security.module.css";

export function Alerts() {
  const { lists } = useLists("AlertCategories", "AlertCategoryLinks");
  const newest = useNewest(lists);
  const { missing } = useRights();
  const { open, close } = useSidePanel();
  const { save } = useSave("saveAlertCategory");
  const copy = useSave("copyAlertCategory");
  const erase = useSave("deleteAlertCategory");
  const again = useListsAgain();
  const ask = useAsk();
  const tell = useTell();
  if (!lists) return <Loading />;
  type Category = (typeof lists.AlertCategories)[number];
  const allowed = missing("SecurityAdmin");
  const mayNot = Boolean(allowed.needs || allowed.why);
  const typesOf = ({ AlertCategoryNum }: Category) =>
    lists.AlertCategoryLinks.filter((one) => one.AlertCategoryNum === AlertCategoryNum).map(
      ({ AlertType }) => AlertType,
    );
  const refresh = () => again("AlertCategories", "AlertCategoryLinks");
  /** What was shown has to be there still: the name by its version, and the types in the list beside it. */
  const versionOf = async (category: Category) => {
    const Path = { AlertCategoryNum: category.AlertCategoryNum };
    const version = await versionShown<object>(() => read("getAlertCategory", { Path }), category);
    const types = (newest()?.AlertCategoryLinks ?? [])
      .filter((one) => one.AlertCategoryNum === category.AlertCategoryNum)
      .map(({ AlertType }) => AlertType);
    return version.fault || types.join() === typesOf(category).join() ? version : { etag: null, fault: changedSince };
  };
  const copied = async (category: Category) => {
    const saved = await copy.save({ Path: { AlertCategoryNum: category.AlertCategoryNum } });
    refresh();
    tell(
      saved.ok
        ? { kind: "done", text: `${saved.data.Description} is there.` }
        : { kind: "danger", text: faultText(saved.error) },
    );
  };
  const edit = (category: Category) => {
    const isOwn = !category.IsHQCategory;
    const Path = { AlertCategoryNum: category.AlertCategoryNum };
    const remove = async () => {
      if (
        !(await ask({
          title: `Delete ${category.Description}?`,
          text: "Are you sure you would like to delete this?",
          yes: "Delete",
          isDanger: true,
        }))
      )
        return;
      const { etag, fault } = await versionOf(category);
      const saved = fault ? null : await erase.save({ Path }, { etag });
      refresh();
      if (saved?.ok) close();
      else tell({ kind: "danger", text: fault ?? faultText(saved?.error) });
    };
    void open(
      <RecordPanel
        key={category.AlertCategoryNum}
        title="Edit Alert Category"
        about={isOwn ? undefined : "You can only edit custom alert categories. A copy of this one can be changed."}
        first={{ Description: category.Description, types: typesOf(category) }}
        readOnly={mayNot || !isOwn}
        faultOf={() => null}
        onClose={close}
        onSave={async ({ Description, types }) => {
          try {
            const { etag, fault } = await versionOf(category);
            if (fault) return fault;
            // Those that it had: `versionOf` has seen that they still are.
            const ShownAlertTypes = typesOf(category);
            const saved = await save(
              { Path, Body: { Description, AlertTypes: [...types], ShownAlertTypes } },
              { etag },
            );
            refresh();
            return saved.ok ? null : faultText(saved.error);
          } catch (error) {
            return faultText(error);
          }
        }}
        buttons={() =>
          isOwn &&
          !mayNot && (
            <Button kind="danger" onPress={() => void remove()}>
              Delete
            </Button>
          )
        }
        fields={(draft) => [
          { kind: "text", name: "Description", label: "Description" },
          {
            kind: "own",
            label: "types",
            show: (_, set) => (
              <fieldset className={styles.ticks}>
                <legend>Alert Types</legend>
                {alertTypes.map(({ value, text }) => (
                  <CheckField
                    key={value}
                    label={text}
                    checked={draft.types.includes(value)}
                    readOnly={mayNot || !isOwn}
                    onChange={(isOn) =>
                      set({ types: isOn ? [...draft.types, value] : draft.types.filter((one) => one !== value) })
                    }
                  />
                ))}
              </fieldset>
            ),
          },
        ]}
      />,
    );
  };
  const columns: readonly EditColumn<Category>[] = [
    { id: "name", head: "Description", kind: "show", show: (one) => one.Description },
    { id: "count", head: "Alert Types", width: "8rem", kind: "show", show: (one) => typesOf(one).length },
  ];
  const draw = (title: string, rows: readonly Category[], word: string) => (
    <Card title={title}>
      {rows.length === 0 ? (
        <p>None yet. Copy one of the internal ones.</p>
      ) : (
        <EditList
          label={title}
          rows={rows}
          columns={columns}
          rowKey={(one) => one.AlertCategoryNum}
          nameOf={(one) => one.Description}
          onOpen={edit}
          menu={(one) => [
            { text: "Edit", icon: "edit", onSelect: () => edit(one) },
            { text: word, ...allowed, onSelect: () => void copied(one) },
          ]}
        />
      )}
    </Card>
  );
  return (
    <>
      {draw(
        "Custom",
        lists.AlertCategories.filter((one) => !one.IsHQCategory),
        "Duplicate",
      )}
      {draw(
        "Internal",
        lists.AlertCategories.filter((one) => one.IsHQCategory),
        "Copy",
      )}
    </>
  );
}
