// SPDX-License-Identifier: AGPL-3.0-or-later
// Patient Field Defs (FormPatFieldDefs.cs, FormPatFieldDefEdit.cs, FrmPatFieldPickItem.xaml.cs): the practice's own fields of a patient.
import { useState } from "react";
import { ask as askApi } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { Link } from "../../../app/Link";
import { isPrefOn, prefOf, useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { SwitchField, TextField } from "../../../ui/Field";
import { faultText, useListsAgain, useSaid, versionShown } from "../asking";
import { EditList, SwitchCell } from "../EditList";
import styles from "../insurance/Insurance.module.css";
import { ListPage } from "../ListPage";
import tick from "../lists/Lists.module.css";
import { Opened } from "../Opened";
import { RecordPanel } from "../RecordPanel";
import {
  type Field,
  type FieldDraft,
  fieldBody,
  fieldFault,
  type Item,
  isOfCareCredit,
  mergeFault,
  ofItem,
  typeWords,
} from "./rules";

type Whole = Schemas["PatFieldDefWhole"];
const itemsOf = (whole: Whole | undefined): readonly Item[] =>
  (whole?.PickItems ?? []).map(({ PatFieldPickItemNum = 0, Name = "", Abbreviation = "", IsHidden = false }) => ({
    key: PatFieldPickItemNum,
    Name,
    Abbreviation,
    IsHidden,
  }));

export function PatientFields() {
  const { lists, error, refetch } = useLists("PatFieldDefs", "Prefs");
  const { missing, may } = useRights();
  const { open, close } = useSidePanel();
  const save = useSave("savePatFieldDef");
  const erase = useSave("deletePatFieldDef");
  const reorder = useSave("reorderPatFieldDefs");
  const preference = useSave("savePreferences");
  const again = useListsAgain();
  const ask = useAsk();
  const said = useSaid();
  const tell = useTell();
  const allowed = missing("Setup");
  const why = may("Setup") ? undefined : "You may look at it only.";
  const rows = (lists?.PatFieldDefs ?? []).toSorted((one, other) => one.ItemOrder - other.ItemOrder);
  const changedNow = () => again("PatFieldDefs", "PatFieldPickItems", "DisplayFields", "FieldDefLinks");

  const edit = (row?: Field) => {
    const shared = {
      others: rows.filter((one) => one !== row),
      readOnly: !may("Setup"),
      onSaved: changedNow,
      onClose: close,
    };
    void open(
      row ? (
        <Opened
          key={`${row.PatFieldDefNum} ${Date.now()}`}
          name="getPatFieldDefWhole"
          inputs={{ Path: { PatFieldDefNum: row.PatFieldDefNum } }}
          title="Edit Patient Field Def"
          about={row.FieldName}
          onClose={close}
        >
          {(whole, etag) => (
            <FieldPanel {...shared} whole={whole} etag={etag} remove={() => remove(row)} onAgain={() => edit(row)} />
          )}
        </Opened>
      ) : (
        <FieldPanel key={0} {...shared} whole={undefined} etag={null} />
      ),
    );
  };
  const remove = async (row: Field): Promise<string | null | undefined> => {
    const text = `${row.FieldName}. Not while a patient has a value in it: then it can be hidden.`;
    const Path = { PatFieldDefNum: row.PatFieldDefNum };
    // With its items, which the list doesn't show: read before the question.
    const { etag, fault } = await versionShown<object>(() => askApi("getPatFieldDefWhole", { Path }), row);
    if (fault) return fault;
    if (!(await ask({ title: "Delete this item?", text, yes: "Delete", isDanger: true }))) return undefined;
    const saved = await erase.save({ Path }, { etag });
    changedNow();
    return saved.ok ? null : faultText(saved.error);
  };
  const hide = async (row: Field, IsHidden: boolean) => {
    try {
      // It is saved with its items, so those go along as they are.
      const { data, etag } = await askApi("getPatFieldDefWhole", { Path: { PatFieldDefNum: row.PatFieldDefNum } });
      said(
        await save.save(
          { Body: { PatFieldDefNum: row.PatFieldDefNum, IsHidden, PickItems: itemsOf(data).map(ofItem) } },
          { etag },
        ),
      );
    } catch (wrong) {
      tell({ kind: "danger", text: faultText(wrong) });
    }
    changedNow();
  };
  const order = async (keys: readonly number[]) => {
    said(
      await reorder.save({
        Body: { Items: keys.map((PatFieldDefNum, ItemOrder) => ({ PatFieldDefNum, ItemOrder })) },
      }),
    );
    again("PatFieldDefs");
  };
  const name = "DisplayRenamedPatFields";
  const showOld = async (isOn: boolean) => {
    const ValueOld = prefOf(lists?.Prefs ?? [], name) || null;
    said(await preference.save({ Body: { Items: [{ PrefName: name, ValueString: isOn ? "1" : "0", ValueOld }] } }));
    again("Prefs");
  };
  return (
    <>
      <ListPage
        title="Patient Field Defs"
        where="Setup > Family / Insurance"
        about="A list of extra fields for patients. Once added here, their values are set in Family."
        isReady={lists !== undefined}
        error={error}
        onRetry={refetch}
        allowed={allowed}
        onAdd={() => edit()}
        actions={<Link to="/setup/patients/field-display">Field Display</Link>}
      >
        <EditList
          label="Patient field defs"
          rows={rows}
          rowKey={(row) => row.PatFieldDefNum}
          nameOf={(row) => row.FieldName}
          isQuiet={(row) => row.IsHidden}
          onOpen={edit}
          onOrder={may("Setup") ? (keys) => void order(keys) : undefined}
          columns={[
            { id: "name", head: "Field Name", kind: "show", show: (row) => row.FieldName },
            { id: "type", head: "Field Type", kind: "show", show: (row) => typeWords[row.FieldType] },
            {
              id: "hidden",
              head: "Hidden",
              width: "4.5rem",
              kind: "switch",
              isOn: (row) => row.IsHidden,
              why: () => why,
              onChange: (row, isOn) => void hide(row, isOn),
            },
          ]}
          menu={(row) => [
            {
              text: "Delete",
              isDanger: true,
              ...allowed,
              onSelect: () => void remove(row).then((fault) => fault && tell({ kind: "danger", text: fault })),
            },
          ]}
        />
      </ListPage>
      {lists && (
        <Card title="Old fields" level={3}>
          <SwitchField
            label="Display patient fields that have been renamed or hidden"
            checked={isPrefOn(lists.Prefs, name)}
            why={why}
            onChange={(isOn) => void showOld(isOn)}
          />
        </Card>
      )}
    </>
  );
}

function FieldPanel({
  whole,
  etag,
  others,
  readOnly,
  remove,
  onAgain,
  onSaved,
  onClose,
}: {
  whole: Whole | undefined;
  etag: string | null;
  others: readonly Field[];
  readOnly: boolean;
  remove?: () => Promise<string | null | undefined>;
  /** Opens it anew, after two items were merged. */
  onAgain?: () => void;
  onSaved: () => void;
  onClose: () => void;
}) {
  const key = whole?.PatFieldDefNum ?? null;
  const stored = itemsOf(whole);
  const { save, isSaving } = useSave("savePatFieldDef");
  const merge = useSave("mergePatFieldPickItems");
  const ask = useAsk();
  const [fault, setFault] = useState<string | null>(null);
  const type = whole?.FieldType ?? "Text";
  const store = async (draft: FieldDraft) => {
    const saved = await save({ Body: fieldBody(draft, key) }, { etag });
    if (!saved.ok) return faultText(saved.error);
    onSaved();
    return null;
  };
  const erase = async () => {
    const wrong = await remove?.();
    if (wrong === null) onClose();
    else if (wrong) setFault(wrong);
  };
  const join = async (chosen: readonly Item[]) => {
    const wrong = mergeFault(chosen, stored);
    const [into, from] = chosen;
    if (wrong || !into || !from || key === null) return setFault(wrong);
    const text = `${into.Name}/${from.Name} is the new name, for every patient who has one of them. Once items have been merged, it is not possible to unmerge them. Continue?`;
    if (!(await ask({ title: "Merge these two?", text, yes: "Merge", isDanger: true }))) return;
    const Body = { PatFieldPickItemNumInto: into.key, PatFieldPickItemNumFrom: from.key };
    const saved = await merge.save({ Path: { PatFieldDefNum: key }, Body }, { etag });
    if (!saved.ok) return setFault(faultText(saved.error));
    onSaved();
    onAgain?.();
  };
  return (
    <RecordPanel<FieldDraft>
      title={key ? "Edit Patient Field Def" : "Add Patient Field Def"}
      about={key ? "A new name of the field or of an item is given to every patient's value too." : undefined}
      first={{
        FieldName: whole?.FieldName ?? "",
        FieldType: type,
        IsHidden: whole?.IsHidden ?? false,
        items: stored,
      }}
      readOnly={readOnly}
      faultOf={(draft) => fieldFault(draft, others)}
      onSave={store}
      isSaving={isSaving || merge.isSaving}
      onClose={onClose}
      buttons={() =>
        remove &&
        !readOnly && (
          <Button kind="danger" onPress={() => void erase()}>
            Delete
          </Button>
        )
      }
      fields={(draft) => {
        const isFull = draft.FieldType === "PickList" && draft.items.length > 0;
        return [
          { kind: "text", name: "FieldName", label: "Field Name", required: true },
          {
            kind: "choice",
            name: "FieldType",
            label: "Field Type",
            hint: isFull ? "Picklist must be empty to change type" : undefined,
            readOnly: isFull || (key !== null && isOfCareCredit(type)),
            choices: (Object.keys(typeWords) as Field["FieldType"][])
              .filter((value) => value !== "InCaseOfEmergency" || value === type)
              .map((value) => ({ value, text: typeWords[value] })),
          },
          { kind: "switch", name: "IsHidden", label: "Hidden" },
          {
            kind: "own",
            label: "items",
            isOff: draft.FieldType !== "PickList",
            show: (_, set) => (
              <Items
                items={draft.items}
                readOnly={readOnly}
                onChange={(items) => set({ items })}
                onMerge={key === null ? undefined : (chosen) => void join(chosen)}
              />
            ),
          },
        ];
      }}
    >
      {fault && <p role="alert">{fault}</p>}
    </RecordPanel>
  );
}

function Items({
  items,
  readOnly,
  onChange,
  onMerge,
}: {
  items: readonly Item[];
  readOnly: boolean;
  onChange: (items: readonly Item[]) => void;
  onMerge: ((chosen: readonly Item[]) => void) | undefined;
}) {
  const [marked, setMarked] = useState<ReadonlySet<number>>(new Set());
  const why = readOnly ? "You may look at it only." : undefined;
  const put = (item: Item, change: Partial<Item>) =>
    onChange(items.map((one) => (one === item ? { ...one, ...change } : one)));
  const nameOf = ({ Name, key }: Item) => Name || `new item ${-key}`;
  const mark = (key: number) => {
    const next = new Set(marked);
    if (!next.delete(key)) next.add(key);
    setMarked(next);
  };
  const add = () =>
    onChange([
      ...items,
      { key: Math.min(0, ...items.map(({ key }) => key)) - 1, Name: "", Abbreviation: "", IsHidden: false },
    ]);
  return (
    <section aria-label="Pick list" className={styles.stack}>
      <h3>Pick list</h3>
      {items.length > 0 && (
        <EditList
          label="Pick list"
          rows={items}
          rowKey={({ key }) => key}
          nameOf={nameOf}
          isQuiet={({ IsHidden }) => IsHidden}
          onOrder={
            readOnly ? undefined : (keys) => onChange(keys.flatMap((key) => items.filter((one) => one.key === key)))
          }
          columns={[
            ...(onMerge && !readOnly
              ? ([
                  {
                    id: "mark",
                    head: "Select",
                    width: "3.5rem",
                    kind: "show",
                    show: (item: Item) => (
                      <input
                        type="checkbox"
                        className={tick.tick}
                        aria-label={`Select ${nameOf(item)}`}
                        checked={marked.has(item.key)}
                        onChange={() => mark(item.key)}
                      />
                    ),
                  },
                ] as const)
              : []),
            {
              id: "name",
              head: "Item Name",
              kind: "show",
              show: (item) => (
                <TextField
                  label={`Name of ${nameOf(item)}`}
                  labelHidden
                  maxLength={255}
                  readOnly={readOnly}
                  value={item.Name}
                  onChange={(Name) => put(item, { Name })}
                />
              ),
            },
            {
              id: "abbr",
              head: "Abbr",
              width: "4.5rem",
              kind: "show",
              show: (item) => (
                <TextField
                  label={`Abbreviation of ${nameOf(item)}`}
                  labelHidden
                  maxLength={255}
                  readOnly={readOnly}
                  value={item.Abbreviation}
                  onChange={(Abbreviation) => put(item, { Abbreviation })}
                />
              ),
            },
            {
              id: "hidden",
              head: "Hidden",
              width: "4.5rem",
              kind: "show",
              show: (item) => (
                <SwitchCell
                  name={`Hidden: ${nameOf(item)}`}
                  isOn={item.IsHidden}
                  why={why}
                  onChange={(IsHidden) => put(item, { IsHidden })}
                />
              ),
            },
          ]}
          {...(!readOnly && {
            menu: (item: Item) => [
              { text: "Take it away", isDanger: true, onSelect: () => onChange(items.filter((one) => one !== item)) },
            ],
          })}
        />
      )}
      {!readOnly && (
        <div className={styles.line}>
          <Button icon="add" onPress={add}>
            Add an item
          </Button>
          {onMerge && marked.size > 0 && (
            <Button onPress={() => onMerge(items.filter(({ key }) => marked.has(key)))}>Merge the selected two</Button>
          )}
        </div>
      )}
    </section>
  );
}
