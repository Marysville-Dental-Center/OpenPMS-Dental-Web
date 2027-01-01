// SPDX-License-Identifier: AGPL-3.0-or-later
// Front Desk Devices (FrmFrontDeskDevices, FrmFrontDeskDeviceEdit, FrmFrontDeskEnroll): the tablets of the practice, who has a PIN for them,
// and who works where now, with the computers of the Windows app (FormComputers.cs, FormShutdown.cs).
import { useState } from "react";
import { ask as read } from "../../../api/client";
import { useAddress } from "../../../app/address";
import { useApi } from "../../../app/data";
import { isPrefOn, type Lists, useLists } from "../../../app/lists";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { CheckField, ChoiceField, TextField } from "../../../ui/Field";
import { Mark } from "../../../ui/Mark";
import { Panel } from "../../../ui/Panel";
import { PickField } from "../../../ui/PickField";
import { Segments } from "../../../ui/Segments";
import { Loading, Locked } from "../../../ui/States";
import { useMoment } from "../advanced/times";
import { faultText, useListsAgain, useSaid } from "../asking";
import { EditList } from "../EditList";
import { ListPage } from "../ListPage";
import { Opened } from "../Opened";
import { RecordPanel } from "../RecordPanel";
import styles from "../Setup.module.css";
import { PartSettings } from "../server-settings/PartSettings";
import { useTable } from "../table";
import { useWhole } from "../whole";
import { type Device, deviceFault, inOrder, kindText, type Role, roles, rolesText, whoIs } from "./words";

const where = "Setup > Users and Security";
const views = {
  devices: { text: "Devices", Page: DeviceList },
  pins: { text: "PINs", Page: Pins },
  sessions: { text: "Open sessions", Page: Sessions },
  computers: { text: "Computers", Page: Computers },
  settings: { text: "Settings", Page: Settings },
} as const;
type View = keyof typeof views;

export function Devices() {
  const [address, setAddress] = useAddress();
  const view: View = Object.hasOwn(views, address.view ?? "") ? (address.view as View) : "devices";
  const { Page } = views[view];
  return (
    <>
      <div className={styles.line}>
        <Segments
          label="Part"
          value={view}
          segments={(Object.keys(views) as View[]).map((value) => ({ value, text: views[value].text }))}
          onChange={(next) => setAddress({ view: next === "devices" ? undefined : next })}
        />
      </div>
      <Page />
    </>
  );
}

function Settings() {
  return (
    <PartSettings
      Part="Frontdesk"
      title="Front Desk Devices"
      where={`${where} > Front Desk Devices`}
      about="New values apply to sessions opened afterwards."
    />
  );
}

/** What only an administrator may read isn't asked for anybody else. */
function useAdmin() {
  const { missing, isKnown } = useRights();
  const allowed = missing("SecurityAdmin");
  return { isKnown, allowed, isAllowed: isKnown && !allowed.needs && !allowed.why };
}
interface Draft {
  Name: string;
  ClinicNum: number | null;
  Roles: readonly Role[];
}

function RolesField({
  value,
  readOnly = false,
  onChange,
}: {
  value: readonly Role[];
  readOnly?: boolean;
  onChange: (value: readonly Role[]) => void;
}) {
  return (
    <fieldset className={styles.ticks}>
      <legend>What it is for</legend>
      <div>
        {roles.map((role) => (
          <CheckField
            key={role.value}
            label={role.text}
            checked={value.includes(role.value)}
            readOnly={readOnly}
            onChange={(is) =>
              onChange(roles.map((one) => one.value).filter((one) => (one === role.value ? is : value.includes(one))))
            }
          />
        ))}
      </div>
    </fieldset>
  );
}

const clinicsOf = (lists: Lists<"Clinics" | "Prefs">, now: number | null) =>
  isPrefOn(lists.Prefs, "EasyNoClinics")
    ? []
    : lists.Clinics.filter((one) => !one.IsHidden || one.ClinicNum === now).map((one) => ({
        value: one.ClinicNum,
        text: one.Abbr,
      }));

