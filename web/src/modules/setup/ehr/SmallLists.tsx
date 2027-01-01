// SPDX-License-Identifier: AGPL-3.0-or-later
// Vaccines, their manufacturers, units of amounts, and the providers that report (FormVaccineDefSetup.cs, FormDrugManufacturerSetup.cs,
// FormDrugUnitSetup.cs, FormEhrProviderKeys.cs, each with its window for one row).
import type { Schemas } from "../../../api/types";
import { type ListRows, useLists } from "../../../app/lists";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { EditList } from "../EditList";
import { ListPage } from "../ListPage";
import { RecordPanel } from "../RecordPanel";
import { changed, type Table, useTable } from "../table";
import { Erase } from "./Erase";
import { providerKeys, useOwnTable, useProviderKeys } from "./tables";

const where = "Setup > Chart > EHR";
type Close = { onClose: () => void; readOnly: boolean };

// ---- Vaccines -------------------------------------------------------------------------------------------------------------------------

type Vaccine = ListRows["VaccineDefs"];
type Maker = ListRows["DrugManufacturers"];
type Unit = ListRows["DrugUnits"];
const vaccines: Table<"VaccineDefNum"> = {
  lists: ["VaccineDefs"],
  key: "VaccineDefNum",
  get: "getVaccineDef",
  create: "createVaccineDef",
  update: "updateVaccineDef",
  remove: "deleteVaccineDef",
};
const makers: Table<"DrugManufacturerNum"> = {
  lists: ["DrugManufacturers"],
  key: "DrugManufacturerNum",
  get: "getDrugManufacturer",
  create: "createDrugManufacturer",
  update: "updateDrugManufacturer",
  remove: "deleteDrugManufacturer",
};
const units: Table<"DrugUnitNum"> = {
  lists: ["DrugUnits"],
  key: "DrugUnitNum",
  get: "getDrugUnit",
  create: "createDrugUnit",
  update: "updateDrugUnit",
  remove: "deleteDrugUnit",
};

export function Vaccines() {
  const { lists, error, refetch } = useLists("VaccineDefs", "DrugManufacturers");
  const { missing, may } = useRights();
  const { open, close } = useSidePanel();
  const all = lists?.DrugManufacturers ?? [];
  const makerOf = (row: Vaccine) =>
    all.find((one) => one.DrugManufacturerNum === row.DrugManufacturerNum)?.ManufacturerName;
  const edit = (row?: Vaccine) =>
    void open(
      <VaccinePanel key={row?.VaccineDefNum ?? 0} row={row} all={all} readOnly={!may("Setup")} onClose={close} />,
    );
  return (
    <ListPage
      title="Vaccine Def"
      where={where}
      isReady={lists !== undefined}
      error={error}
      onRetry={refetch}
      allowed={missing("Setup")}
      onAdd={() => edit()}
    >
      <EditList
        label="Vaccines"
        rows={lists?.VaccineDefs ?? []}
        rowKey={(row) => row.VaccineDefNum}
        nameOf={(row) => row.VaccineName}
        onOpen={edit}
        columns={[
          { id: "name", head: "Vaccine Name", kind: "show", show: (row) => row.VaccineName },
          { id: "code", head: "CVX Code", kind: "show", show: (row) => row.CVXCode },
          { id: "maker", head: "Manufacturer", kind: "show", show: makerOf },
        ]}
      />
    </ListPage>
  );
}

function VaccinePanel({ row, all, readOnly, onClose }: Close & { row: Vaccine | undefined; all: readonly Maker[] }) {
  const { save, remove, isSaving } = useTable<"VaccineDefNum", Vaccine>(vaccines);
  return (
    <RecordPanel
      title={row ? "Edit Vaccine" : "Add Vaccine"}
      first={{
        CVXCode: row?.CVXCode ?? "",
        VaccineName: row?.VaccineName ?? "",
        DrugManufacturerNum: row?.DrugManufacturerNum || null,
      }}
      readOnly={readOnly}
      faultOf={({ CVXCode, VaccineName }) =>
        !CVXCode.trim() ? "Please enter a CVX code." : VaccineName.trim() ? null : "Please enter a vaccine name."
      }
      onSave={(draft) => save(row, row ? changed(draft, row) : draft)}
      isSaving={isSaving}
      onClose={onClose}
      buttons={() =>
        row &&
        !readOnly && (
          <Erase title="Delete this vaccine?" text={row.VaccineName} remove={() => remove(row)} onDone={onClose} />
        )
      }
      fields={() => [
        { kind: "text", name: "CVXCode", label: "CVX Code", required: true, letters: 8 },
        { kind: "text", name: "VaccineName", label: "Vaccine Name", required: true },
        {
          kind: "record",
          name: "DrugManufacturerNum",
          label: "Manufacturer",
          choices: all.map((one) => ({
            value: one.DrugManufacturerNum,
            text: `${one.ManufacturerCode} - ${one.ManufacturerName}`,
          })),
        },
      ]}
    />
  );
}

