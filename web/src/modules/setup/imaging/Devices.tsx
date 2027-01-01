// SPDX-License-Identifier: AGPL-3.0-or-later
// Imaging Devices (FormImagingDevices.cs, FormImagingDeviceEdit.cs): the sensors and other devices, and at which computer each one is.
import { Link } from "../../../app/Link";
import { type ListRows, useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { useSession } from "../../../app/session";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { Nothing } from "../../../ui/States";
import { useListsAgain, useSaid } from "../asking";
import { EditList } from "../EditList";
import { ListPage } from "../ListPage";
import { RecordPanel } from "../RecordPanel";
import { changed, useTable } from "../table";
import { StandardTemplates } from "./StandardTemplates";

type Device = ListRows["ImagingDevices"];
/** An old kind is shown, and saved, as the one that took its place. */
const typeOf = (type: Device["DeviceType"] | undefined) => (type === "TwainMulti" ? "TwainMulti" : "TwainRadiograph");
const types = [
  { value: "TwainRadiograph", text: "Twain Radiograph" },
  { value: "TwainMulti", text: "Twain Multi (example: phosphor plate)" },
] as const;

export function Devices() {
  const { lists, error, refetch } = useLists("ImagingDevices");
  const { missing, may } = useRights();
  const { open, close } = useSidePanel();
  const { session } = useSession();
  const table = useTable<"ImagingDeviceNum", Device>({
    lists: ["ImagingDevices"],
    key: "ImagingDeviceNum",
    get: "getImagingDevice",
    create: "createImagingDevice",
    update: "updateImagingDevice",
    remove: "deleteImagingDevice",
  });
  const reorder = useSave("reorderImagingDevices");
  const again = useListsAgain();
  const ask = useAsk();
  const said = useSaid();
  const tell = useTell();
  const readOnly = !may("Setup");
  const rows = (lists?.ImagingDevices ?? []).toSorted((one, other) => one.ItemOrder - other.ItemOrder);
  const remove = async (row: Device) => {
    const text = `${row.Description}. Its shared capture settings go with it.`;
    if (!(await ask({ title: "Delete?", text, yes: "Delete", isDanger: true }))) return;
    const fault = await table.remove(row);
    if (fault) tell({ kind: "danger", text: fault });
    else close();
  };
  const order = async (keys: readonly number[]) => {
    const Items = keys.map((ImagingDeviceNum, ItemOrder) => ({ ImagingDeviceNum, ItemOrder }));
    said(await reorder.save({ Body: { Items } }));
    again("ImagingDevices");
  };
  const edit = (row?: Device) => {
    const first = {
      Description: row?.Description ?? "",
      ComputerName: row?.ComputerName ?? "",
      DeviceType: typeOf(row?.DeviceType) as Device["DeviceType"],
      TwainName: row?.TwainName ?? "",
      ShowTwainUI: row?.ShowTwainUI ?? false,
    };
    const here = session.Workstation.Name;
    void open(
      <RecordPanel
        key={row?.ImagingDeviceNum ?? 0}
        title={row ? "Edit Imaging Device" : "Add Imaging Device"}
        first={first}
        readOnly={readOnly}
        isSaving={table.isSaving}
        faultOf={({ Description }) => (Description ? null : "Please enter a description.")}
        onSave={(draft) =>
          table.save(
            row,
            row
              ? changed(draft, row)
              : { ...draft, ItemOrder: Math.max(-1, ...rows.map(({ ItemOrder }) => ItemOrder)) + 1 },
          )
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
        fields={(draft) => [
          { kind: "text", name: "Description", label: "Description", required: true, maxLength: 255 },
          {
            kind: "text",
            name: "ComputerName",
            label: "Computer Name",
            hint: "Leave blank to make available on all computers",
            maxLength: 255,
          },
          {
            kind: "own",
            label: "this",
            isOff: !here || readOnly || draft.ComputerName === here,
            show: (_, set) => <Button onPress={() => set({ ComputerName: here })}>{`This computer: ${here}`}</Button>,
          },
          { kind: "choice", name: "DeviceType", label: "Device Type", choices: types },
          {
            kind: "text",
            name: "TwainName",
            label: "Twain Name",
            hint: "As the device's driver is called at that computer",
            maxLength: 255,
          },
          {
            kind: "switch",
            name: "ShowTwainUI",
            label: "Show Twain UI",
            hint: "This should nearly always be on",
          },
          {
            kind: "own",
            label: "capture",
            isOff: !row,
            show: () => (
              <p>
                Capture settings and a test capture: at the computer that has the device, in{" "}
                <Link to="/setup/this-computer">This computer</Link>.
              </p>
            ),
          },
        ]}
      />,
    );
  };
  return (
    <ListPage
      title="Imaging Devices"
      where="Setup > Imaging"
      isReady={lists !== undefined}
      error={error}
      onRetry={refetch}
      allowed={missing("Setup")}
      onAdd={() => edit()}
      actions={
        <>
          <Link to="/images/unassigned">Unassigned captures</Link>
          <Button
            {...missing("Setup")}
            onPress={() => void open(<StandardTemplates key="templates" onClose={close} />)}
          >
            Add standard templates
          </Button>
        </>
      }
    >
      {rows.length === 0 ? (
        <Nothing>Nothing here yet.</Nothing>
      ) : (
        <EditList
          label="Imaging devices"
          rows={rows}
          rowKey={(row) => row.ImagingDeviceNum}
          nameOf={(row) => row.Description}
          onOpen={edit}
          onOrder={readOnly ? undefined : (keys) => void order(keys)}
          columns={[
            { id: "text", head: "Description", kind: "show", show: (row) => row.Description },
            { id: "computer", head: "Computer", kind: "show", show: (row) => row.ComputerName || "All computers" },
            {
              id: "type",
              head: "Type",
              kind: "show",
              isExtra: true,
              show: (row) => (typeOf(row.DeviceType) === "TwainMulti" ? "Twain Multi" : "Twain Radiograph"),
            },
            { id: "twain", head: "Twain Name", kind: "show", show: (row) => row.TwainName },
          ]}
          menu={(row) => [{ text: "Delete", isDanger: true, ...missing("Setup"), onSelect: () => void remove(row) }]}
        />
      )}
    </ListPage>
  );
}
