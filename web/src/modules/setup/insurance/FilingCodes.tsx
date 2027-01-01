// SPDX-License-Identifier: AGPL-3.0-or-later
// Insurance filing codes with their subtypes (FormInsFilingCodes.cs, FormInsFilingCodeEdit.cs, FrmInsFilingCodeSubtypeEdit.xaml.cs).
import { useState } from "react";
import { defsOf, type ListRows, useLists } from "../../../app/lists";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { TextField } from "../../../ui/Field";
import { useListsAgain, useSaid } from "../asking";
import { EditList } from "../EditList";
import { ListPage } from "../ListPage";
import { RecordPanel } from "../RecordPanel";
import { changed, type Table, useTable } from "../table";
import styles from "./Insurance.module.css";

type Code = ListRows["InsFilingCodes"];
type Subtype = ListRows["InsFilingCodeSubtypes"];
const codes: Table<"InsFilingCodeNum"> = {
  lists: ["InsFilingCodes", "InsFilingCodeSubtypes"],
  key: "InsFilingCodeNum",
  get: "getInsFilingCode",
  create: "createInsFilingCode",
  update: "updateInsFilingCode",
  remove: "deleteInsFilingCode",
};
const subtypes: Table<"InsFilingCodeSubtypeNum"> = {
  lists: ["InsFilingCodeSubtypes"],
  key: "InsFilingCodeSubtypeNum",
  get: "getInsFilingCodeSubtype",
  create: "createInsFilingCodeSubtype",
  update: "updateInsFilingCodeSubtype",
  remove: "deleteInsFilingCodeSubtype",
};

export function FilingCodes() {
  const { lists, error, refetch } = useLists("InsFilingCodes", "Defs");
  const { missing, may } = useRights();
  const { open, close } = useSidePanel();
  const reorder = useSave("reorderInsFilingCodes");
  const again = useListsAgain();
  const said = useSaid();
  const groups = defsOf(lists?.Defs ?? [], "InsuranceFilingCodeGroup", { withHidden: true });
  const rows = (lists?.InsFilingCodes ?? []).toSorted((one, other) => one.ItemOrder - other.ItemOrder);
  const edit = (row?: Code) =>
    void open(
      <CodePanel key={row?.InsFilingCodeNum ?? 0} row={row} groups={groups} readOnly={!may("Setup")} onClose={close} />,
    );
  const order = async (keys: readonly number[]) => {
    const Items = keys.map((InsFilingCodeNum, ItemOrder) => ({ InsFilingCodeNum, ItemOrder }));
    said(await reorder.save({ Body: { Items } }));
    again("InsFilingCodes");
  };
  return (
    <ListPage
      title="Insurance Filing Codes"
      where="Setup > Family / Insurance"
      isReady={lists !== undefined}
      error={error}
      onRetry={refetch}
      allowed={missing("Setup")}
      onAdd={() => edit()}
    >
      <EditList
        label="Insurance filing codes"
        rows={rows}
        rowKey={(row) => row.InsFilingCodeNum}
        nameOf={(row) => row.Descript}
        onOpen={edit}
        onOrder={may("Setup") ? (keys) => void order(keys) : undefined}
        columns={[
          { id: "name", head: "Description", kind: "show", show: (row) => row.Descript },
          {
            id: "group",
            head: "Group",
            kind: "show",
            show: (row) => groups.find(({ DefNum }) => DefNum === row.GroupType)?.ItemName,
          },
          { id: "code", head: "EclaimCode", kind: "show", show: (row) => row.EclaimCode },
        ]}
      />
    </ListPage>
  );
}