// ---- Two lists of a code and a name ------------------------------------------------------------------------------------------------------

export function Manufacturers() {
  const { lists, error, refetch } = useLists("DrugManufacturers");
  const { missing, may } = useRights();
  const { open, close } = useSidePanel();
  const edit = (row?: Maker) =>
    void open(<MakerPanel key={row?.DrugManufacturerNum ?? 0} row={row} readOnly={!may("Setup")} onClose={close} />);
  return (
    <ListPage
      title="Drug Manufacturer"
      where={where}
      isReady={lists !== undefined}
      error={error}
      onRetry={refetch}
      allowed={missing("Setup")}
      onAdd={() => edit()}
    >
      <EditList
        label="Manufacturers"
        rows={lists?.DrugManufacturers ?? []}
        rowKey={(row) => row.DrugManufacturerNum}
        nameOf={(row) => row.ManufacturerName}
        onOpen={edit}
        columns={[
          { id: "name", head: "Manufacturer", kind: "show", show: (row) => row.ManufacturerName },
          { id: "code", head: "Code", kind: "show", show: (row) => row.ManufacturerCode },
        ]}
      />
    </ListPage>
  );
}

function MakerPanel({ row, readOnly, onClose }: Close & { row: Maker | undefined }) {
  const { save, remove, isSaving } = useTable<"DrugManufacturerNum", Maker>(makers);
  return (
    <RecordPanel
      title={row ? "Edit Manufacturer" : "Add Manufacturer"}
      first={{ ManufacturerName: row?.ManufacturerName ?? "", ManufacturerCode: row?.ManufacturerCode ?? "" }}
      readOnly={readOnly}
      faultOf={({ ManufacturerName, ManufacturerCode }) =>
        ManufacturerName.trim() && ManufacturerCode.trim() ? null : "Please enter a name and a code."
      }
      onSave={(draft) => save(row, row ? changed(draft, row) : draft)}
      isSaving={isSaving}
      onClose={onClose}
      buttons={() =>
        row &&
        !readOnly && (
          <Erase
            title="Delete this manufacturer?"
            text={`${row.ManufacturerName}. Not while a vaccine names it.`}
            remove={() => remove(row)}
            onDone={onClose}
          />
        )
      }
      fields={() => [
        { kind: "text", name: "ManufacturerName", label: "Manufacturer Name", required: true },
        { kind: "text", name: "ManufacturerCode", label: "Manufacturer Code", required: true, maxLength: 20 },
      ]}
    />
  );
}

export function Units() {
  const { lists, error, refetch } = useLists("DrugUnits");
  const { missing, may } = useRights();
  const { open, close } = useSidePanel();
  const edit = (row?: Unit) =>
    void open(<UnitPanel key={row?.DrugUnitNum ?? 0} row={row} readOnly={!may("Setup")} onClose={close} />);
  return (
    <ListPage
      title="Drug Unit"
      where={where}
      isReady={lists !== undefined}
      error={error}
      onRetry={refetch}
      allowed={missing("Setup")}
      onAdd={() => edit()}
    >
      <EditList
        label="Units"
        rows={lists?.DrugUnits ?? []}
        rowKey={(row) => row.DrugUnitNum}
        nameOf={(row) => row.UnitIdentifier}
        onOpen={edit}
        columns={[
          { id: "unit", head: "Unit Identifier", kind: "show", show: (row) => row.UnitIdentifier },
          { id: "text", head: "Unit Text", kind: "show", show: (row) => row.UnitText },
        ]}
      />
    </ListPage>
  );
}