function DeviceList() {
  const { isKnown, isAllowed, allowed } = useAdmin();
  const { rows, error, refetch } = useWhole(
    "listFrontdeskDevices",
    {},
    { isOn: isAllowed, types: ["frontdesk.device.*"] },
  );
  const { lists } = useLists("Clinics", "Prefs");
  const { open, close } = useSidePanel();
  const unlock = useSave("unlockFrontdeskDevice");
  const revoke = useSave("revokeFrontdeskDevice");
  const said = useSaid();
  const ask = useAsk();
  const moment = useMoment();
  const [withRevoked, setRevoked] = useState(false);
  if (isKnown && !isAllowed) return <Locked {...allowed} />;
  const devices = inOrder(rows ?? [], withRevoked);
  const release = async ({ DeviceNum, Name }: Device) => {
    said(await unlock.save({ Path: { DeviceNum } }), `${Name} can be used again.`);
    refetch();
  };
  const end = async ({ DeviceNum, Name }: Device) => {
    const text = "It stops working at once, its sessions end, and the tablet must be enrolled again with a new code.";
    if (!(await ask({ title: `Revoke ${Name}?`, text, yes: "Revoke", isDanger: true }))) return;
    said(await revoke.save({ Path: { DeviceNum } }), `${Name} is revoked.`);
    refetch();
  };
  const edit = (row: Device) =>
    lists &&
    void open(
      <Opened
        key={row.DeviceNum}
        name="getFrontdeskDevice"
        inputs={{ Path: { DeviceNum: row.DeviceNum } }}
        title="Edit Shared Device"
        about={row.Name}
        onClose={close}
      >
        {(device, etag) => <DevicePanel device={device} etag={etag} lists={lists} onSaved={refetch} onClose={close} />}
      </Opened>,
    );
  return (
    <ListPage
      title="Front Desk Devices"
      where={where}
      isReady={rows !== undefined && lists !== undefined}
      error={error}
      onRetry={refetch}
      actions={
        <Button
          kind="primary"
          icon="add"
          onPress={() => lists && void open(<Enroll key="new" lists={lists} onMade={refetch} onClose={close} />)}
        >
          New device...
        </Button>
      }
    >
      <CheckField label="Show revoked" checked={withRevoked} onChange={setRevoked} />
      <EditList<Device>
        label="Shared devices"
        rows={devices}
        rowKey={({ DeviceNum }) => DeviceNum}
        nameOf={({ Name }) => Name}
        isQuiet={({ State }) => State === "Revoked"}
        onOpen={(row) => (row.State === "Revoked" ? undefined : edit(row))}
        columns={[
          { id: "name", head: "Name", kind: "show", show: ({ Name }) => Name },
          { id: "roles", head: "Roles", kind: "show", isExtra: true, show: ({ Roles }) => rolesText(Roles) },
          {
            id: "state",
            head: "State",
            kind: "show",
            show: ({ State, LockedUntil }) =>
              State === "Active" ? (
                <Mark kind="good">On</Mark>
              ) : State === "Locked" ? (
                <Mark kind="danger">{`Locked${LockedUntil ? ` until ${moment(LockedUntil)}` : ""}`}</Mark>
              ) : (
                <Mark>Revoked</Mark>
              ),
          },
          {
            id: "seen",
            head: "Last seen",
            kind: "show",
            isExtra: true,
            show: ({ DateTimeLastSeen }) => moment(DateTimeLastSeen),
          },
          {
            id: "since",
            head: "Enrolled",
            kind: "show",
            isExtra: "wide",
            show: ({ DateTimeEnrolled }) => moment(DateTimeEnrolled).split(" ")[0],
          },
        ]}
        menu={(row) => {
          const gone = row.State === "Revoked" && {
            why: "A revoked device cannot be changed. Enroll the tablet again with a new code.",
          };
          return [
            { text: "Edit", ...gone, onSelect: () => edit(row) },
            ...(row.State === "Locked" ? [{ text: "Unlock", onSelect: () => void release(row) }] : []),
            { text: "Revoke", isDanger: true, ...gone, onSelect: () => void end(row) },
          ];
        }}
      />
      {rows && devices.length === 0 && <p className={styles.quiet}>There are none yet.</p>}
    </ListPage>
  );
}