function CodePanel({
  row,
  groups,
  readOnly,
  onClose,
}: {
  row: Code | undefined;
  groups: readonly ListRows["Defs"][];
  readOnly: boolean;
  onClose: () => void;
}) {
  const { save, remove, isSaving } = useTable<"InsFilingCodeNum", Code>(codes);
  const ask = useAsk();
  const [fault, setFault] = useState<string | null>(null);
  const erase = async () => {
    if (!row) return;
    const text = `${row.Descript}, with its subtypes. Not while an insurance plan uses it.`;
    if (!(await ask({ title: "Delete this code?", text, yes: "Delete", isDanger: true }))) return;
    const wrong = await remove(row);
    if (wrong) setFault(wrong);
    else onClose();
  };
  return (
    <RecordPanel
      title={row ? "Edit Claim Filing Code" : "Add Claim Filing Code"}
      first={{
        Descript: row?.Descript ?? "",
        EclaimCode: row?.EclaimCode ?? "",
        GroupType: row?.GroupType ?? null,
        ExcludeOtherCoverageOnPriClaims: row?.ExcludeOtherCoverageOnPriClaims ?? false,
      }}
      readOnly={readOnly}
      faultOf={({ Descript, EclaimCode }) => {
        if (!Descript) return "Please enter a description.";
        return EclaimCode ? null : "Please enter an electronic claim code.";
      }}
      onSave={(draft) => save(row, row ? changed(draft, row) : draft)}
      isSaving={isSaving}
      onClose={onClose}
      buttons={() =>
        row &&
        !readOnly && (
          <Button kind="danger" onPress={() => void erase()}>
            Delete
          </Button>
        )
      }
      fields={() => [
        { kind: "text", name: "Descript", label: "Description", required: true },
        { kind: "text", name: "EclaimCode", label: "Eclaim Code", required: true, maxLength: 100 },
        {
          kind: "record",
          name: "GroupType",
          label: "Group",
          choices: groups
            .filter(({ IsHidden, DefNum }) => !IsHidden || DefNum === row?.GroupType)
            .map(({ DefNum, ItemName }) => ({ value: DefNum, text: ItemName })),
        },
        {
          kind: "switch",
          name: "ExcludeOtherCoverageOnPriClaims",
          label: "Exclude 'Other Coverage' on Primary Claims",
        },
      ]}
    >
      {fault && <p role="alert">{fault}</p>}
      {row ? <Subtypes code={row} readOnly={readOnly} /> : <p>Subtypes can be added when it is saved.</p>}
    </RecordPanel>
  );
}

/** They are saved at once, not with the code. */
function Subtypes({ code, readOnly }: { code: Code; readOnly: boolean }) {
  const { lists } = useLists("InsFilingCodeSubtypes");
  const { save, remove, isSaving } = useTable<"InsFilingCodeSubtypeNum", Subtype>(subtypes);
  const ask = useAsk();
  const [typed, setTyped] = useState("");
  const [fault, setFault] = useState<string | null>(null);
  const rows = (lists?.InsFilingCodeSubtypes ?? []).filter((one) => one.InsFilingCodeNum === code.InsFilingCodeNum);
  const add = async () => {
    const wrong = typed
      ? await save(undefined, { InsFilingCodeNum: code.InsFilingCodeNum, Descript: typed })
      : "Please enter a description.";
    setFault(wrong);
    if (!wrong) setTyped("");
  };
  const erase = async (row: Subtype) => {
    if (await ask({ title: "Delete?", text: row.Descript, yes: "Delete", isDanger: true })) setFault(await remove(row));
  };
  return (
    <section aria-label="Subtypes" className={styles.stack}>
      <h3>Subtypes</h3>
      {rows.length > 0 && (
        <EditList
          label="Subtypes"
          rows={rows}
          rowKey={(row) => row.InsFilingCodeSubtypeNum}
          nameOf={(row) => row.Descript}
          columns={[
            {
              id: "name",
              head: "Description",
              kind: "text",
              text: (row) => row.Descript,
              mayEdit: () => !readOnly,
              onSave: async (row, Descript) => (Descript ? save(row, { Descript }) : "Please enter a description."),
            },
          ]}
          {...(!readOnly && {
            menu: (row: Subtype) => [{ text: "Delete", isDanger: true, onSelect: () => void erase(row) }],
          })}
        />
      )}
      {!readOnly && (
        <div className={styles.line}>
          <TextField label="New subtype" value={typed} maxLength={255} onChange={setTyped} />
          <Button busy={isSaving} onPress={() => void add()}>
            Add the subtype
          </Button>
        </div>
      )}
      {fault && <p role="alert">{fault}</p>}
    </section>
  );
}
