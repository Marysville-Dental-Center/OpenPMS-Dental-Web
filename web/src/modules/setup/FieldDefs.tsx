// SPDX-License-Identifier: AGPL-3.0-or-later
// Appointment Field Defs (FormApptFieldDefs.cs, FrmApptFieldDefEdit): what the practice writes down at each appointment besides its note.
import type { Schemas } from "../../api/types";
import { Link } from "../../app/Link";
import { type ListRows, useLists } from "../../app/lists";
import { useTell } from "../../app/notice";
import { useSidePanel } from "../../app/panel";
import { useRights } from "../../app/rights";
import { useSave } from "../../app/saving";
import { useAsk } from "../../ui/Dialog";
import { Empty } from "../../ui/States";
import { faultText, useListsAgain } from "./asking";
import { type EditColumn, EditList } from "./EditList";
import { ListPage } from "./ListPage";
import { nextOrder } from "./order";
import { RecordPanel } from "./RecordPanel";
import { changed, type Table, useTable } from "./table";

type Def = ListRows["ApptFieldDefs"];
const table: Table<"ApptFieldDefNum"> = {
  lists: ["ApptFieldDefs"],
  key: "ApptFieldDefNum",
  get: "getApptFieldDef",
  create: "createApptFieldDef",
  update: "updateApptFieldDef",
  remove: "deleteApptFieldDef",
};

export interface FieldDraft {
  FieldName: string;
  FieldType: Schemas["ApptFieldType"];
  PickList: string;
}

/** Two fields of one name couldn't be told apart; the database makes no difference between large and small letters. */
export function fieldFault(draft: FieldDraft, others: readonly Pick<Def, "FieldName">[]): string | null {
  if (!draft.FieldName.trim()) return "Please enter a field name.";
  if (others.some(({ FieldName }) => FieldName.toLowerCase() === draft.FieldName.trim().toLowerCase()))
    return "Field name currently being used.";
  return draft.FieldType === "PickList" && !draft.PickList.trim() ? "List cannot be blank." : null;
}

/** Each on its own line, as the program has them. */
export const linesOf = (pickList: string): readonly string[] =>
  pickList
    .split(/\r?\n/)
    .map((one) => one.trim())
    .filter(Boolean);

export function ApptFieldDefs() {
  const { lists, error, refetch } = useLists("ApptFieldDefs", "FieldDefLinks");
  const { missing } = useRights();
  const { open, close } = useSidePanel();
  const { save, remove, isSaving } = useTable<"ApptFieldDefNum", Def>(table);
  const reorder = useSave("reorderApptFieldDefs");
  const again = useListsAgain();
  const tell = useTell();
  const sure = useAsk();
  const allowed = missing("Setup");
  const rows = [...(lists?.ApptFieldDefs ?? [])].sort((one, other) => one.ItemOrder - other.ItemOrder);
  const edit = (row?: Def) => {
    const first: FieldDraft = {
      FieldName: row?.FieldName ?? "",
      FieldType: row?.FieldType ?? "Text",
      PickList: (row?.PickList ?? "").replace(/\r\n/g, "\n"),
    };
    void open(
      <RecordPanel
        title={row ? "Edit Appointment Field Def" : "New Appointment Field Def"}
        first={first}
        readOnly={Boolean(allowed.needs || allowed.why)}
        fields={({ FieldType }) => [
          { kind: "text", name: "FieldName", label: "Field Name", required: true },
          {
            kind: "choice",
            name: "FieldType",
            label: "Field Type",
            choices: [
              { value: "Text", text: "Text" },
              { value: "PickList", text: "Pick list" },
            ],
          },
          {
            kind: "note",
            name: "PickList",
            label: "The values",
            hint: "One Per Line",
            rows: 8,
            isOff: FieldType !== "PickList",
          },
        ]}
        faultOf={(draft) =>
          fieldFault(
            draft,
            rows.filter((one) => one !== row),
          )
        }
        onSave={(draft) => {
          // A text field keeps its old list, as the program does, so that it is there when the type is changed back.
          const { PickList, ...rest } = draft;
          const body = draft.FieldType === "PickList" ? { ...rest, PickList } : rest;
          const shown = row && { ...row, PickList: first.PickList };
          const Body = shown ? changed(body, shown) : body;
          const withLines = "PickList" in Body ? { ...Body, PickList: PickList.replace(/\n/g, "\r\n") } : Body;
          return save(row, row ? withLines : { ...withLines, ItemOrder: nextOrder(rows) });
        }}
        isSaving={isSaving}
        onClose={close}
      />,
    );
  };
  const erase = async (row: Def) => {
    const text = "It can't be undone. Where an appointment has something in it, it can't be deleted.";
    if (!(await sure({ title: `Delete ${row.FieldName}?`, text, yes: "Delete", isDanger: true }))) return;
    const fault = await remove(row);
    if (fault) tell({ kind: "danger", text: fault });
  };
  const order = async (numbers: readonly number[]) => {
    const Items = numbers.map((ApptFieldDefNum, ItemOrder) => ({ ApptFieldDefNum, ItemOrder }));
    const saved = await reorder.save({ Body: { Items } });
    if (!saved.ok) tell({ kind: "danger", text: faultText(saved.error) });
    again("ApptFieldDefs");
  };
  /** By Field Display, in the window of the appointment. */
  const isHidden = (row: Def) =>
    lists?.FieldDefLinks.some((one) => one.FieldDefType === "Appointment" && one.FieldDefNum === row.ApptFieldDefNum) ??
    false;
  const columns: readonly EditColumn<Def>[] = [
    { id: "name", head: "Field Name", kind: "show", show: (row) => row.FieldName },
    {
      id: "type",
      head: "Field Type",
      kind: "show",
      show: (row) => (row.FieldType === "PickList" ? "Pick list" : "Text"),
    },
    {
      id: "values",
      head: "The values",
      kind: "show",
      isExtra: true,
      show: (row) => (row.FieldType === "PickList" ? linesOf(row.PickList).join(", ") : ""),
    },
    { id: "hidden", head: "Is Hidden", kind: "show", show: (row) => (isHidden(row) ? "Hidden" : "") },
  ];
  return (
    <ListPage
      title="Appointment Field Defs"
      where="Setup > Appointments"
      about="What the practice writes down at each appointment besides its note."
      isReady={lists !== undefined}
      error={error}
      onRetry={refetch}
      allowed={allowed}
      onAdd={() => edit()}
      actions={<Link to="/setup/patients/field-display">Field Display</Link>}
    >
      {rows.length === 0 ? (
        <Empty title="There are no fields yet" />
      ) : (
        <EditList
          label="Appointment Field Defs"
          rows={rows}
          columns={columns}
          rowKey={(row) => row.ApptFieldDefNum}
          nameOf={(row) => row.FieldName}
          onOpen={edit}
          onOrder={allowed.needs || allowed.why ? undefined : (numbers) => void order(numbers)}
          menu={(row) => [
            { text: "Edit", icon: "edit", onSelect: () => edit(row) },
            { text: "Delete", icon: "remove", isDanger: true, ...allowed, onSelect: () => void erase(row) },
          ]}
        />
      )}
    </ListPage>
  );
}