function UnitPanel({ row, readOnly, onClose }: Close & { row: Unit | undefined }) {
  const { save, remove, isSaving } = useTable<"DrugUnitNum", Unit>(units);
  return (
    <RecordPanel
      title={row ? "Edit Unit" : "Add Unit"}
      first={{ UnitIdentifier: row?.UnitIdentifier ?? "", UnitText: row?.UnitText ?? "" }}
      readOnly={readOnly}
      faultOf={({ UnitIdentifier, UnitText }) =>
        UnitIdentifier.trim() && UnitText.trim() ? null : "Please enter an identifier and a text."
      }
      onSave={(draft) => save(row, row ? changed(draft, row) : draft)}
      isSaving={isSaving}
      onClose={onClose}
      buttons={() =>
        row &&
        !readOnly && <Erase title="Delete this unit?" text={row.UnitText} remove={() => remove(row)} onDone={onClose} />
      }
      fields={() => [
        {
          kind: "text",
          name: "UnitIdentifier",
          label: "Unit Identifier",
          required: true,
          maxLength: 20,
          hint: "As ml. In small letters, except L",
        },
        { kind: "text", name: "UnitText", label: "Unit Text", required: true, hint: "As milliliter" },
      ]}
    />
  );
}

// ---- Who reports ---------------------------------------------------------------------------------------------------------------------------

type ProviderKey = Schemas["EhrProvKey"];

export function ProviderKeys() {
  const answer = useProviderKeys();
  const { lists, error, refetch } = useLists("Providers");
  const { missing, may } = useRights();
  const { open, close } = useSidePanel();
  const nameOf = (row: ProviderKey) => `${row.LName ?? ""}, ${row.FName ?? ""}`;
  const edit = (row?: ProviderKey) =>
    void open(
      <KeyPanel
        key={row?.EhrProvKeyNum ?? 0}
        row={row}
        providers={lists?.Providers ?? []}
        readOnly={!may("Setup")}
        onClose={close}
      />,
    );
  return (
    <ListPage
      title="Provider Keys"
      where={where}
      about="Which providers report the measures of the EHR, year by year. A key is only kept: nothing checks it."
      isReady={answer.data !== undefined && lists !== undefined}
      error={answer.error ?? error}
      onRetry={() => {
        refetch();
        void answer.refetch();
      }}
      allowed={missing("Setup")}
      onAdd={() => edit()}
    >
      <EditList
        label="Provider Keys"
        rows={answer.data?.data.Items ?? []}
        rowKey={(row) => row.EhrProvKeyNum ?? 0}
        nameOf={nameOf}
        onOpen={edit}
        columns={[
          { id: "name", head: "Provider", kind: "show", show: nameOf },
          { id: "year", head: "Year", kind: "show", show: (row) => String(row.YearValue ?? "").padStart(2, "0") },
          { id: "key", head: "Key", kind: "show", show: (row) => row.ProvKey },
        ]}
      />
    </ListPage>
  );
}

function KeyPanel({
  row,
  providers,
  readOnly,
  onClose,
}: Close & { row: ProviderKey | undefined; providers: readonly ListRows["Providers"][] }) {
  const { save, remove, isSaving } = useOwnTable<"EhrProvKeyNum", ProviderKey>(providerKeys, "listEhrProvKeys");
  const bodyOf = ({ YearValue, ...names }: { LName: string; FName: string; YearValue: string; ProvKey: string }) => ({
    ...names,
    YearValue: Number(YearValue),
  });
  return (
    <RecordPanel
      title={row ? "Edit Provider Key" : "Add Provider Key"}
      first={{
        LName: row?.LName ?? "",
        FName: row?.FName ?? "",
        YearValue: row ? String(row.YearValue ?? 0).padStart(2, "0") : "",
        ProvKey: row?.ProvKey ?? "",
      }}
      readOnly={readOnly}
      faultOf={({ LName, FName, YearValue }) => {
        if (!LName.trim() || !FName.trim())
          return "Please enter the provider's names as they stand in the list of providers.";
        if (!/^\d{2}$/.test(YearValue.trim())) return "Invalid year, must be two digits.";
        // The server wants exactly these names, and its refusal doesn't say so.
        const isSame = LName === row?.LName && FName === row?.FName;
        return isSame || providers.some((one) => one.LName === LName && one.FName === FName)
          ? null
          : "No provider has exactly these names.";
      }}
      onSave={(draft) => save(row, row ? changed(bodyOf(draft), row) : bodyOf(draft))}
      isSaving={isSaving}
      onClose={onClose}
      buttons={() =>
        row &&
        !readOnly && (
          <Erase
            title="Delete this provider key?"
            text={`${row.LName ?? ""}, ${row.FName ?? ""}`}
            remove={() => remove(row)}
            onDone={onClose}
          />
        )
      }
      fields={() => [
        { kind: "text", name: "LName", label: "Last Name", required: true },
        { kind: "text", name: "FName", label: "First Name", required: true },
        { kind: "text", name: "YearValue", label: "Year", required: true, letters: 3, hint: "Two digits, as 27" },
        { kind: "text", name: "ProvKey", label: "Provider Key" },
      ]}
    />
  );
}
