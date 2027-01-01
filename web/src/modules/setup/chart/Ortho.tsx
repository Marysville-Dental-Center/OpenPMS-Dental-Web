// SPDX-License-Identifier: AGPL-3.0-or-later
// Ortho Hardware Specs and Ortho Prescriptions (FormOrthoHardwareSpecs.cs, FormOrthoHardwareSpecEdit.cs, FormOrthoRxSetup.cs,
// FormOrthoRxEdit.cs): what can be charted, and favorites that put it on several teeth at once.
import { useState } from "react";
import { prefOf, useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { numberingOf, toothShown } from "../../../app/teeth";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { TextField } from "../../../ui/Field";
import { Segments } from "../../../ui/Segments";
import { Nothing } from "../../../ui/States";
import type { Numbering } from "../../../ui/tooth-chart/teeth";
import { useListsAgain, useSaid } from "../asking";
import { fromField, toField } from "../colors";
import { EditList } from "../EditList";
import { ListPage } from "../ListPage";
import lists from "../lists/Lists.module.css";
import { RecordPanel } from "../RecordPanel";
import { changed, useTable } from "../table";
import styles from "./Chart.module.css";
import {
  type Kind,
  lowerTeeth,
  orthoNumbering,
  type Rx,
  readTeeth,
  type Spec,
  teethOf,
  teethShown,
  upperTeeth,
  withTooth,
} from "./teeth";

const kinds: readonly Kind[] = ["Bracket", "Wire", "Elastic"];
const silver = fromField("#c0c0c0");
const places = Array.from({ length: 16 }, (_, at) => [String(at + 1), String(32 - at)] as const);

export const Ortho = () => (
  <div className={lists.places}>
    <div>
      <Specs />
    </div>
    <div>
      <Favorites />
    </div>
  </div>
);

const byOrder = (one: { ItemOrder: number }, other: { ItemOrder: number }) => one.ItemOrder - other.ItemOrder;
const nextOrder = (rows: readonly { ItemOrder: number }[]) =>
  Math.max(-1, ...rows.map(({ ItemOrder }) => ItemOrder)) + 1;
const Swatch = ({ color }: { color: number | undefined }) =>
  color === undefined ? null : <i className={styles.swatch} style={{ backgroundColor: toField(color) }} />;

/** Asks, and deletes. What is wrong is said. */
function useErase<Row>(erase: (row: Row) => Promise<string | null>) {
  const ask = useAsk();
  const tell = useTell();
  return async (row: Row, title: string, text: string): Promise<boolean> => {
    if (!(await ask({ title, text, yes: "Delete", isDanger: true }))) return false;
    const fault = await erase(row);
    if (fault) tell({ kind: "danger", text: fault });
    return fault === null;
  };
}

function Specs() {
  const { lists: all, error, refetch } = useLists("OrthoHardwareSpecs");
  const [kind, setKind] = useState<Kind>("Bracket");
  const { missing, may } = useRights();
  const { open, close } = useSidePanel();
  const table = useTable<"OrthoHardwareSpecNum", Spec>({
    lists: ["OrthoHardwareSpecs"],
    key: "OrthoHardwareSpecNum",
    get: "getOrthoHardwareSpec",
    create: "createOrthoHardwareSpec",
    update: "updateOrthoHardwareSpec",
    remove: "deleteOrthoHardwareSpec",
  });
  const reorder = useSave("reorderOrthoHardwareSpecs");
  const again = useListsAgain();
  const said = useSaid();
  const tell = useTell();
  const erase = useErase(table.remove);
  const rows = (all?.OrthoHardwareSpecs ?? []).filter((one) => one.OrthoHardwareType === kind).toSorted(byOrder);
  const readOnly = !may("Setup");
  const remove = async (row: Spec) => {
    const text = `${row.Description}. Not while it is charted for a patient, or a prescription has it: then hide it instead.`;
    if (await erase(row, "Delete this hardware?", text)) close();
  };
  const hide = async (row: Spec, IsHidden: boolean) => {
    const fault = await table.save(row, { IsHidden });
    if (fault) tell({ kind: "danger", text: fault });
  };
  const order = async (OrthoHardwareSpecNums: readonly number[]) => {
    said(await reorder.save({ Body: { OrthoHardwareSpecNums: [...OrthoHardwareSpecNums] } }));
    again("OrthoHardwareSpecs");
  };
  const edit = (row?: Spec) => {
    const first = {
      Description: row?.Description ?? "",
      ItemColor: row?.ItemColor ?? silver,
      IsHidden: row?.IsHidden ?? false,
    };
    void open(
      <RecordPanel
        key={row?.OrthoHardwareSpecNum ?? kind}
        title={`${row ? "Edit" : "Add"} Ortho Hardware Spec`}
        about={kind}
        first={first}
        readOnly={readOnly}
        isSaving={table.isSaving}
        faultOf={({ Description }) => (Description.trim() ? null : "Please enter a description.")}
        onSave={(draft) =>
          table.save(row, row ? changed(draft, row) : { ...draft, OrthoHardwareType: kind, ItemOrder: nextOrder(rows) })
        }
        onClose={close}
        buttons={() =>
          row &&
          !readOnly && (
            <Button kind="danger" onPress={() => void remove(row)}>
              Delete
            </Button>
          )
        }
        fields={() => [
          { kind: "text", name: "Description", label: "Description", required: true, maxLength: 255 },
          { kind: "color", name: "ItemColor", label: "Color" },
          { kind: "switch", name: "IsHidden", label: "Hidden" },
        ]}
      />,
    );
  };
  return (
    <ListPage
      title="Ortho Hardware Specs"
      where="Setup > Chart"
      about="What can be charted."
      isReady={all !== undefined}
      error={error}
      onRetry={refetch}
      allowed={missing("Setup")}
      onAdd={() => edit()}
    >
      <div>
        <Segments
          label="Type"
          value={kind}
          segments={kinds.map((value) => ({ value, text: value }))}
          onChange={setKind}
        />
      </div>
      {rows.length === 0 ? (
        <Nothing>Nothing here yet.</Nothing>
      ) : (
        <EditList
          label="Ortho hardware specs"
          rows={rows}
          rowKey={(row) => row.OrthoHardwareSpecNum}
          nameOf={(row) => row.Description}
          isQuiet={(row) => row.IsHidden}
          onOpen={edit}
          onOrder={readOnly ? undefined : (keys) => void order(keys)}
          columns={[
            { id: "text", head: "Description", kind: "show", show: (row) => row.Description },
            {
              id: "color",
              head: "Color",
              width: "3.5rem",
              kind: "show",
              show: (row) => <Swatch color={row.ItemColor} />,
            },
            {
              id: "hidden",
              head: "Hidden",
              width: "4.5rem",
              kind: "switch",
              isOn: (row) => row.IsHidden,
              why: () => (readOnly ? "You may look at it only." : undefined),
              onChange: (row, isOn) => void hide(row, isOn),
            },
          ]}
          menu={(row) => [{ text: "Delete", isDanger: true, ...missing("Setup"), onSelect: () => void remove(row) }]}
        />
      )}
    </ListPage>
  );
}

interface RxDraft {
  Description: string;
  OrthoHardwareSpecNum: number | null;
  teeth: string;
}

function Favorites() {
  const { lists: all, error, refetch } = useLists("OrthoRxs", "OrthoHardwareSpecs", "Prefs");
  const { missing, may } = useRights();
  const { open, close } = useSidePanel();
  const table = useTable<"OrthoRxNum", Rx>({
    lists: ["OrthoRxs"],
    key: "OrthoRxNum",
    get: "getOrthoRx",
    create: "createOrthoRx",
    update: "updateOrthoRx",
    remove: "deleteOrthoRx",
  });
  const reorder = useSave("reorderOrthoRxs");
  const again = useListsAgain();
  const said = useSaid();
  const erase = useErase(table.remove);
  const rows = (all?.OrthoRxs ?? []).toSorted(byOrder);
  const specs = (all?.OrthoHardwareSpecs ?? []).toSorted(byOrder);
  const specOf = (key: number | null | undefined) => specs.find((one) => one.OrthoHardwareSpecNum === key);
  const kindOf = (key: number | null | undefined) => specOf(key)?.OrthoHardwareType;
  const numbering = orthoNumbering(numberingOf(prefOf(all?.Prefs ?? [], "UseInternationalToothNumbers")));
  const readOnly = !may("Setup");
  const shown = (row: Rx) => {
    const kind = kindOf(row.OrthoHardwareSpecNum);
    return kind ? teethShown(row.ToothRange, kind, numbering) : "";
  };
  const order = async (OrthoRxNums: readonly number[]) => {
    said(await reorder.save({ Body: { OrthoRxNums: [...OrthoRxNums] } }));
    again("OrthoRxs");
  };
  const remove = async (row: Rx) => {
    if (await erase(row, "Delete this prescription?", `${row.Description}. What is charted already stays.`)) close();
  };
  const faultOf = ({ Description, OrthoHardwareSpecNum, teeth }: RxDraft): string | null => {
    if (!Description.trim()) return "Please enter a description first.";
    const kind = kindOf(OrthoHardwareSpecNum);
    return kind ? readTeeth(teeth, kind, numbering).fault : "Please select a hardware spec first.";
  };
  const store = async (row: Rx | undefined, { teeth, ...rest }: RxDraft) => {
    const kind = kindOf(rest.OrthoHardwareSpecNum);
    const draft = { ...rest, ToothRange: (kind && readTeeth(teeth, kind, numbering).stored) ?? "" };
    return table.save(row, row ? changed(draft, row) : { ...draft, ItemOrder: nextOrder(rows) });
  };
  const edit = (row?: Rx) =>
    void open(
      <RecordPanel<RxDraft>
        key={row?.OrthoRxNum ?? "new"}
        title={`${row ? "Edit" : "Add"} Ortho Prescription`}
        first={{
          Description: row?.Description ?? "",
          OrthoHardwareSpecNum: row?.OrthoHardwareSpecNum ?? null,
          teeth: row ? shown(row) : "",
        }}
        readOnly={readOnly}
        isSaving={table.isSaving}
        faultOf={faultOf}
        onSave={(draft) => store(row, draft)}
        onClose={close}
        buttons={() =>
          row &&
          !readOnly && (
            <Button kind="danger" onPress={() => void remove(row)}>
              Delete
            </Button>
          )
        }
        fields={(draft) => [
          { kind: "text", name: "Description", label: "Description", required: true, maxLength: 255 },
          {
            kind: "record",
            name: "OrthoHardwareSpecNum",
            label: "Hardware Spec",
            choices: specs.map((one) => ({ value: one.OrthoHardwareSpecNum, text: one.Description })),
          },
          {
            kind: "own",
            label: "teeth",
            show: (_, set) => (
              <Teeth
                kind={kindOf(draft.OrthoHardwareSpecNum)}
                numbering={numbering}
                value={draft.teeth}
                readOnly={readOnly}
                onChange={(teeth) => set({ teeth })}
              />
            ),
          },
        ]}
      />,
    );
  return (
    <ListPage
      title="Ortho Prescriptions"
      where="Setup > Chart"
      about="Favorites: several teeth with one click in the Chart."
      isReady={all !== undefined}
      error={error}
      onRetry={refetch}
      allowed={missing("Setup")}
      onAdd={() => edit()}
    >
      {rows.length === 0 ? (
        <Nothing>Nothing here yet.</Nothing>
      ) : (
        <EditList
          label="Ortho prescriptions"
          rows={rows}
          rowKey={(row) => row.OrthoRxNum}
          nameOf={(row) => row.Description}
          onOpen={edit}
          onOrder={readOnly ? undefined : (keys) => void order(keys)}
          columns={[
            { id: "text", head: "Description", kind: "show", show: (row) => row.Description },
            {
              id: "spec",
              head: "Hardware Spec",
              kind: "show",
              show: (row) => (
                <span className={styles.spec}>
                  <Swatch color={specOf(row.OrthoHardwareSpecNum)?.ItemColor} />
                  {specOf(row.OrthoHardwareSpecNum)?.Description}
                </span>
              ),
            },
            { id: "teeth", head: "Teeth", kind: "show", show: (row) => shown(row).replaceAll(",", ", ") },
          ]}
          menu={(row) => [{ text: "Delete", isDanger: true, ...missing("Setup"), onSelect: () => void remove(row) }]}
        />
      )}
    </ListPage>
  );
}

/** Typed or clicked. What is typed counts; what can't be read marks no tooth. */
function Teeth({
  kind,
  numbering,
  value,
  readOnly,
  onChange,
}: {
  kind: Kind | undefined;
  numbering: Numbering;
  value: string;
  readOnly: boolean;
  onChange: (value: string) => void;
}) {
  if (!kind) return <p className={lists.quiet}>Choose a hardware spec first. Then come its teeth.</p>;
  const stored = readTeeth(value, kind, numbering).stored ?? "";
  // One end of a wire alone can't be read yet, but is marked.
  const now = stored || (kind === "Wire" ? (readTeeth(value, "Bracket", numbering).stored ?? "") : "");
  const marked = new Set(teethOf(now, kind));
  const put = (next: string) => onChange(teethShown(next, kind, numbering));
  const label = (tooth: string) => toothShown(tooth, numbering);
  const example = kind === "Wire" ? `${label("3")}-${label("14")}` : [label("6"), label("27"), label("28")].join(",");
  const several = (text: string, teeth: readonly string[]) => (
    <Button key={text} onPress={() => put(kind === "Wire" ? `${teeth[0]}-${teeth.at(-1)}` : teeth.join(","))}>
      {text}
    </Button>
  );
  return (
    <div className={styles.picked}>
      <TextField
        label={kind === "Wire" ? "Tooth Range" : "Teeth"}
        hint={`Example: ${example}. Or click them below.`}
        value={value}
        maxLength={255}
        readOnly={readOnly}
        onChange={onChange}
      />
      {!readOnly && (
        <>
          <div className={styles.several}>
            {several("Upper", upperTeeth)}
            {several("Lower", lowerTeeth)}
            {kind !== "Wire" && several("All", [...upperTeeth, ...lowerTeeth])}
          </div>
          <fieldset className={styles.mouth} aria-label="Teeth to click">
            {[0, 1].map((jaw) =>
              places.map((pair) => {
                const tooth = pair[jaw] ?? "";
                return (
                  <button
                    key={tooth}
                    type="button"
                    aria-pressed={marked.has(tooth)}
                    onClick={() => put(withTooth(now, kind, tooth))}
                  >
                    {label(tooth)}
                  </button>
                );
              }),
            )}
          </fieldset>
        </>
      )}
    </div>
  );
}