function DevicePanel({
  device,
  etag,
  lists,
  onSaved,
  onClose,
}: {
  device: Device;
  etag: string | null;
  lists: Lists<"Clinics" | "Prefs">;
  onSaved: () => void;
  onClose: () => void;
}) {
  const { save, isSaving } = useSave("updateFrontdeskDevice");
  const clinics = clinicsOf(lists, device.ClinicNum ?? null);
  return (
    <RecordPanel<Draft>
      title="Edit Shared Device"
      about={device.Name}
      first={{ Name: device.Name, ClinicNum: device.ClinicNum ?? null, Roles: device.Roles }}
      isSaving={isSaving}
      faultOf={(draft) => deviceFault(draft, false)}
      onSave={async ({ Name, ClinicNum, Roles }) => {
        const Body = { Name: Name.trim(), ClinicNum, Roles: [...Roles] };
        const sent = await save({ Path: { DeviceNum: device.DeviceNum }, Body }, { etag });
        onSaved();
        return sent.ok ? null : faultText(sent.error);
      }}
      onClose={onClose}
      fields={() => [
        { kind: "text", name: "Name", label: "Name", required: true, maxLength: 100 },
        { kind: "record", name: "ClinicNum", label: "Clinic", isOff: clinics.length === 0, choices: clinics },
        {
          kind: "own",
          label: "Roles",
          show: ({ Roles }, set) => <RolesField value={Roles} onChange={(next) => set({ Roles: next })} />,
        },
      ]}
    />
  );
}

/** The code is shown once, and is gone with the panel. */
function Enroll({
  lists,
  onMade,
  onClose,
}: {
  lists: Lists<"Clinics" | "Prefs">;
  onMade: () => void;
  onClose: () => void;
}) {
  const { save, isSaving } = useSave("createFrontdeskEnrollCode");
  const moment = useMoment();
  const [draft, setDraft] = useState<Draft>({ Name: "", ClinicNum: null, Roles: ["StaffSessions", "CheckIn"] });
  const [made, setMade] = useState<{ Code: string; ExpiresAt: string } | null>(null);
  const [fault, setFault] = useState<string | null>(null);
  const clinics = clinicsOf(lists, null);
  const get = async () => {
    const wrong = deviceFault(draft, true);
    setFault(wrong);
    if (wrong) return;
    const { Name, ClinicNum, Roles } = draft;
    const sent = await save({ Body: { Name: Name.trim() || null, ClinicNum, Roles: [...Roles] } });
    if (!sent.ok) return setFault(faultText(sent.error));
    setMade(sent.data);
    onMade();
  };
  return (
    <Panel title="New Shared Device" message={fault && <Bar kind="danger">{fault}</Bar>} onClose={onClose}>
      {made ? (
        <>
          <p>Type this code on the tablet:</p>
          <p className={styles.code}>{made.Code}</p>
          <p>{`It works once, until ${moment(made.ExpiresAt)}, and will not be shown again.`}</p>
        </>
      ) : (
        <>
          <p className={styles.quiet}>The tablet gets a code, which is typed there once.</p>
          <TextField
            label="Name"
            hint="Left blank, it is typed on the tablet."
            maxLength={100}
            value={draft.Name}
            onChange={(Name) => setDraft({ ...draft, Name })}
          />
          {clinics.length > 0 && (
            <ChoiceField
              label="Clinic"
              value={draft.ClinicNum ?? 0}
              choices={[{ value: 0, text: "None" }, ...clinics]}
              onChange={(next) => setDraft({ ...draft, ClinicNum: next || null })}
            />
          )}
          <RolesField value={draft.Roles} onChange={(Roles) => setDraft({ ...draft, Roles })} />
          <div className={styles.line}>
            <Button kind="primary" busy={isSaving} onPress={() => void get()}>
              Get a code
            </Button>
          </div>
        </>
      )}
    </Panel>
  );
}

