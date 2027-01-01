// SPDX-License-Identifier: AGPL-3.0-or-later
// Medications that a patient can take (FormMedications.cs, FormMedicationEdit.cs): generics, and the brands of each.
import { type ChangeEvent, useRef, useState } from "react";
import { useApi } from "../../../app/data";
import { keep } from "../../../app/exports";
import { useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { CheckField, TextField } from "../../../ui/Field";
import { Mark } from "../../../ui/Mark";
import { MenuButton } from "../../../ui/Menu";
import { faultText, useListsAgain } from "../asking";
import { Rows } from "../lists/Rows";
import { countText, inOrder } from "../lists/rules";
import { UsedBy } from "../lists/UsedBy";
import { RecordPanel } from "../RecordPanel";
import { changed, type Table, useTable } from "../table";
import { CodeField } from "./CodeField";
import {
  brandsOf,
  fitsMedication,
  isGeneric,
  type Medication,
  medicationsFile,
  readMedications,
  wrongFile,
} from "./clinical";

const table: Table<"MedicationNum"> = {
  lists: ["Medications"],
  key: "MedicationNum",
  get: "getMedication",
  create: "createMedication",
  update: "updateMedication",
  remove: "deleteMedication",
};
type Draft = Pick<Medication, "MedName" | "Notes" | "IsHidden"> & { RxCui: string };

/** Hiding a generic doesn't hide its brands: that is said first. */
function useHiding(all: readonly Medication[]) {
  const ask = useAsk();
  return async (row: Medication): Promise<boolean> => {
    const shown = isGeneric(row) ? brandsOf(row, all).filter(({ IsHidden }) => !IsHidden) : [];
    return (
      shown.length === 0 ||
      (await ask({
        title: "Hide only this generic?",
        text: `Hiding this generic medication does not hide its brands. These brands will still be offered: ${shown.map(({ MedName }) => MedName).join(", ")}.`,
        yes: "Hide the generic",
        isCareful: true,
      }))
    );
  };
}

export function Medications() {
  const { lists, error, refetch } = useLists("Medications");
  const inUse = useApi("listMedicationsInUse", {}, { old: { types: [] } });
  const { missing } = useRights();
  const { close, open } = useSidePanel();
  const { save, remove } = useTable<"MedicationNum", Medication>(table);
  const again = useListsAgain();
  const logging = useSave("logAuditLines");
  const importing = useSave("importMedications");
  const tell = useTell();
  const file = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState("");
  const [withHidden, setHidden] = useState(false);
  const allowed = missing("MedicationDefEdit");
  const readOnly = Boolean(allowed.needs || allowed.why);
  const all = lists?.Medications ?? [];
  const mayHide = useHiding(all);
  const used = new Set(inUse.data?.data.MedicationNums);
  const byNum = new Map(all.map((one) => [one.MedicationNum, one]));
  const genericOf = (row: Medication) => (isGeneric(row) ? row : byNum.get(row.GenericNum ?? 0));
  const genericName = (row: Medication) => (isGeneric(row) ? "" : (genericOf(row)?.MedName ?? ""));
  const say = (text: string | null) => {
    if (text) tell({ kind: "danger", text });
  };
  const hide = async (row: Medication, IsHidden: boolean) => {
    if (!IsHidden || (await mayHide(row))) say(await save(row, { IsHidden }));
  };
  const erase = async (row: Medication) => {
    const fault = await remove(row);
    void inUse.refetch();
    return fault;
  };

  const exportAll = async () => {
    const noted = await logging.save({ Body: { Lines: [{ Kind: "MedicationsExported", Count: all.length }] } });
    if (!noted.ok) return say(`Nothing was exported. ${faultText(noted.error)}`);
    keep("ExportedMedications.txt", medicationsFile(all), "text/plain");
    tell({ kind: "done", text: `${countText(all.length, "medication")} exported.` });
  };
  const importFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const [chosen] = event.target.files ?? [];
    // The same file can be chosen once more.
    event.target.value = "";
    if (!chosen) return;
    const Rows = readMedications(await chosen.text());
    if (!Rows) return say(wrongFile);
    if (Rows.length === 0) return say("The file has no medications.");
    const saved = await importing.save({ Body: { Rows: [...Rows] } });
    again("Medications");
    if (!saved.ok) return say(faultText(saved.error));
    const { Added, Skipped } = saved.data;
    tell({
      kind: "done",
      text: `${countText(Added, "medication")} imported. ${Skipped} were there already.`,
    });
  };
  const panel = (
    row: Medication | undefined,
    generic?: Medication,
    erased?: () => Promise<string | null | undefined>,
  ) => (
    <MedicationPanel
      key={row?.MedicationNum ?? `new ${generic?.MedicationNum ?? ""}`}
      {...{ row, generic, all, readOnly }}
      remove={erased}
      onClose={close}
    />
  );
  return (
    <>
      <Rows<Medication, Draft>
        title="Medications"
        one="medication"
        rows={
          lists &&
          inOrder(
            all.filter((row) => (withHidden || !row.IsHidden) && fitsMedication(row, genericName(row), typed)),
            (row) => [row.MedName],
          )
        }
        error={error}
        onRetry={refetch}
        allowed={allowed}
        rowKey={(row) => row.MedicationNum}
        nameOf={(row) => row.MedName}
        isQuiet={(row) => row.IsHidden}
        columns={[
          { id: "name", head: "Drug Name", width: "24%", kind: "show", show: (row) => row.MedName },
          { id: "generic", head: "Generic Name", width: "20%", kind: "show", isExtra: true, show: genericName },
          {
            id: "used",
            head: "In Use",
            width: "5rem",
            kind: "show",
            show: (row) => used.has(row.MedicationNum) && <Mark>In use</Mark>,
          },
          {
            id: "code",
            head: "RxNorm",
            width: "6rem",
            kind: "show",
            show: (row) => row.RxCui || <Mark kind="attention">missing</Mark>,
          },
          {
            id: "notes",
            head: "Notes for Generic",
            kind: "show",
            isExtra: "wide",
            show: (row) => genericOf(row)?.Notes,
          },
          {
            id: "hidden",
            head: "Hidden",
            width: "5rem",
            kind: "switch",
            isOn: (row) => row.IsHidden,
            why: () => (readOnly ? "You may look at it only." : undefined),
            onChange: (row, IsHidden) => void hide(row, IsHidden),
          },
        ]}
        sieve={
          <>
            <TextField
              label="Search"
              type="search"
              letters={24}
              placeholder="Name, generic or RxNorm code"
              value={typed}
              onChange={setTyped}
            />
            <CheckField label="Show Hidden" checked={withHidden} onChange={setHidden} />
          </>
        }
        actions={
          <MenuButton
            entries={[
              { text: "Import...", ...allowed, onSelect: () => file.current?.click() },
              { text: "Export", ...allowed, onSelect: () => void exportAll() },
            ]}
          >
            File
          </MenuButton>
        }
        menuOf={(row) =>
          isGeneric(row) ? [{ text: "Add Brand", ...allowed, onSelect: () => void open(panel(undefined, row)) }] : []
        }
        remove={erase}
        removeText="Not while a patient has it, a brand names it as its generic, or something else uses it. Then it can be hidden instead."
        panelOf={(row, removeAsked) => panel(row, undefined, row && removeAsked)}
      />
      <input
        ref={file}
        type="file"
        accept=".txt,.json,text/plain,application/json"
        hidden
        aria-label="A file of medications"
        onChange={(event) => void importFile(event)}
      />
    </>
  );
}

