// SPDX-License-Identifier: AGPL-3.0-or-later
// Setup > Scanners and Printers: those in the network, for everybody who uses the web app. In the Windows app each computer has its own
// (FormPrinterSetup.cs, FormImagingSetup.cs); its simple view, one printer for all papers, can be turned on and off here too.
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useApi } from "../../../app/data";
import { isPrefOn, useLists } from "../../../app/lists";
import { useSidePanel } from "../../../app/panel";
import { hasFeature } from "../../../app/picking/server";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { useSession } from "../../../app/session";
import { Button, blockedText } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { SwitchField, TextField } from "../../../ui/Field";
import { Mark } from "../../../ui/Mark";
import { PickField } from "../../../ui/PickField";
import { faultText, useListsAgain, useSaid } from "../asking";
import { EditList } from "../EditList";
import { ListPage } from "../ListPage";
import { RecordPanel } from "../RecordPanel";
import styles from "../Setup.module.css";
import { changed } from "../table";
import {
  addressFault,
  type Devices,
  devicesIn,
  inOrder,
  isEncrypted,
  type Kind,
  nameFault,
  type Offered,
  offeredWords,
  type Printer,
  prefName,
  queueFault,
  queueWords,
  readQueues,
  type Scanner,
  testScanner,
  tooMuch,
  withEntry,
} from "./list";

const where = "Setup > Scanners and Printers";
/** The list with the change in it, or why it can't be. */
type Change = (now: Devices) => Devices | string;

const unreadable = "The list that is stored can't be read, so nothing is changed in it here.";

export function NetworkDevices() {
  const { missing } = useRights();
  const allowed = missing("Setup");
  const able = useApi("getCapabilities", {});
  const has = hasFeature(able.data?.data.Parts ?? [], "/preferences", prefName);
  const mayRead = has && !allowed.needs;
  const { data, error, refetch } = useApi(
    "listPreferences",
    { Query: { PrefName: prefName } },
    { isOn: mayRead, old: { types: ["preference.*"] } },
  );
  const { save, isSaving } = useSave("savePreferences");
  const stored = data ? (data.data.Items[0]?.ValueString ?? "") : null;
  const all = stored === null ? null : devicesIn(stored);

  /** Nothing when it is saved, otherwise what is wrong. */
  const store = async (change: Change): Promise<string | null> => {
    // What a colleague has changed meanwhile stays: the change goes into the list as it is now.
    const fresh = await refetch();
    if (!fresh.data) return faultText(fresh.error);
    const ValueOld = fresh.data.data.Items[0]?.ValueString ?? "";
    const now = devicesIn(ValueOld);
    if (!now) return unreadable;
    const next = change(now);
    if (typeof next === "string") return next;
    const fault = tooMuch(next);
    if (fault) return fault;
    const Items = [{ PrefName: prefName, ValueString: JSON.stringify(next), ValueOld }];
    const saved = await save({ Body: { Items } });
    await refetch();
    return saved.ok ? null : faultText(saved.error);
  };

  const whyNot = allowed.needs
    ? blockedText(allowed)
    : able.data && !has
      ? "This practice's server can't keep the list yet. It comes with a later version. Until then the browser prints, to any printer of its computer, and nothing is scanned here."
      : data && !all
        ? unreadable
        : null;
  return (
    <>
      <div>
        <h2>Scanners and Printers</h2>
        <p className={styles.quiet}>
          Those in the practice's network, for everybody who uses Open PMS in a browser. The web server scans and prints
          with them.
        </p>
      </div>
      {whyNot ? (
        <Card title="In the network">
          <p>{whyNot}</p>
        </Card>
      ) : (
        <>
          <Scanners {...{ all, isSaving, store }} error={able.error ?? error} onRetry={() => void refetch()} />
          <Printers {...{ all, isSaving, store }} error={able.error ?? error} onRetry={() => void refetch()} />
        </>
      )}
      <Simple />
    </>
  );
}

interface ListProps {
  all: Devices | null;
  error: unknown;
  isSaving: boolean;
  store: (change: Change) => Promise<string | null>;
  onRetry: () => void;
}