function Pins() {
  const { isKnown, isAllowed, allowed } = useAdmin();
  const { rows, error, refetch } = useWhole("listFrontdeskPins", {}, { isOn: isAllowed });
  const { lists } = useLists("Userods");
  const assign = useSave("assignFrontdeskPin");
  const disable = useSave("disableFrontdeskPin");
  const said = useSaid();
  const ask = useAsk();
  const moment = useMoment();
  const [user, setUser] = useState<number | null>(null);
  if (isKnown && !isAllowed) return <Locked {...allowed} />;
  const all = (rows ?? []).toSorted(
    (one, other) =>
      Number(other.IsActive) - Number(one.IsActive) || (one.Name ?? "").localeCompare(other.Name ?? "", "en-US"),
  );
  const nameOf = (one: (typeof all)[number]) => one.Name || "somebody";
  const give = async () => {
    const name = lists?.Userods.find(({ UserNum }) => UserNum === user)?.UserName;
    if (!user || !name) return;
    const has = all.some((one) => one.IsActive && one.Kind === "Staff" && one.UserNum === user);
    const text = has
      ? "The one they have stops working at once, and their sessions on the shared devices end."
      : "The server makes it. It is shown once: give it to the person, and don't keep it.";
    if (!(await ask({ title: `A new PIN for ${name}?`, text, yes: "Make a PIN", isCareful: has }))) return;
    const sent = await assign.save({ Body: { UserNum: user } });
    refetch();
    if (!said(sent) || !sent.ok) return;
    setUser(null);
    await ask({
      title: `The PIN of ${name}: ${sent.data.Pin}`,
      text: "It will not be shown again.",
      yes: "Done",
    });
  };
  const end = async (one: (typeof all)[number]) => {
    const text = "It stops working at once, and their sessions on the shared devices end.";
    if (!(await ask({ title: `Disable the PIN of ${nameOf(one)}?`, text, yes: "Disable", isDanger: true }))) return;
    said(await disable.save({ Path: { PinNum: one.PinNum } }), "The PIN is disabled.");
    refetch();
  };
  return (
    <ListPage
      title="PINs"
      where={`${where} > Front Desk Devices`}
      about="Who can sign in on a shared device. A PIN is never shown here."
      isReady={rows !== undefined}
      error={error}
      onRetry={refetch}
    >
      <div className={styles.line}>
        <PickField
          label="New PIN for"
          value={user}
          none="Choose a user"
          choices={(lists?.Userods ?? [])
            .filter(({ IsHidden }) => !IsHidden)
            .map(({ UserNum, UserName }) => ({ value: UserNum, text: UserName }))}
          onChange={setUser}
        />
        <Button busy={assign.isSaving} {...(!user && { why: "Choose a user first." })} onPress={() => void give()}>
          New PIN...
        </Button>
      </div>
      <EditList
        label="PINs"
        rows={all}
        rowKey={({ PinNum }) => PinNum}
        nameOf={nameOf}
        isQuiet={({ IsActive }) => !IsActive}
        columns={[
          { id: "name", head: "Name", kind: "show", show: nameOf },
          {
            id: "kind",
            head: "Kind",
            kind: "show",
            isExtra: true,
            show: ({ Kind }) => (Kind === "Staff" ? "Staff" : "Time clock"),
          },
          {
            id: "active",
            head: "Active",
            kind: "show",
            show: ({ IsActive }) => (IsActive ? <Mark kind="good">Yes</Mark> : "No"),
          },
          { id: "set", head: "Set", kind: "show", show: ({ DateTimeSet }) => moment(DateTimeSet) },
        ]}
        menu={(one) => [
          {
            text: "Disable",
            isDanger: true,
            ...(!one.IsActive && { why: "This PIN is already disabled." }),
            onSelect: () => void end(one),
          },
        ]}
      />
      {all.length === 0 && <p className={styles.quiet}>Nobody has one yet.</p>}
    </ListPage>
  );
}

