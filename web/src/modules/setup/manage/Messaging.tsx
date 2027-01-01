// SPDX-License-Identifier: AGPL-3.0-or-later
// Messaging Setup (FormMessagingSetup.cs, FormSigElementDefEdit.cs) and Messaging Buttons (FormMessagingButSetup.cs, FormSigButDefEdit.cs).
import { type ChangeEvent, useEffect, useRef, useState } from "react";
import type { Schemas } from "../../../api/types";
import { useLists } from "../../../app/lists";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { ChoiceField, TextField } from "../../../ui/Field";
import { Icon } from "../../../ui/Icon";
import { Mark } from "../../../ui/Mark";
import { Loading } from "../../../ui/States";
import { faultText, useListsAgain, useSaid } from "../asking";
import { toField } from "../colors";
import { EditList } from "../EditList";
import { ListPage } from "../ListPage";
import { RecordPanel } from "../RecordPanel";
import styles from "../Setup.module.css";
import { changed, type Table, useTable } from "../table";
import { type Element, movesOf, numberIn, type Place, placesOf, type SigButton, sentBy } from "./buttons";
import { base64Of } from "./bytes";
import { bytesOf, isWav, longest, record, recordedAsWav } from "./sounds";

type Type = Schemas["SignalElementType"];
const types: readonly { value: Type; text: string; title: string; about: string }[] = [
  { value: "User", text: "User", title: "Users", about: "To and From" },
  { value: "Extra", text: "Extra", title: "Extras", about: "Said first" },
  { value: "Message", text: "Message", title: "Messages", about: "One click sends" },
];

const elementsTable: Table<"SigElementDefNum"> = {
  lists: ["SigElementDefs"],
  key: "SigElementDefNum",
  get: "getSigElementDef",
  create: "createSigElementDef",
  update: "updateSigElementDef",
  remove: "deleteSigElementDef",
};

/** Nothing at all is white, which means no light. */
const Light = ({ of: { LightRow, LightColor } }: { of: Element }) =>
  LightRow > 0 && (
    // The color as the practice chose it, shown beside its row's number.
    <span className={styles.swatch} style={{ backgroundColor: toField(LightColor) }} aria-hidden />
  );

export function Messaging() {
  const { lists, error } = useLists("SigElementDefs");
  return (
    <>
      <div>
        <h2>Messaging Setup</h2>
        <p className={styles.quiet}>Setup &gt; Manage &gt; Messaging</p>
      </div>
      {lists ? (
        types.map(({ value }) => <Elements key={value} type={value} all={lists.SigElementDefs} />)
      ) : error ? (
        <p role="alert">{faultText(error)}</p>
      ) : (
        <Loading />
      )}
    </>
  );
}

function Elements({ type, all }: { type: Type; all: readonly Element[] }) {
  const { missing } = useRights();
  const { open, close } = useSidePanel();
  const { remove } = useTable<"SigElementDefNum", Element>(elementsTable);
  const reorder = useSave("reorderSigElementDefs");
  const again = useListsAgain();
  const said = useSaid();
  const ask = useAsk();
  const allowed = missing("Setup");
  const readOnly = Boolean(allowed.needs || allowed.why);
  const { title, about, text } = types.find(({ value }) => value === type) ?? { title: "", about: "", text: "" };
  const rows = all
    .filter(({ SigElementType }) => SigElementType === type)
    .toSorted((one, other) => one.ItemOrder - other.ItemOrder);
  const edit = (row?: Element) =>
    void open(
      <ElementPanel key={row?.SigElementDefNum ?? type} row={row} type={type} readOnly={readOnly} onClose={close} />,
    );
  const order = async (keys: readonly number[]) => {
    const Items = keys.flatMap((SigElementDefNum, ItemOrder) =>
      rows.find((one) => one.SigElementDefNum === SigElementDefNum)?.ItemOrder === ItemOrder
        ? []
        : [{ SigElementDefNum, ItemOrder }],
    );
    if (Items.length > 0) said(await reorder.save({ Body: { Items } }));
    again("SigElementDefs");
  };
  const erase = async (row: Element) => {
    const question = { title: `Delete "${row.SigText}"?`, text: "Buttons that send it lose it.", yes: "Delete" };
    if (!(await ask({ ...question, isDanger: true }))) return;
    const fault = await remove(row);
    if (fault) await ask({ title: "It isn't deleted", text: fault, yes: "OK" });
  };
  return (
    <Card
      title={title}
      actions={
        <Button icon="add" {...allowed} onPress={() => edit()}>
          {`Add ${text}`}
        </Button>
      }
    >
      <p className={styles.quiet}>{about}</p>
      <EditList<Element>
        label={title}
        rows={rows}
        rowKey={({ SigElementDefNum }) => SigElementDefNum}
        nameOf={({ SigText }) => SigText}
        onOpen={edit}
        {...(!readOnly && { onOrder: (keys: readonly number[]) => void order(keys) })}
        columns={[
          { id: "text", head: "Text", kind: "show", show: ({ SigText }) => SigText },
          {
            id: "light",
            head: "Light Row",
            width: "7rem",
            kind: "show",
            show: (row) =>
              row.LightRow > 0 && (
                <span className={styles.line}>
                  <Light of={row} />
                  {row.LightRow}
                </span>
              ),
          },
          {
            id: "sound",
            head: "Sound",
            width: "5rem",
            kind: "show",
            show: ({ Sound }) =>
              Sound && (
                <>
                  <Icon name="alert" />
                  <span className="only-read">Has a sound</span>
                </>
              ),
          },
        ]}
        menu={(row) => [
          { text: readOnly ? "Open" : "Edit", onSelect: () => edit(row) },
          { text: "Delete", isDanger: true, ...allowed, onSelect: () => void erase(row) },
        ]}
      />
      {rows.length === 0 && <p className={styles.quiet}>There are none yet.</p>}
    </Card>
  );
}