/** What both lists do alike. */
function useEntries(kind: Kind, { all, store }: ListProps) {
  const said = useSaid();
  const ask = useAsk();
  const { close } = useSidePanel();
  const rows: readonly { Id: string; Name: string }[] = all?.[kind] ?? [];
  return {
    remove: async (row: Scanner | Printer) => {
      const text = "It stays as it is in the network. Nobody is offered it here any more.";
      if (!(await ask({ title: `Delete "${row.Name}"?`, text, yes: "Delete", isDanger: true }))) return;
      const fault = await store((now) => withEntry(now, kind, row, null));
      if (fault) return void said(fault);
      close();
    },
    /** By their places in the list as it is shown. */
    order: async (places: readonly number[]) => {
      const ids = places.flatMap((place) => rows[place - 1]?.Id ?? []);
      said(await store((now) => inOrder(now, kind, ids)));
    },
    placeOf: ({ Id }: { Id: string }) => rows.findIndex((one) => one.Id === Id) + 1,
  };
}

function Scanners(props: ListProps) {
  const { all, error, isSaving, store, onRetry } = props;
  const { open, close } = useSidePanel();
  const { remove, order, placeOf } = useEntries("Scanners", props);
  const rows = all?.Scanners ?? [];
  const edit = (row?: Scanner) =>
    open(
      <ScannerPanel
        key={row?.Id ?? ""}
        row={row}
        others={rows.filter(({ Id }) => Id !== row?.Id)}
        isSaving={isSaving}
        onSave={(change) => store((now) => withEntry(now, "Scanners", row, change))}
        onClose={close}
      />,
    );
  return (
    <ListPage
      title="Scanners"
      where={where}
      about="They speak AirScan (eSCL), without a driver."
      isReady={all !== null}
      error={error}
      onRetry={onRetry}
      onAdd={() => edit()}
    >
      {rows.length === 0 ? (
        <p className={styles.quiet}>There is none yet, so nobody can scan in the browser.</p>
      ) : (
        <EditList
          label="Scanners"
          rows={rows}
          rowKey={placeOf}
          nameOf={({ Name }) => Name}
          onOpen={edit}
          onOrder={(places) => void order(places)}
          menu={(row) => [
            { text: "Edit", onSelect: () => edit(row) },
            { text: "Delete", onSelect: () => void remove(row) },
          ]}
          columns={[
            { id: "name", head: "Name", kind: "show", show: ({ Name }) => Name },
            { id: "address", head: "Address", kind: "show", show: ({ Address }) => Address },
            {
              id: "safe",
              head: "Encrypted",
              isExtra: true,
              kind: "show",
              show: ({ Address }) => (isEncrypted(Address) ? <Mark kind="good">Yes</Mark> : <Mark>No</Mark>),
            },
          ]}
        />
      )}
    </ListPage>
  );
}

type ScannerDraft = Pick<Scanner, "Name" | "Address" | "CertificateMark">;

function ScannerPanel({
  row,
  others,
  isSaving,
  onSave,
  onClose,
}: {
  row: Scanner | undefined;
  others: readonly Scanner[];
  isSaving: boolean;
  onSave: (change: Partial<ScannerDraft>) => Promise<string | null>;
  onClose: () => void;
}) {
  const first = { Name: row?.Name ?? "", Address: row?.Address ?? "", CertificateMark: row?.CertificateMark ?? null };
  return (
    <RecordPanel<ScannerDraft>
      title={row ? "Edit Scanner" : "Add Scanner"}
      about={row?.Name}
      first={first}
      isSaving={isSaving}
      faultOf={({ Name, Address, CertificateMark }) =>
        nameFault(Name, others) ??
        addressFault(Address) ??
        (isEncrypted(Address) && !CertificateMark
          ? "Test the scanner first: the mark of its certificate is kept with it, so that no other device can take its place."
          : null)
      }
      onSave={(draft) => onSave(row ? changed(draft, row) : draft)}
      onClose={onClose}
      fields={() => [
        { kind: "text", name: "Name", label: "Name", required: true, maxLength: 100, hint: "As everybody sees it" },
        {
          kind: "own",
          label: "Address",
          show: (draft, set) => <AddressWithTest draft={draft} before={row} set={set} />,
        },
      ]}
    />
  );
}