/** On shared devices, and of the staff at computers. */
function Sessions() {
  const { isAllowed } = useAdmin();
  const devices = useWhole("listFrontdeskDevices", {}, { isOn: isAllowed, types: ["frontdesk.device.*"] });
  const { rows, error, refetch } = useWhole(
    "listFrontdeskSessions",
    {},
    { isOn: isAllowed, types: ["auth.session.*"] },
  );
  const moment = useMoment();
  const all = (rows ?? []).toSorted((one, other) => (one.DateTimeStart ?? "").localeCompare(other.DateTimeStart ?? ""));
  const nameOf = (one: (typeof all)[number]) =>
    devices.rows?.find(({ DeviceNum }) => DeviceNum === one.DeviceNum)?.Name ?? `Device ${one.DeviceNum}`;
  return (
    <>
      {isAllowed && (
        <ListPage
          title="Sessions on shared devices"
          where={`${where} > Front Desk Devices`}
          about="Disabling a PIN or revoking a device ends its sessions."
          isReady={rows !== undefined}
          error={error}
          onRetry={refetch}
          actions={<Button onPress={refetch}>Refresh</Button>}
        >
          <EditList
            label="Sessions on shared devices"
            rows={all}
            rowKey={({ SessionNum }) => SessionNum}
            nameOf={nameOf}
            columns={[
              { id: "device", head: "Device", kind: "show", show: nameOf },
              { id: "kind", head: "Kind", kind: "show", isExtra: true, show: kindText },
              { id: "who", head: "Who", kind: "show", show: whoIs },
              { id: "start", head: "Started", kind: "show", show: ({ DateTimeStart }) => moment(DateTimeStart) },
              {
                id: "last",
                head: "Last active",
                kind: "show",
                isExtra: true,
                show: ({ DateTimeLastActive }) => moment(DateTimeLastActive),
              },
              { id: "end", head: "Ends", kind: "show", isExtra: "wide", show: ({ ExpiresAt }) => moment(ExpiresAt) },
            ]}
          />
          {all.length === 0 && <p className={styles.quiet}>Nobody works on one now.</p>}
        </ListPage>
      )}
      <StaffSessions />
    </>
  );
}

function StaffSessions() {
  const { missing, isKnown } = useRights();
  const allowed = missing("Setup");
  const isAllowed = isKnown && !allowed.needs && !allowed.why;
  const { rows, error, refetch } = useWhole(
    "listAuthSessions",
    { Kind: "Staff", State: "Active" },
    { isOn: isAllowed },
  );
  const { lists } = useLists("Userods");
  const close = useSave("closeWorkstationSessions");
  const said = useSaid();
  const ask = useAsk();
  const moment = useMoment();
  const [chosen, setChosen] = useState<ReadonlySet<number>>(new Set());
  if (isKnown && !isAllowed) return <Locked {...allowed} />;
  const all = rows ?? [];
  const nameOf = (one: (typeof all)[number]) => one.SessionName || "Unknown";
  const userOf = (one: (typeof all)[number]) =>
    lists?.Userods.find(({ UserNum }) => UserNum === one.UserNum)?.UserName ?? "";
  // One's own isn't among them.
  const others = all.filter(({ IsCurrent }) => !IsCurrent);
  const picked = others.filter(({ SessionNum }) => chosen.has(SessionNum));
  const end = async () => {
    const text = `${picked.map((one) => `${nameOf(one)} (${userOf(one)})`).join(", ")}. Users of the Windows app will be given a 15 second warning to save data.`;
    if (!(await ask({ title: "Close the selected sessions?", text, yes: "Close them", isDanger: true }))) return;
    const sent = await close.save({ Body: { SessionNums: picked.map(({ SessionNum }) => SessionNum) } });
    if (said(sent, "The programs are told to close.")) setChosen(new Set());
    refetch();
  };
  return (
    <ListPage
      title="Who works on which computer"
      where={`${where} > Front Desk Devices`}
      isReady={rows !== undefined}
      error={error}
      onRetry={refetch}
      actions={
        <>
          <Button onPress={refetch}>Refresh</Button>
          <Button
            kind="danger"
            busy={close.isSaving}
            {...(picked.length === 0 && { why: "Please select a session to close." })}
            onPress={() => void end()}
          >
            Close selected
          </Button>
        </>
      }
    >
      <EditList
        label="Sessions of staff"
        rows={all}
        rowKey={({ SessionNum }) => SessionNum}
        nameOf={nameOf}
        nameAt={1}
        columns={[
          {
            id: "pick",
            head: "Select",
            width: "4.5rem",
            kind: "show",
            show: (one) =>
              !one.IsCurrent && (
                <CheckField
                  label={`Select ${nameOf(one)}, ${userOf(one)}`}
                  labelHidden
                  checked={chosen.has(one.SessionNum)}
                  onChange={(is) => {
                    const next = new Set(chosen);
                    if (is) next.add(one.SessionNum);
                    else next.delete(one.SessionNum);
                    setChosen(next);
                  }}
                />
              ),
          },
          { id: "computer", head: "Computer Name", kind: "show", show: nameOf },
          { id: "user", head: "User", kind: "show", show: userOf },
          {
            id: "last",
            head: "Last Active",
            kind: "show",
            show: (one) => moment(one.DateTimeLastUsed ?? one.DateTimeStart),
          },
          {
            id: "own",
            head: "Yours",
            width: "5rem",
            kind: "show",
            isExtra: true,
            show: ({ IsCurrent }) => IsCurrent && <Mark>This one</Mark>,
          },
        ]}
      />
    </ListPage>
  );
}