interface ElementDraft {
  SigElementType: Type;
  SigText: string;
  LightRow: string;
  LightColor: number;
  Sound: string;
}
/** White. */
const noColor = -1;

function ElementPanel({
  row,
  type,
  readOnly,
  onClose,
}: {
  row: Element | undefined;
  type: Type;
  readOnly: boolean;
  onClose: () => void;
}) {
  const { save, isSaving } = useTable<"SigElementDefNum", Element>(elementsTable);
  const first: ElementDraft = {
    SigElementType: row?.SigElementType ?? type,
    SigText: row?.SigText ?? "",
    LightRow: String(row?.LightRow ?? 0),
    LightColor: row?.LightColor ?? noColor,
    Sound: row?.Sound ?? "",
  };
  const body = (draft: ElementDraft) => ({ ...draft, LightRow: numberIn(draft.LightRow, 255) ?? 0 });
  return (
    <RecordPanel<ElementDraft>
      title={row ? "Edit Message Element" : "Add Message Element"}
      first={first}
      readOnly={readOnly}
      isSaving={isSaving}
      faultOf={({ SigText, LightRow }) =>
        !SigText
          ? "Please enter a text description first."
          : numberIn(LightRow, 255) === null
            ? "The Light Row must be 0 to 255."
            : null
      }
      onSave={(draft) => save(row, row ? changed(body(draft), body(first)) : body(draft))}
      onClose={onClose}
      fields={() => [
        { kind: "choice", name: "SigElementType", label: "Type", choices: types },
        { kind: "text", name: "SigText", label: "Text", required: true },
        {
          kind: "text",
          name: "LightRow",
          label: "Light Row",
          hint: "Which button lights up. 0 for none.",
          letters: 5,
          isNumber: true,
        },
        { kind: "color", name: "LightColor", label: "Light Color" },
        {
          kind: "own",
          label: "Sound",
          show: ({ Sound }, set) => (
            <SoundField sound={Sound} readOnly={readOnly} onChange={(next) => set({ Sound: next })} />
          ),
        },
      ]}
    />
  );
}

