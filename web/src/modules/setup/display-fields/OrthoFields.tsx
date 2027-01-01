// SPDX-License-Identifier: AGPL-3.0-or-later
// The fields of the ortho chart (FormDisplayFieldsOrthoChart.cs, FormDisplayFieldOrthoEdit.cs): each tab has its own, and one may stand on several.
import { useLayoutEffect, useRef, useState } from "react";
import { ask as askApi } from "../../../api/client";
import { useApi } from "../../../app/data";
import { type Lists, useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSidePanel, useUnsaved } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { NoteField, TextField } from "../../../ui/Field";
import { Segments } from "../../../ui/Segments";
import { Loading, Nothing } from "../../../ui/States";
import { faultText, useListsAgain } from "../asking";
import { EditList } from "../EditList";
import { RecordPanel } from "../RecordPanel";
import setup from "../Setup.module.css";
import styles from "./DisplayFields.module.css";
import { OrthoTabs } from "./OrthoTabs";
import {
  type Field,
  fieldFault,
  isOnOther,
  joinedOrtho,
  leastWidth,
  type Ortho,
  orthoBody,
  orthoFault,
  orthoOf,
  type Placed,
  typeOf,
  widthFault,
  withField,
  withLineMoved,
} from "./rules";

type Practice = Lists<"DisplayFields" | "OrthoChartTabs" | "OrthoChartTabLinks">;
const names = { Query: { Kind: "OrthoChartField" as const } };

export function OrthoFields() {
  const { lists, error } = useLists("DisplayFields", "OrthoChartTabs", "OrthoChartTabLinks");
  const { may } = useRights();
  const inUse = useApi("listRecordUses", names, { isOn: may("Setup") });
  const trouble = error ?? inUse.error;
  if (trouble) return <p role="alert">{faultText(trouble)}</p>;
  if (!lists || (may("Setup") && !inUse.data)) return <Loading />;
  const fieldNames = (inUse.data?.data.FieldNames ?? []).map(({ FieldName }) => FieldName);
  return <Editor lists={lists} names={fieldNames} />;
}