/** The address, and what the scanner there says of itself. Another address has another certificate. */
function AddressWithTest({
  draft: { Address, CertificateMark },
  before,
  set,
}: {
  draft: ScannerDraft;
  before: Scanner | undefined;
  set: (change: Partial<ScannerDraft>) => void;
}) {
  const [tested, setTested] = useState<{ address: string; found: Offered | null; fault: string | null } | null>(null);
  const [isBusy, setBusy] = useState(false);
  const now = tested?.address === Address ? tested : null;
  const test = async () => {
    const fault = addressFault(Address);
    if (fault) return setTested({ address: Address, found: null, fault });
    setBusy(true);
    try {
      const found = await testScanner(Address);
      setTested({ address: Address, found, fault: null });
      set({ CertificateMark: found.CertificateMark });
    } catch (error) {
      setTested({ address: Address, found: null, fault: faultText(error) });
    } finally {
      setBusy(false);
    }
  };
  const isOther = Boolean(
    now?.found && before?.CertificateMark && before.Address === Address && before.CertificateMark !== CertificateMark,
  );
  return (
    <div className={styles.column}>
      <TextField
        label="Address"
        required
        maxLength={255}
        readOnly={isBusy}
        hint="Of a device in the practice's own network, as https://192.168.1.20"
        value={Address}
        onChange={(next) => set({ Address: next.trim(), CertificateMark: null })}
      />
      <div className={styles.line}>
        <Button busy={isBusy} onPress={() => void test()}>
          Test
        </Button>
      </div>
      {now?.fault && <p role="alert">{now.fault}</p>}
      {now?.found && (
        <section aria-label="What the scanner offers">
          <h3>It answers</h3>
          {now.found.Sources.length === 0 && <p>It offers nothing that can be used here.</p>}
          <ul>
            {offeredWords(now.found).map((words) => (
              <li key={words}>{words}</li>
            ))}
          </ul>
        </section>
      )}
      {isOther && (
        <p role="alert">
          Its certificate is another one than before. Save only if you know why, as after a new scanner or a reset of
          it.
        </p>
      )}
      {CertificateMark && (
        <p className={styles.sum}>
          <span className={styles.quiet}>Mark of its certificate (SHA-256)</span> {CertificateMark}
        </p>
      )}
      {Address && !isEncrypted(Address) && !addressFault(Address) && (
        <p className={styles.quiet}>
          Without encryption the pages can be read by others in the network. Use https:// if the scanner has it.
        </p>
      )}
    </div>
  );
}

function Printers(props: ListProps) {
  const { all, error, isSaving, store, onRetry } = props;
  const { open, close } = useSidePanel();
  const { remove, order, placeOf } = useEntries("Printers", props);
  const rows = all?.Printers ?? [];
  const edit = (row?: Printer) =>
    open(
      <PrinterPanel
        key={row?.Id ?? ""}
        row={row}
        others={rows.filter(({ Id }) => Id !== row?.Id)}
        isSaving={isSaving}
        onSave={(change) => store((now) => withEntry(now, "Printers", row, change))}
        onClose={close}
      />,
    );
  return (
    <ListPage
      title="Printers"
      where={where}
      about="Those that the print system of the web server's computer knows. New ones are added there. A tray for one kind of paper is a printer of its own."
      isReady={all !== null}
      error={error}
      onRetry={onRetry}
      onAdd={() => edit()}
    >
      {rows.length === 0 ? (
        <p className={styles.quiet}>There is none yet. The browser prints, to any printer of its computer.</p>
      ) : (
        <EditList
          label="Printers"
          rows={rows}
          rowKey={placeOf}
          nameOf={({ Name }) => Name}
          onOpen={edit}
          onOrder={(places) => void order(places)}
          menu={(row) => [
            { text: "Edit", onSelect: () => edit(row) },
            { text: "Delete", onSelect: () => void remove(row) },
          ]}
          columns={[
            { id: "name", head: "Name", kind: "show", show: ({ Name }) => Name },
            { id: "queue", head: "In the print system", kind: "show", show: ({ Queue }) => Queue },
          ]}
        />
      )}
    </ListPage>
  );
}

