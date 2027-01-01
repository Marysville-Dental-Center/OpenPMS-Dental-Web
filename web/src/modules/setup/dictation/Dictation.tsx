// SPDX-License-Identifier: AGPL-3.0-or-later
// Dictation Setup (FrmDictationSetup, FrmDictationDeviceEdit, FrmDictationAssistantEdit): who wears which device, who may look over whose
// dictations, the practice's choices, the words, and the computer that writes them down.
import type { Schemas } from "../../../api/types";
import { useAddress } from "../../../app/address";
import { useApi } from "../../../app/data";
import { useLists } from "../../../app/lists";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { ChoiceField } from "../../../ui/Field";
import { Mark } from "../../../ui/Mark";
import { PickField, PickManyField } from "../../../ui/PickField";
import { Segments } from "../../../ui/Segments";
import { Loading } from "../../../ui/States";
import { useMoment } from "../advanced/times";
import { faultText, useSaid } from "../asking";
import { EditList } from "../EditList";
import { ListPage } from "../ListPage";
import { RecordPanel } from "../RecordPanel";
import styles from "../Setup.module.css";
import { PartSettings } from "../server-settings/PartSettings";
import { Words } from "./Words";
import { actionText, buttonText } from "./work";

const where = "Setup > Chart > Dictation";
const views = {
  devices: { text: "Providers' Devices", Page: Providers },
  practice: { text: "Practice", Page: Practice },
  words: { text: "Words", Page: Words },
  computer: { text: "Transcription Computer", Page: Transcriber },
} as const;
type View = keyof typeof views;