function Editor({ lists, names: fieldNames }: { lists: Practice; names: readonly string[] }) {
  const allTabs = lists.OrthoChartTabs.toSorted((one, other) => one.ItemOrder - other.ItemOrder);
  const tabs = allTabs.filter(({ IsHidden }) => !IsHidden);
  const stored = orthoOf(lists.DisplayFields, tabs, lists.OrthoChartTabLinks, fieldNames);
  // Nothing of it until one changes something; then all of it, so that a list read anew takes nothing away.
  const [draft, setDraft] = useState<{ base: Ortho; mine: Ortho; both: readonly string[] } | null>(null);
  const [wanted, setWanted] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [fault, setFault] = useState<string | null>(null);
  const { save, isSaving } = useSave("saveOrthoChartColumns");
  const { missing, may } = useRights();
  const { open, close } = useSidePanel();
  const again = useListsAgain();
  const ask = useAsk();
  const tell = useTell();
  const allowed = missing("Setup");
  const readOnly = !may("Setup");
  useUnsaved(draft !== null);

  // With what somebody else has stored meanwhile, a tab that was made or shown again among it.
  const tabNames = Object.fromEntries(tabs.map((one) => [one.OrthoChartTabNum, one.TabName]));
  const joined = draft && joinedOrtho(draft.base, draft.mine, stored, tabNames);
  const ortho: Ortho = joined?.ortho ?? stored;
  const both = [...new Set([...(draft?.both ?? []), ...(joined?.both ?? [])])];
  const tab = tabs.find(({ OrthoChartTabNum }) => OrthoChartTabNum === wanted) ?? tabs[0];
  if (!tab) return <p role="alert">The ortho chart has no tab that shows.</p>;
  const key = tab.OrthoChartTabNum;
  const placed = ortho.tabs[key] ?? [];
  const fieldOf = (number: number) => ortho.fields.find((one) => one.key === number);
  const rows = placed.flatMap((one) => {
    const field = fieldOf(one.field);
    return field ? [{ ...one, of: field }] : [];
  });
  const left = ortho.fields.filter((one) => !placed.some(({ field }) => field === one.key));
  const put = (next: Ortho) => {
    setDraft({ base: stored, mine: next, both });
    setFault(null);
  };
  const place = (next: readonly Placed[]) => put({ ...ortho, tabs: { ...ortho.tabs, [key]: next } });
  const add = (text: string) => {
    const added = withField(ortho, key, text);
    if (added.fault !== null) return setFault(added.fault);
    put(added.ortho);
    setName("");
  };
  const remove = async (field: Field) => {
    if (field.key > 0 && !isOnOther(ortho, key, field.key)) {
      try {
        const { data } = await askApi("listRecordUses", {
          Query: { Kind: "OrthoChartField", FieldName: field.Description },
        });
        const text = `You should not remove ${field.Description} because it's already in use by patients. What they have in it stays. Remove anyway?`;
        const isUsed = data.Uses.some(({ Count }) => Count > 0);
        if (isUsed && !(await ask({ title: "In use", text, yes: "Remove", isDanger: true }))) return;
      } catch (error) {
        return tell({ kind: "danger", text: faultText(error) });
      }
    }
    place(placed.filter((one) => one.field !== field.key));
  };
  const store = async () => {
    const wrong = orthoFault(ortho);
    setFault(wrong);
    if (wrong) return;
    const saved = await save({
      Body: orthoBody(
        ortho,
        tabs.map((one) => one.OrthoChartTabNum),
      ),
    });
    if (!saved.ok) return setFault(faultText(saved.error));
    again("DisplayFields", "OrthoChartTabs", "OrthoChartTabLinks");
    setDraft(null);
  };
  const edit = (row: Placed & { of: Field }) =>
    void open(
      <FieldPanel
        key={`${key} ${row.field}`}
        field={row.of}
        width={row.width || row.of.ColumnWidth}
        others={ortho.fields}
        readOnly={readOnly}
        onClose={close}
        onDone={(field, width) =>
          put({
            fields: ortho.fields.map((one) => (one.key === field.key ? field : one)),
            tabs: {
              ...ortho.tabs,
              [key]: placed.map((one) =>
                one.field === field.key ? { ...one, width: width === field.ColumnWidth ? 0 : width } : one,
              ),
            },
          })
        }
      />,
      { keepsPage: true },
    );
  return (
    <>
      <div className={styles.head}>
        <div>
          <h2>Ortho Chart</h2>
          <p className={setup.quiet}>Setup &gt; Display Fields. Each tab has its own fields.</p>
          {readOnly && <p className={setup.quiet}>You may look at it only.</p>}
        </div>
        <Button
          {...allowed}
          onPress={() => void open(<OrthoTabs key="tabs" tabs={allTabs} onClose={close} />, { keepsPage: true })}
        >
          Ortho Chart Tabs
        </Button>
        <Button
          kind="primary"
          busy={isSaving}
          {...allowed}
          {...(!draft && { why: "Nothing has changed" })}
          onPress={() => void store()}
        >
          Save
        </Button>
      </div>
      <div>
        <Segments
          label="Tab"
          value={key}
          segments={tabs.map((one) => ({ value: one.OrthoChartTabNum, text: one.TabName }))}
          onChange={setWanted}
        />
      </div>
      {fault && <p role="alert">{fault}</p>}
      {both.length > 0 && (
        <Bar kind="warning" actions={<Button onPress={() => setDraft(null)}>Show theirs</Button>}>
          Somebody else has changed {both.join(", ")} meanwhile, too. Yours stands here: saved, it takes the place of
          theirs. Theirs takes away all that you have changed.
        </Bar>
      )}
      <div className={styles.beside}>
        <Card title={`Fields Showing in ${tab.TabName}`} level={3}>
          <p className={setup.quiet}>Drag to move, click to change.</p>
          {rows.length === 0 ? (
            <Nothing>None yet. Choose them from those at the right, or write a new one.</Nothing>
          ) : (
            <EditList
              label="Fields showing"
              rows={rows}
              rowKey={({ field }) => field}
              nameOf={({ of }) => of.Description}
              onOpen={edit}
              onOrder={
                readOnly
                  ? undefined
                  : (keys) => place(keys.flatMap((field) => placed.filter((one) => one.field === field)))
              }
              columns={[
                { id: "name", head: "Description", kind: "show", show: ({ of }) => of.Description },
                { id: "override", head: "Override", kind: "show", show: ({ of }) => of.DescriptionOverride },
                { id: "type", head: "Type", kind: "show", show: ({ of }) => typeOf(of) },
                { id: "width", head: "Width", kind: "show", show: ({ width, of }) => width || of.ColumnWidth },
              ]}
              {...(!readOnly && {
                menu: (row: Placed & { of: Field }) => [
                  { text: "Take it away", isDanger: true, onSelect: () => void remove(row.of) },
                ],
              })}
            />
          )}
        </Card>
        <Card title="Available Fields" level={3}>
          {!readOnly && (
            <div className={styles.fresh}>
              <TextField label="New Field" value={name} maxLength={255} onChange={setName} />
              <Button {...(!name.trim() && { why: "Write its name first" })} onPress={() => add(name.trim())}>
                Add
              </Button>
            </div>
          )}
          <ul className={styles.available}>
            {left.map((one) => (
              <li key={one.key}>
                <Button kind="subtle" icon="add" {...allowed} onPress={() => add(one.Description)}>
                  {one.Description}
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}

interface FieldDraft {
  Description: string;
  DescriptionOverride: string;
  width: string;
  type: "Text" | "Pick List" | "Signature" | "Provider";
  PickList: string;
}

/** The entries of a pick list. Up and Down move the line in which the cursor stands. */
function PickLines({
  value,
  readOnly,
  onChange,
}: {
  value: string;
  readOnly: boolean;
  onChange: (value: string) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  /** Where the cursor goes once the lines have changed places. */
  const next = useRef<number | null>(null);
  const area = () => box.current?.querySelector("textarea");
  useLayoutEffect(() => {
    if (next.current === null || !value) return;
    area()?.setSelectionRange(next.current, next.current);
    next.current = null;
  });
  const move = (by: -1 | 1) => {
    const moved = withLineMoved(value, area()?.selectionStart ?? 0, by);
    next.current = moved.at;
    area()?.focus();
    onChange(moved.text);
  };
  const why = value.includes("\n") ? {} : { why: "Write two entries or more." };
  return (
    <div ref={box}>
      <NoteField
        label="Pick List"
        hint="One entry per line, in the order in which they are offered"
        rows={8}
        value={value}
        readOnly={readOnly}
        onChange={onChange}
      />
      {!readOnly && (
        <div className={styles.fresh}>
          <Button icon="up" {...why} onPress={() => move(-1)}>
            Line up
          </Button>
          <Button icon="down" {...why} onPress={() => move(1)}>
            Line down
          </Button>
        </div>
      )}
    </div>
  );
}

/** What is changed here counts once the page is saved. */
function FieldPanel({
  field,
  width,
  others,
  readOnly,
  onDone,
  onClose,
}: {
  field: Field;
  width: number;
  others: readonly Field[];
  readOnly: boolean;
  onDone: (field: Field, width: number) => void;
  onClose: () => void;
}) {
  const ask = useAsk();
  const fieldOf = ({ width: _, type, ...draft }: FieldDraft): Field => ({
    ...field,
    ...draft,
    InternalName: type === "Signature" || type === "Provider" ? type : "",
    PickList: type === "Pick List" ? draft.PickList.replaceAll(/\r?\n/g, "\r\n") : "",
  });
  return (
    <RecordPanel<FieldDraft>
      title="Edit Ortho Display Field"
      about="Saved with the page."
      first={{
        Description: field.Description,
        DescriptionOverride: field.DescriptionOverride,
        width: String(width),
        type: typeOf(field),
        PickList: field.PickList.replaceAll("\r\n", "\n"),
      }}
      readOnly={readOnly}
      faultOf={(draft) =>
        fieldFault(fieldOf(draft), draft.type === "Pick List", others) ??
        (widthFault(draft.width) && "The width is 1 to 2000.")
      }
      onSave={async (draft) => {
        onDone(fieldOf(draft), Number(draft.width));
        return null;
      }}
      onClose={onClose}
      fields={(draft) => [
        {
          kind: "text",
          name: "Description",
          label: "Internal Name",
          hint: "The charts of patients name it by this",
          required: true,
          maxLength: 255,
        },
        {
          kind: "text",
          name: "DescriptionOverride",
          label: "Display Name",
          hint: "Optional: this is what shows",
          maxLength: 255,
        },
        {
          kind: "text",
          name: "width",
          label: "Column Width",
          hint: `On this tab only. The name needs ${leastWidth(draft.DescriptionOverride || draft.Description)}`,
          isNumber: true,
          maxLength: 4,
        },
        {
          kind: "own",
          label: "type",
          show: (_, set) => (
            <div>
              <Segments
                label="Type"
                value={draft.type}
                segments={(["Text", "Pick List", "Signature", "Provider"] as const).map((value) => ({
                  value,
                  text: value,
                }))}
                onChange={(type) => {
                  if (readOnly) return;
                  if (type === "Pick List" || !draft.PickList) return set({ type });
                  const text = "Pick list will be cleared. Continue?";
                  void ask({ title: "Another type?", text, yes: "Continue", isCareful: true }).then(
                    (isSure) => isSure && set({ type, PickList: "" }),
                  );
                }}
              />
            </div>
          ),
        },
        {
          kind: "own",
          label: "list",
          isOff: draft.type !== "Pick List",
          show: (_, set) => (
            <PickLines value={draft.PickList} readOnly={readOnly} onChange={(PickList) => set({ PickList })} />
          ),
        },
      ]}
    />
  );
}