function MedicationPanel({
  row,
  generic,
  all,
  readOnly,
  remove,
  onClose,
}: {
  row?: Medication | undefined;
  /** Of a new brand. */
  generic?: Medication | undefined;
  all: readonly Medication[];
  readOnly: boolean;
  remove?: (() => Promise<string | null | undefined>) | undefined;
  onClose: () => void;
}) {
  const { save, isSaving } = useTable<"MedicationNum", Medication>(table);
  const ask = useAsk();
  const mayHide = useHiding(all);
  const [fault, setFault] = useState<string | null>(null);
  const isOwn = row ? isGeneric(row) : !generic;
  const its = isOwn ? row : (generic ?? all.find(({ MedicationNum }) => MedicationNum === row?.GenericNum));
  const first: Draft = {
    MedName: row?.MedName ?? "",
    Notes: its?.Notes ?? "",
    IsHidden: row?.IsHidden ?? false,
    RxCui: row?.RxCui ? String(row.RxCui) : "",
  };
  const brands = row && isOwn ? brandsOf(row, all) : [];
  const done = async (draft: Draft): Promise<string | null | undefined> => {
    if (!draft.RxCui) {
      const isSure = await ask({
        title: "Continue without an RxNorm code?",
        text: "RxNorm uniquely identifies drugs in the United States and helps you keep your medications organized. It is used to send information to and from eRx, if you are using or plan to use eRx.",
        yes: "Save without it",
        no: "Go back",
        isCareful: true,
      });
      if (!isSure) return undefined;
    }
    if (row && draft.IsHidden && !row.IsHidden && !(await mayHide(row))) return undefined;
    const body = ({ MedName, Notes, IsHidden, RxCui }: Draft) => ({
      MedName: MedName.trim(),
      // Those of a brand are its generic's.
      ...(isOwn && { Notes }),
      IsHidden,
      RxCui: RxCui ? Number(RxCui) : null,
    });
    return save(
      row,
      row
        ? changed(body(draft), body(first))
        : { ...body(draft), ...(generic && { GenericNum: generic.MedicationNum }) },
    );
  };
  const erase = async () => {
    const wrong = await remove?.();
    if (wrong === null) onClose();
    else if (wrong) setFault(wrong);
  };
  return (
    <RecordPanel<Draft>
      title={row ? "Edit Medication" : generic ? "Add Brand" : "Add Generic"}
      about={isOwn ? undefined : `A brand of ${its?.MedName ?? "a medication that is gone"}`}
      first={first}
      readOnly={readOnly}
      isSaving={isSaving}
      faultOf={({ MedName, RxCui }) => {
        if (!MedName.trim()) return "Not allowed to save a medication without a Drug Name.";
        const same = all.find((one) => String(one.RxCui) === RxCui && one.MedicationNum !== row?.MedicationNum);
        return RxCui && RxCui !== first.RxCui && same
          ? `${same.MedName} is already using the selected RxNorm. Select a different one, or use that medication instead.`
          : null;
      }}
      onSave={done}
      onClose={onClose}
      buttons={() =>
        remove &&
        !readOnly && (
          <Button kind="danger" onPress={() => void erase()}>
            Delete
          </Button>
        )
      }
      fields={() => [
        {
          kind: "own",
          label: "RxNorm",
          show: (draft, set) => (
            <CodeField
              label="RxNorm"
              system="rxnorm"
              value={draft.RxCui}
              readOnly={readOnly}
              onChange={(RxCui, text) => set({ RxCui, ...(!row && text && { MedName: text }) })}
            />
          ),
        },
        {
          kind: "text",
          name: "MedName",
          label: "Drug Name",
          required: true,
          readOnly: row !== undefined,
          hint: row ? "The name stays, as patients have it. Merge it in Tools if it is there twice." : undefined,
        },
        {
          kind: "note",
          name: "Notes",
          label: "Notes",
          readOnly: !isOwn,
          hint: isOwn ? undefined : "They are written at the generic.",
        },
        { kind: "switch", name: "IsHidden", label: "Hidden" },
      ]}
    >
      {fault && <p role="alert">{fault}</p>}
      {brands.length > 0 && (
        <section aria-label="Brands">
          <h3>Brands</h3>
          <p>{brands.map(({ MedName }) => MedName).join(", ")}</p>
        </section>
      )}
      {row && <UsedBy Kind="Medication" Num={row.MedicationNum} />}
    </RecordPanel>
  );
}