/** Those on which the Windows app ran. */
function Computers() {
  const { lists, error, refetch } = useLists("Computers");
  const server = useApi("getServerInfo", {}, { old: { types: [] } }).data?.data;
  const { missing } = useRights();
  const { remove } = useTable<"ComputerNum", Lists<"Computers">["Computers"][number]>({
    lists: ["Computers"],
    key: "ComputerNum",
    get: "getComputer",
    // They add themselves, when the Windows app starts there.
    create: "deleteComputer",
    update: "deleteComputer",
    remove: "deleteComputer",
  });
  const zoom = useSave("resetComputerZoom");
  const simple = useSave("simplifyComputerGraphics");
  const again = useListsAgain();
  const said = useSaid();
  const ask = useAsk();
  const [fault, setFault] = useState<string | null>(null);
  const rows = (lists?.Computers ?? []).toSorted((one, other) => one.CompName.localeCompare(other.CompName, "en-US"));
  /** Its settings are a record of their own, by its name. */
  const withPrefs = async (ComputerName: string, act: (ComputerPrefNum: number) => Promise<void>) => {
    setFault(null);
    try {
      const { data } = await read("listComputerPrefs", { Query: { ComputerName } });
      const key = data.Items[0]?.ComputerPrefNum;
      if (key) await act(key);
      else setFault(`${ComputerName} has no settings of its own.`);
    } catch (error_) {
      setFault(faultText(error_));
    }
  };
  const erase = async (row: (typeof rows)[number]) => {
    const text = "Its choices of printers go with it. It is there again as soon as the Windows app starts on it.";
    if (!(await ask({ title: `Delete ${row.CompName}?`, text, yes: "Delete", isDanger: true }))) return;
    setFault(await remove(row));
    again("Printers");
  };
  return (
    <>
      {server && (
        <Card title="Database server">
          {/* Some makers write a wish of their own behind the name of the package. */}
          <p>{[server.HostName, server.Version, server.VersionComment?.split(" -- ")[0]].filter(Boolean).join(", ")}</p>
        </Card>
      )}
      <ListPage
        title="Computers"
        where={`${where} > Front Desk Devices`}
        about="Those on which the Windows app was started."
        isReady={lists !== undefined}
        error={error}
        onRetry={refetch}
      >
        {fault && <p role="alert">{fault}</p>}
        <EditList
          label="Computers"
          rows={rows}
          rowKey={({ ComputerNum }) => ComputerNum}
          nameOf={({ CompName }) => CompName}
          columns={[{ id: "name", head: "Computer", kind: "show", show: ({ CompName }) => CompName }]}
          menu={(row) => [
            {
              text: "Reset Zoom",
              ...missing("Setup"),
              onSelect: () =>
                void withPrefs(row.CompName, async (ComputerPrefNum) => {
                  said(await zoom.save({ Path: { ComputerPrefNum } }), `The zoom of ${row.CompName} is reset.`);
                }),
            },
            {
              text: "Set to Simple Graphics",
              ...missing("GraphicsEdit"),
              onSelect: () =>
                void withPrefs(row.CompName, async (ComputerPrefNum) => {
                  said(await simple.save({ Path: { ComputerPrefNum } }), `${row.CompName} has simple graphics now.`);
                }),
            },
            { text: "Delete", isDanger: true, ...missing("Setup"), onSelect: () => void erase(row) },
          ]}
        />
      </ListPage>
      {!lists && !error && <Loading />}
    </>
  );
}