type PrinterDraft = Pick<Printer, "Name" | "Queue">;

function PrinterPanel({
  row,
  others,
  isSaving,
  onSave,
  onClose,
}: {
  row: Printer | undefined;
  others: readonly Printer[];
  isSaving: boolean;
  onSave: (change: Partial<PrinterDraft>) => Promise<string | null>;
  onClose: () => void;
}) {
  return (
    <RecordPanel<PrinterDraft>
      title={row ? "Edit Printer" : "Add Printer"}
      about={row?.Name}
      first={{ Name: row?.Name ?? "", Queue: row?.Queue ?? "" }}
      isSaving={isSaving}
      faultOf={({ Name, Queue }) => nameFault(Name, others) ?? queueFault(Queue)}
      onSave={(draft) => onSave(row ? changed(draft, row) : draft)}
      onClose={onClose}
      fields={() => [
        { kind: "text", name: "Name", label: "Name", required: true, maxLength: 100, hint: "As everybody sees it" },
        {
          kind: "own",
          label: "In the print system",
          show: ({ Queue }, set) => <QueueField queue={Queue} onChange={(next) => set({ Queue: next })} />,
        },
      ]}
    />
  );
}

/** One of those that the server's print system knows now; typed when it can't be asked. */
function QueueField({ queue, onChange }: { queue: string; onChange: (queue: string) => void }) {
  const { data, error } = useQuery({
    queryKey: ["print queues"],
    queryFn: ({ signal }) => readQueues(signal),
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  const label = "In the print system";
  if (error)
    return (
      <>
        <TextField label={label} required maxLength={127} value={queue} onChange={(next) => onChange(next.trim())} />
        <p role="alert">{`The printers can't be read from the print system. ${faultText(error)}`}</p>
      </>
    );
  const known = (data ?? []).map((one) => ({ value: one.Queue, ...queueWords(one) }));
  const isGone = Boolean(data && queue && !known.some(({ value }) => value === queue));
  const choices =
    queue && !known.some(({ value }) => value === queue) ? [...known, { value: queue, text: queue }] : known;
  return (
    <>
      <PickField
        label={label}
        required
        none={data ? "Choose one" : "Reading them"}
        value={queue || null}
        choices={choices}
        onChange={(next) => next && onChange(next)}
      />
      {isGone && <p role="alert">{`The print system doesn't know "${queue}" any more.`}</p>}
      {data?.length === 0 && <p className={styles.quiet}>The print system knows no printer yet.</p>}
    </>
  );
}

const simple = "One printer for all papers, on each computer";

/** FormPrinterSetup's "simple interface". Which printer it is, each computer says in the Windows app. */
function Simple() {
  const { lists } = useLists("Prefs");
  const { missing } = useRights();
  const allowed = missing("PrinterSetup");
  const { session } = useSession();
  const { save, isSaving } = useSave("useSimplePrinterSetup");
  const again = useListsAgain();
  const said = useSaid();
  const ask = useAsk();
  if (!lists) return null;
  const change = async (IsSimple: boolean) => {
    const text =
      "On every computer the choice of a printer for each kind of paper is deleted. Each then has one printer for all papers, and asks which one when it prints.";
    const question = { title: "Turn on the simple view?", text, yes: "Delete the choices", isDanger: true };
    if (IsSimple && !(await ask(question))) return;
    const sent = await save({ Body: { IsSimple, CompName: session?.Workstation.Name ?? "web" } });
    again("Prefs");
    said(sent, IsSimple ? "Each computer has one printer now." : "Each kind of paper can have its own printer again.");
  };
  return (
    <Card title="Printers of the Windows app">
      <SwitchField
        label={simple}
        hint="Off: each computer has a printer for each kind of paper. They are chosen in the Windows app, File > Printer."
        checked={isPrefOn(lists.Prefs, "EasyHidePrinters")}
        why={blockedText(allowed) ?? (isSaving ? "It is being saved" : undefined)}
        onChange={(isOn) => void change(isOn)}
      />
    </Card>
  );
}