function SoundField({
  sound,
  readOnly,
  onChange,
}: {
  sound: string;
  readOnly: boolean;
  onChange: (sound: string) => void;
}) {
  const file = useRef<HTMLInputElement>(null);
  const stop = useRef<(() => Promise<Blob>) | null>(null);
  const [since, setSince] = useState<number | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [fault, setFault] = useState<string | null>(null);
  // The microphone isn't left on when the panel closes.
  useEffect(() => () => void stop.current?.(), []);
  const give = (name?: string) => {
    const bytes = bytesOf(sound);
    if (!bytes || !isWav(bytes)) return setFault("Invalid sound");
    const address = URL.createObjectURL(new Blob([bytes], { type: "audio/wav" }));
    setTimeout(() => URL.revokeObjectURL(address), 60_000);
    if (!name) return void new Audio(address).play().catch(() => setFault("The browser couldn't play it."));
    const link = document.createElement("a");
    link.href = address;
    link.download = name;
    link.click();
  };
  const take = async (event: ChangeEvent<HTMLInputElement>) => {
    const [chosen] = event.target.files ?? [];
    event.target.value = "";
    if (!chosen) return;
    if (!isWav(new Uint8Array(await chosen.arrayBuffer()))) return setFault("Only a WAV file can be a sound.");
    setFault(null);
    onChange(await base64Of(chosen));
  };
  const begin = async () => {
    setFault(null);
    try {
      stop.current = await record();
      setSeconds(0);
      setSince(Date.now());
    } catch {
      setFault("There is no microphone that this page may use.");
    }
  };
  const end = async () => {
    const recorded = await stop.current?.();
    stop.current = null;
    setSince(null);
    if (!recorded) return;
    try {
      onChange(await base64Of(new Blob([await recordedAsWav(recorded)])));
    } catch {
      setFault("Nothing was recorded.");
    }
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: one clock for one recording
  useEffect(() => {
    if (since === null) return;
    const clock = setInterval(() => {
      const now = Math.floor((Date.now() - since) / 1000);
      setSeconds(now);
      if (now >= longest) void end();
    }, 250);
    return () => clearInterval(clock);
  }, [since]);
  return (
    <section aria-label="Sound">
      <h3>Sound</h3>
      <p className={styles.quiet} role="status">
        {since !== null
          ? `Recording: ${seconds} of at most ${longest} seconds`
          : sound
            ? "It has a sound."
            : "It has no sound."}
      </p>
      {fault && <p role="alert">{fault}</p>}
      <div className={styles.line}>
        {sound && since === null && (
          <>
            <Button onPress={() => give()}>Play</Button>
            <Button onPress={() => give("message.wav")}>Export</Button>
          </>
        )}
        {!readOnly && since === null && (
          <>
            <Button onPress={() => void begin()}>Record New</Button>
            <Button onPress={() => file.current?.click()}>Import</Button>
            {sound && <Button onPress={() => onChange("")}>Delete sound</Button>}
          </>
        )}
        {since !== null && (
          <Button kind="primary" onPress={() => void end()}>
            Stop
          </Button>
        )}
      </div>
      <input
        ref={file}
        type="file"
        accept=".wav,audio/wav"
        hidden
        aria-label="A sound"
        onChange={(event) => void take(event)}
      />
    </section>
  );
}

const buttonsTable: Table<"SigButDefNum"> = {
  lists: ["SigButDefs"],
  key: "SigButDefNum",
  get: "getSigButDef",
  create: "createSigButDef",
  update: "updateSigButDef",
  remove: "deleteSigButDef",
};

export function MessagingButtons() {
  const { lists, error, refetch } = useLists("SigButDefs", "SigElementDefs", "Computers");
  const { missing } = useRights();
  const { open, close } = useSidePanel();
  const { remove } = useTable<"SigButDefNum", SigButton>(buttonsTable);
  const reorder = useSave("reorderSigButDefs");
  const again = useListsAgain();
  const said = useSaid();
  const ask = useAsk();
  const [computer, setComputer] = useState("");
  const allowed = missing("Setup");
  const readOnly = Boolean(allowed.needs || allowed.why);
  const places = placesOf(lists?.SigButDefs ?? [], computer);
  const elements = lists?.SigElementDefs ?? [];
  const nameOf = ({ at, button }: Place) => button?.ButtonText ?? `Place ${at + 1}, empty`;
  const edit = (place: Place) =>
    void open(
      <ButtonPanel
        key={`${computer} ${place.at}`}
        place={place}
        computer={computer}
        elements={elements}
        readOnly={readOnly}
        onClose={close}
      />,
    );
  const order = async (keys: readonly number[]) => {
    const Items = movesOf(places, keys);
    if (Items.length > 0) said(await reorder.save({ Body: { Items: [...Items] } }));
    again("SigButDefs");
  };
  const erase = async (button: SigButton) => {
    const text = button.ComputerName ? `It is only for ${button.ComputerName}.` : "It goes from all computers.";
    if (!(await ask({ title: `Delete "${button.ButtonText}"?`, text, yes: "Delete", isDanger: true }))) return;
    const fault = await remove(button);
    if (fault) await ask({ title: "It isn't deleted", text: fault, yes: "OK" });
  };
  return (
    <ListPage
      title="Messaging Buttons"
      where="Setup > Manage"
      about="40 places for all computers. A computer may have its own in some of them, which cover those of all. Drag to move."
      isReady={lists !== undefined}
      error={error}
      onRetry={refetch}
    >
      <ChoiceField
        label="Computer"
        value={computer}
        choices={[
          { value: "", text: "All" },
          ...(lists?.Computers ?? [])
            .map(({ CompName }) => ({ value: CompName, text: CompName }))
            .toSorted((one, other) => one.text.localeCompare(other.text, "en-US")),
        ]}
        onChange={setComputer}
      />
      <EditList<Place>
        label="Buttons"
        rows={places}
        rowKey={({ at }) => at}
        nameOf={nameOf}
        isQuiet={({ button }) => !button}
        nameAt={1}
        onOpen={edit}
        {...(!readOnly && { onOrder: (keys: readonly number[]) => void order(keys) })}
        columns={[
          { id: "place", head: "Place", width: "4rem", kind: "show", show: ({ at }) => at + 1 },
          {
            id: "text",
            head: "Button",
            kind: "show",
            show: ({ button }) => button?.ButtonText ?? "empty",
          },
          {
            id: "sends",
            head: "Sends",
            kind: "show",
            isExtra: true,
            show: ({ button }) =>
              button &&
              sentBy(button, elements)
                .map(({ SigText }) => SigText)
                .join(", "),
          },
          {
            id: "for",
            head: "For",
            width: "7rem",
            kind: "show",
            show: ({ isOfAll }) => isOfAll && <Mark>All</Mark>,
          },
        ]}
        menu={(place) => {
          const { button, isOfAll } = place;
          const own = button && !isOfAll ? button : undefined;
          return [
            {
              text: !button ? "Add" : isOfAll ? "Make one for this computer" : "Edit",
              ...allowed,
              onSelect: () => edit(place),
            },
            ...(own ? [{ text: "Delete", isDanger: true, ...allowed, onSelect: () => void erase(own) }] : []),
          ];
        }}
      />
    </ListPage>
  );
}

interface ButtonDraft {
  ButtonText: string;
  SigElementDefNumUser: number | null;
  SigElementDefNumExtra: number | null;
  SigElementDefNumMsg: number | null;
  SynchIcon: string;
}

function ButtonPanel({
  place: { at, button, isOfAll },
  computer,
  elements,
  readOnly,
  onClose,
}: {
  place: Place;
  computer: string;
  elements: readonly Element[];
  readOnly: boolean;
  onClose: () => void;
}) {
  const { save, isSaving } = useTable<"SigButDefNum", SigButton>(buttonsTable);
  // One of all computers is the beginning of an own one, and stays as it is.
  const row = isOfAll ? undefined : button;
  const first: ButtonDraft = {
    ButtonText: button?.ButtonText ?? "",
    SigElementDefNumUser: button?.SigElementDefNumUser || null,
    SigElementDefNumExtra: button?.SigElementDefNumExtra || null,
    SigElementDefNumMsg: button?.SigElementDefNumMsg || null,
    SynchIcon: String(button?.SynchIcon ?? 0),
  };
  const body = (draft: ButtonDraft) => ({ ...draft, SynchIcon: numberIn(draft.SynchIcon || "0", 9) ?? 0 });
  const choicesOf = (type: Type) =>
    elements
      .filter(({ SigElementType }) => SigElementType === type)
      .toSorted((one, other) => one.ItemOrder - other.ItemOrder)
      .map(({ SigElementDefNum, SigText }) => ({ value: SigElementDefNum, text: SigText }));
  return (
    <RecordPanel<ButtonDraft>
      title={row ? "Edit Message Button" : "Add Message Button"}
      about={`Place ${at + 1}, ${computer ? `only for ${computer}` : "for all computers"}`}
      first={first}
      readOnly={readOnly}
      isSaving={isSaving}
      faultOf={({ ButtonText, SynchIcon }) =>
        !ButtonText
          ? "Please enter a text description first."
          : numberIn(SynchIcon || "0", 9) === null
            ? "The Sync Icon must be 0 to 9."
            : null
      }
      onSave={(draft) =>
        save(row, row ? changed(body(draft), body(first)) : { ...body(draft), ButtonIndex: at, ComputerName: computer })
      }
      onClose={onClose}
      fields={() => [
        { kind: "text", name: "ButtonText", label: "Text", required: true },
        { kind: "record", name: "SigElementDefNumUser", label: "To User", choices: choicesOf("User") },
        { kind: "record", name: "SigElementDefNumExtra", label: "Extras", choices: choicesOf("Extra") },
        { kind: "record", name: "SigElementDefNumMsg", label: "Message", choices: choicesOf("Message") },
        {
          kind: "own",
          label: "Sync Icon",
          show: ({ SynchIcon }, set) => (
            <TextField
              label="Sync Icon"
              hint="The cell of the Windows app's icon that lights up with it: 1 to 9, 0 for none."
              letters={4}
              inputMode="numeric"
              readOnly={readOnly}
              value={SynchIcon}
              onChange={(next) => set({ SynchIcon: next })}
            />
          ),
        },
      ]}
    />
  );
}
