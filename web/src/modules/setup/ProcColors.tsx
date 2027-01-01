// SPDX-License-Identifier: AGPL-3.0-or-later
// Procedure colors of the appointment book (FormProcApptColors.cs, FormProcApptColorEdit.cs): the words of a range of codes in a color of
// their own, and since when.
import { type ListRows, useLists } from "../../app/lists";
import { useTell } from "../../app/notice";
import { useSidePanel } from "../../app/panel";
import { useRights } from "../../app/rights";
import { Button } from "../../ui/Button";
import { useAsk } from "../../ui/Dialog";
import { Empty } from "../../ui/States";
import { toField } from "./colors";
import { EditList } from "./EditList";
import { ListPage } from "./ListPage";
import { RecordPanel } from "./RecordPanel";
import styles from "./Setup.module.css";
import { changed, type Table, useTable } from "./table";

type Color = ListRows["ProcApptColors"];
const table: Table<"ProcApptColorNum"> = {
  lists: ["ProcApptColors"],
  key: "ProcApptColorNum",
  get: "getProcApptColor",
  create: "createProcApptColor",
  update: "updateProcApptColor",
  remove: "deleteProcApptColor",
};
const black = -0x1000000;

export function ProcColors() {
  const { lists, error, refetch } = useLists("ProcApptColors");
  const { missing, may } = useRights();
  const { open, close } = useSidePanel();
  const { save, remove, isSaving } = useTable<"ProcApptColorNum", Color>(table);
  const tell = useTell();
  const ask = useAsk();
  const allowed = missing("Setup");
  const readOnly = !may("Setup");
  const rows = lists?.ProcApptColors ?? [];
  const erase = async (row: Color) => {
    const text = `${row.CodeRange}. Its procedures have the usual color again.`;
    if (!(await ask({ title: "Delete this procedure color range?", text, yes: "Delete", isDanger: true }))) return;
    const fault = await remove(row);
    if (fault) return tell({ kind: "danger", text: fault });
    close();
  };
  const edit = (row?: Color) =>
    void open(
      <RecordPanel
        key={row?.ProcApptColorNum ?? 0}
        title={row ? "Edit Proc Appt Color" : "Add Proc Appt Color"}
        first={{
          CodeRange: row?.CodeRange ?? "",
          ColorText: row?.ColorText ?? black,
          ShowPreviousDate: row?.ShowPreviousDate ?? false,
        }}
        readOnly={readOnly}
        isSaving={isSaving}
        faultOf={({ CodeRange }) => (CodeRange.trim() ? null : "Code range cannot be blank.")}
        onSave={(draft) => save(row, row ? changed(draft, row) : draft)}
        onClose={close}
        buttons={() =>
          row &&
          !readOnly && (
            <Button kind="danger" onPress={() => void erase(row)}>
              Delete
            </Button>
          )
        }
        fields={() => [
          {
            kind: "text",
            name: "CodeRange",
            label: "Code Range",
            hint: "Codes and ranges with commas, without spaces: EX001,EX110-EX190",
            required: true,
            maxLength: 255,
          },
          { kind: "color", name: "ColorText", label: "Text Color" },
          { kind: "switch", name: "ShowPreviousDate", label: "Show previous date" },
        ]}
      />,
    );
  return (
    <ListPage
      title="Proc Colors"
      where="Setup > Appointments"
      about="Where a view shows the procedures in their colors, those of a range have this one."
      isReady={lists !== undefined}
      error={error}
      onRetry={refetch}
      allowed={allowed}
      onAdd={() => edit()}
    >
      {rows.length === 0 ? (
        <Empty title="There are no colors yet" />
      ) : (
        <EditList
          label="Proc Colors"
          rows={rows}
          rowKey={(row) => row.ProcApptColorNum}
          nameOf={(row) => row.CodeRange}
          onOpen={edit}
          columns={[
            { id: "range", head: "Code Range", kind: "show", show: (row) => row.CodeRange },
            {
              id: "color",
              head: "Text Color",
              kind: "show",
              show: (row) => <i className={styles.swatch} style={{ backgroundColor: toField(row.ColorText) }} />,
            },
            {
              id: "date",
              head: "Previous date",
              kind: "show",
              show: (row) => (row.ShowPreviousDate ? "Shown" : ""),
            },
          ]}
          menu={(row) => [{ text: "Delete", isDanger: true, ...allowed, onSelect: () => void erase(row) }]}
        />
      )}
    </ListPage>
  );
}