export function Dictation() {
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

function Practice() {
  return <PartSettings Part="Speech" title="Dictation" where={where} />;
}

function Providers() {
  return (
    <>
      <DeviceList />
      <Assistants />
    </>
  );
}

type Device = Schemas["SpeechDevice"];
type Row = Device & { at: number };
const actions: readonly Device["Buttons"][number]["Action"][] = [
  "Perio",
  "Observations",
  "Treatment",
  "Note",
  "Pause",
  "Undo",
  "Back",
  "NextTooth",
];

function useProviders() {
  const { lists, error, refetch } = useLists("Providers", "Userods");
  const nameOf = (prov: number) => lists?.Providers.find(({ ProvNum }) => ProvNum === prov)?.Abbr ?? `#${prov}`;
  const choices = (now: readonly number[]) =>
    (lists?.Providers ?? [])
      .filter(({ IsHidden, ProvNum }) => !IsHidden || now.includes(ProvNum))
      .map(({ ProvNum, Abbr }) => ({ value: ProvNum, text: Abbr }));
  return { lists, error, refetch, nameOf, choices };
}

function DeviceList() {
  const answer = useApi("listSpeechDevices", {}, { old: { types: ["speech.devices.*"] } });
  const { lists, error, nameOf: providerOf, choices } = useProviders();
  const { missing } = useRights();
  const { open, close } = useSidePanel();
  const { save, isSaving } = useSave("setSpeechDevices");
  const ask = useAsk();
  const said = useSaid();
  const allowed = missing("SecurityAdmin");
  const readOnly = Boolean(allowed.needs || allowed.why);
  const all = answer.data?.data.Items ?? [];
  const rows: readonly Row[] = all
    .map((one, at) => ({ ...one, at }))
    .toSorted(
      (one, other) =>
        providerOf(one.ProvNum).localeCompare(providerOf(other.ProvNum), "en-US") ||
        one.Kind.localeCompare(other.Kind) * -1 ||
        one.Name.localeCompare(other.Name, "en-US"),
    );
  /** Always the whole list, as it was read. */
  const store = async (Items: readonly Device[]) => {
    const sent = await save({ Body: { Items: [...Items] } }, { etag: answer.data?.etag ?? null });
    await answer.refetch();
    return sent;
  };
  const edit = ({ at, ...device }: Row) =>
    void open(
      <RecordPanel<Device>
        key={device.DeviceKey}
        title="Edit Provider's Device"
        about={device.Kind === "Microphone" ? "Microphone" : "Buttons"}
        first={device}
        readOnly={readOnly}
        isSaving={isSaving}
        faultOf={({ Name }) => (Name.trim() ? null : "The device needs a name.")}
        onSave={async (next) => {
          const sent = await store(all.with(at, { ...next, Name: next.Name.trim() }));
          return sent.ok ? null : faultText(sent.error);
        }}
        onClose={close}
        fields={() => [
          {
            kind: "own",
            label: "Provider",
            show: ({ ProvNum }, set) => (
              <PickField
                label="Provider"
                value={ProvNum}
                readOnly={readOnly}
                choices={choices([ProvNum])}
                onChange={(next) => next && set({ ProvNum: next })}
              />
            ),
          },
          { kind: "text", name: "Name", label: "Name", required: true, maxLength: 100 },
          {
            kind: "own",
            label: "Buttons",
            show: ({ Buttons }, set) => (
              <section aria-label="Buttons">
                <h3>Buttons</h3>
                {Buttons.length === 0 && <p className={styles.quiet}>No button set.</p>}
                {Buttons.map((one, place) => (
                  <div key={one.Button} className={styles.line}>
                    <ChoiceField
                      label={buttonText(one.Button)}
                      readOnly={readOnly}
                      value={one.Action}
                      choices={actions.map((value) => ({ value, text: actionText(value) }))}
                      onChange={(Action) => set({ Buttons: Buttons.with(place, { ...one, Action }) })}
                    />
                    {!readOnly && (
                      <Button icon="close" iconOnly onPress={() => set({ Buttons: Buttons.toSpliced(place, 1) })}>
                        {`Remove ${buttonText(one.Button)}`}
                      </Button>
                    )}
                  </div>
                ))}
              </section>
            ),
          },
        ]}
      />,
    );
  const erase = async ({ at, Name }: Row) => {
    const text = "Dictations that come from it are then not known to be its provider's.";
    if (!(await ask({ title: `Remove ${Name}?`, text, yes: "Remove", isDanger: true }))) return;
    said(await store(all.toSpliced(at, 1)));
  };
  return (
    <ListPage
      title="Providers' Devices"
      where={where}
      about="Microphones and buttons that providers wear. New ones are added in the Windows app, on the computer that they are connected to."
      isReady={answer.data !== undefined && lists !== undefined}
      error={answer.error ?? error}
      onRetry={() => void answer.refetch()}
    >
      <EditList<Row>
        label="Providers' devices"
        rows={rows}
        rowKey={({ at }) => at}
        nameOf={({ Name }) => Name}
        nameAt={1}
        onOpen={edit}
        columns={[
          { id: "provider", head: "Provider", kind: "show", show: ({ ProvNum }) => providerOf(ProvNum) },
          { id: "name", head: "Device", kind: "show", show: ({ Name }) => Name },
          {
            id: "kind",
            head: "Kind",
            kind: "show",
            isExtra: true,
            show: ({ Kind }) => (Kind === "Microphone" ? "Microphone" : "Buttons"),
          },
          {
            id: "buttons",
            head: "Buttons",
            kind: "show",
            isExtra: true,
            show: ({ Buttons }) =>
              Buttons.map(({ Button: one, Action }) => `${buttonText(one)} ${actionText(Action)}`).join(", "),
          },
        ]}
        menu={(row) => [
          { text: readOnly ? "Open" : "Edit", onSelect: () => edit(row) },
          { text: "Remove", isDanger: true, ...allowed, onSelect: () => void erase(row) },
        ]}
      />
      {rows.length === 0 && <p className={styles.quiet}>There are none yet.</p>}
    </ListPage>
  );
}

type Assistant = Schemas["SpeechReviewAssistant"];
interface AssistantDraft {
  user: number | null;
  ProvNums: readonly number[];
}

function Assistants() {
  const answer = useApi("listSpeechReviewAssistants", {}, { old: { types: ["speech.settings.*"] } });
  const { lists, error, nameOf: providerOf, choices } = useProviders();
  const { missing } = useRights();
  const { open, close } = useSidePanel();
  const { save, isSaving } = useSave("setSpeechReviewAssistants");
  const ask = useAsk();
  const said = useSaid();
  const allowed = missing("SecurityAdmin");
  const readOnly = Boolean(allowed.needs || allowed.why);
  const all = answer.data?.data.Items ?? [];
  const userOf = (user: number) => lists?.Userods.find(({ UserNum }) => UserNum === user)?.UserName ?? `#${user}`;
  const store = async (Items: readonly Assistant[]) => {
    const sent = await save({ Body: { Items: [...Items] } }, { etag: answer.data?.etag ?? null });
    await answer.refetch();
    return sent;
  };
  const edit = (row?: Assistant) =>
    void open(
      <RecordPanel<AssistantDraft>
        key={row?.UserNum ?? 0}
        title="Who May Review"
        about={row && userOf(row.UserNum)}
        first={{ user: row?.UserNum ?? null, ProvNums: row?.ProvNums ?? [] }}
        readOnly={readOnly}
        isSaving={isSaving}
        faultOf={({ user, ProvNums }) =>
          !user ? "Choose a user." : ProvNums.length === 0 ? "Choose at least one provider." : null
        }
        onSave={async ({ user, ProvNums }) => {
          if (!user) return null;
          const next = { UserNum: user, ProvNums: [...ProvNums] };
          const sent = await store([...all.filter(({ UserNum }) => UserNum !== user), next]);
          return sent.ok ? null : faultText(sent.error);
        }}
        onClose={close}
        fields={() => [
          {
            kind: "own",
            label: "User",
            isOff: row !== undefined,
            show: ({ user }, set) => (
              <PickField
                label="User"
                none="Choose a user"
                value={user}
                choices={(lists?.Userods ?? [])
                  .filter(({ IsHidden, UserNum }) => !IsHidden && !all.some((one) => one.UserNum === UserNum))
                  .map(({ UserNum, UserName }) => ({ value: UserNum, text: UserName }))}
                onChange={(next) => set({ user: next })}
              />
            ),
          },
          {
            kind: "own",
            label: "Providers",
            show: ({ ProvNums }, set) => (
              <PickManyField
                label="May review the dictations of"
                things="providers"
                none="Nobody yet"
                readOnly={readOnly}
                values={new Set(ProvNums)}
                choices={choices(ProvNums)}
                onChange={(next) => set({ ProvNums: [...next] })}
              />
            ),
          },
        ]}
      />,
    );
  const erase = async (row: Assistant) => {
    const text = "They then review only their own dictations.";
    const title = `Remove ${userOf(row.UserNum)} from this list?`;
    if (!(await ask({ title, text, yes: "Remove", isDanger: true }))) return;
    said(await store(all.filter(({ UserNum }) => UserNum !== row.UserNum)));
  };
  return (
    <ListPage
      title="Who may review dictations for a provider"
      where={where}
      about="Each can always review their own."
      isReady={answer.data !== undefined && lists !== undefined}
      error={answer.error ?? error}
      onRetry={() => void answer.refetch()}
      allowed={allowed}
      onAdd={() => edit()}
    >
      <EditList<Assistant>
        label="Who may review"
        rows={all.toSorted((one, other) => userOf(one.UserNum).localeCompare(userOf(other.UserNum), "en-US"))}
        rowKey={({ UserNum }) => UserNum}
        nameOf={({ UserNum }) => userOf(UserNum)}
        onOpen={edit}
        columns={[
          { id: "user", head: "User", kind: "show", show: ({ UserNum }) => userOf(UserNum) },
          {
            id: "of",
            head: "May review the dictations of",
            kind: "show",
            show: ({ ProvNums }) => ProvNums.map(providerOf).join(", "),
          },
        ]}
        menu={(row) => [
          { text: readOnly ? "Open" : "Edit", onSelect: () => edit(row) },
          { text: "Remove", isDanger: true, ...allowed, onSelect: () => void erase(row) },
        ]}
      />
      {all.length === 0 && <p className={styles.quiet}>Nobody yet.</p>}
    </ListPage>
  );
}

const states = {
  Ready: { text: "Ready", kind: "good" },
  Loading: { text: "Starting", kind: "attention" },
  PausedForOtherProgram: { text: "Paused, as another program needs the computer", kind: "attention" },
  Offline: { text: "Nothing was heard from it", kind: "danger" },
} as const;

function Transcriber() {
  const { data, error, refetch } = useApi("getSpeechTranscriber", {}, { old: { types: ["speech.*"] } });
  const queue = useApi("getSpeechQueue", {}, { old: { types: ["speech.*"] } });
  const moment = useMoment();
  const now = data?.data;
  const waiting = queue.data?.data;
  const lines: readonly (readonly [string, string | null | undefined])[] = now
    ? [
        ["Runs on", [now.Device?.toUpperCase(), now.DeviceName].filter(Boolean).join(", ")],
        ["Model", now.Model],
        ["Version", now.Version],
        ["Running since", moment(now.DateTimeStarted)],
        ["Last heard", moment(now.DateTimeLastHeard)],
        ["Dictations waiting", waiting && String(waiting.Waiting)],
        ["Being written down", waiting && String(waiting.Transcribing)],
        ["Oldest one", moment(waiting?.OldestWaiting)],
      ]
    : [];
  return (
    <Card
      title="Transcription Computer"
      actions={
        <Button
          onPress={() => {
            void refetch();
            void queue.refetch();
          }}
        >
          Refresh
        </Button>
      }
    >
      <p className={styles.quiet}>{where}</p>
      {now ? (
        <>
          <p>
            <Mark kind={states[now.State].kind}>{states[now.State].text}</Mark>
          </p>
          {now.Problem === "FolderUnreachable" && (
            <p role="alert">It doesn't reach the folder of the recordings, so dictations would fail.</p>
          )}
          <dl className={styles.facts}>
            {lines.map(
              ([name, text]) =>
                text && (
                  <div key={name}>
                    <dt>{name}</dt>
                    <dd>{text}</dd>
                  </div>
                ),
            )}
          </dl>
        </>
      ) : error ? (
        <p role="alert">{faultText(error)}</p>
      ) : (
        <Loading />
      )}
    </Card>
  );
}
