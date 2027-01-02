// SPDX-License-Identifier: AGPL-3.0-or-later
// HL7 Def Edit (FormHL7DefEdit.cs): one definition on a page of its own, with its messages below it, all saved together.
import { useState } from "react";
import type { BuiltInHl7 } from "../../../api/client";
import { useAddress } from "../../../app/address";
import { useApi } from "../../../app/data";
import { defsOf, useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useUnsaved } from "../../../app/panel";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { type Blocked, Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { ChoiceField, Fields, NoteField, SwitchField, TextField } from "../../../ui/Field";
import { PickField } from "../../../ui/PickField";
import { Failed, Loading } from "../../../ui/States";
import { useMoment } from "../advanced/times";
import { faultText } from "../asking";
import { isKindServed } from "./Definitions";
import { old, useBuiltIn, useHl7 } from "./reading";
import { bodyOf, type Draft, draftOf, faultOf, isLab, modes, type Served, treeFault, type Whole } from "./rules";
import { Tree } from "./Tree";

/** `number`: one that is stored. Else a built-in one that is off, by its kind. */
export function Definition({ number, kind }: { number: number; kind: string | undefined }) {
  const builtIn = useBuiltIn();
  const { served, allowed, error: unknown, refetch: again } = useHl7();
  const answer = useApi("getHL7DefWhole", { Path: { HL7DefNum: number } }, { isOn: number > 0, old });
  const error = builtIn.error ?? unknown ?? answer.error;
  const retry = () => {
    void builtIn.refetch();
    void again();
    if (number > 0) void answer.refetch();
  };
  const stored = answer.data?.data as Whole | undefined;
  const type = stored ? (stored.IsInternal ? stored.InternalType : undefined) : kind;
  const own = builtIn.data?.Definitions.find(({ InternalType }) => InternalType === type);
  // What is stored of a built-in one is its head alone.
  const whole: Whole | undefined = stored
    ? { ...stored, ...(stored.IsInternal && { Messages: own?.Messages ?? [] }) }
    : number > 0
      ? undefined
      : own && { ...own, IsInternal: true, IsEnabled: false };
  if (error && !(whole && builtIn.data && served))
    return (
      <Failed title="The definition isn't here" onRetry={retry}>
        <p>{faultText(error)}</p>
      </Failed>
    );
  if (!builtIn.data || !served) return <Loading />;
  if (!whole) return number > 0 ? <Loading /> : <p role="alert">There is no such definition.</p>;
  return (
    <Editor
      key={number || kind}
      first={whole}
      firstEtag={answer.data?.etag ?? null}
      exchange={stored?.Exchange}
      known={builtIn.data.Fields}
      served={served}
      allowed={allowed}
    />
  );
}

const shows: readonly { value: Draft["ShowDemographics"]; text: string }[] = [
  { value: "Hide", text: "Hide" },
  { value: "Show", text: "Show" },
  { value: "Change", text: "Change" },
  { value: "ChangeAndAdd", text: "Change and add patients" },
];

function Editor({
  first,
  firstEtag,
  exchange,
  known,
  served,
  allowed,
}: {
  first: Whole;
  firstEtag: string | null;
  exchange: Whole["Exchange"];
  known: BuiltInHl7["Fields"];
  served: Served;
  allowed: Blocked;
}) {
  // As it was when one began, with its version: what a colleague saves meanwhile is refused by the server, and said.
  const [whole, setWhole] = useState(first);
  const [etag, setEtag] = useState(firstEtag);
  const [start, setStart] = useState(() => draftOf(first));
  const [draft, setDraft] = useState(start);
  const [fault, setFault] = useState<string | null>(null);
  const [, setAddress] = useAddress();
  const { save, isSaving } = useSave("saveHL7Def", { record: "the definition" });
  const { lists } = useLists("Defs", "Programs");
  const ask = useAsk();
  const tell = useTell();
  const isChanged = JSON.stringify(draft) !== JSON.stringify(start);
  const [isLeaving, setLeaving] = useState(false);
  useUnsaved(isChanged && !isLeaving);
  const isInternal = whole.IsInternal ?? false;
  const isLaboratory = isLab(whole);
  const isReadOnly = Boolean(allowed.needs || allowed.why);
  /** As in the Windows app: the head of one that is off is only to be read, but for the note. */
  const isHeadFixed = isReadOnly || !draft.IsEnabled;
  const put = (change: Partial<Draft>) => {
    setDraft((now) => ({ ...now, ...change }));
    setFault(null);
  };
  const close = () => setAddress({ Definition: undefined, BuiltIn: undefined });

  const turn = (isOn: boolean) => {
    if (isOn && !isKindServed(served, whole.InternalType)) {
      setFault("This server doesn't exchange the messages of this kind of definition yet.");
      return;
    }
    put({ IsEnabled: isOn });
  };
  const showPatients = async (ShowDemographics: Draft["ShowDemographics"]) => {
    const question = {
      title: "Allow adding patients here?",
      text: "Patients can then be added in this program while another program sends them too. A patient added here is not in the other program, and can get a second chart when it sends that patient later.",
      yes: "Allow",
      isCareful: true,
    };
    if (ShowDemographics === "ChangeAndAdd" && draft.ShowDemographics !== ShowDemographics && !(await ask(question)))
      return;
    put({ ShowDemographics });
  };
  const store = async () => {
    const wrong = faultOf(draft, whole) ?? (isInternal || isLaboratory ? null : treeFault(draft.messages));
    setFault(wrong);
    if (wrong) return;
    const isTurnedOff = isInternal && Boolean(whole.IsEnabled) && !draft.IsEnabled;
    const question = {
      title: "Turn it off?",
      text: "A built-in definition is stored only while it is on. What was changed in it is lost, and no message is exchanged by it any more.",
      yes: "Turn off",
      isCareful: true,
    };
    if (isTurnedOff && !(await ask(question))) return;
    const saved = await save({ Body: bodyOf(draft, whole, served) }, { etag });
    if (!saved.ok) return setFault(faultText(saved.error));
    tell({ kind: "done", text: isTurnedOff ? "It is turned off." : "The definition is saved." });
    // A built-in one has another number now, or none: one goes on from the list.
    if (isInternal && (isTurnedOff || !whole.HL7DefNum)) {
      setLeaving(true);
      return close();
    }
    const now: Whole = { ...saved.data, ...(isInternal && { Messages: whole.Messages ?? [] }) };
    const next = draftOf(now);
    setWhole(now);
    setEtag(saved.etag);
    setStart(next);
    setDraft(next);
  };
  const takesOver =
    draft.IsEnabled &&
    !whole.IsEnabled &&
    lists?.Programs.some(({ ProgName, Enabled }) => Enabled && ProgName === "eClinicalWorks");
  const nothing: Blocked =
    isInternal && !whole.IsEnabled && !draft.IsEnabled
      ? { why: "A built-in definition is stored only while it is on." }
      : isChanged
        ? {}
        : { why: "Nothing was changed." };
  const fixed: Blocked = isInternal
    ? { why: "The messages of a built-in definition can't be changed. Copy it first." }
    : isLaboratory
      ? { why: "The messages and segments of a laboratory's definition can't be changed." }
      : allowed;
  const text = (name: keyof Draft & string, label: string, more: { hint?: string; letters?: number } = {}) => (
    <TextField
      label={label}
      {...more}
      maxLength={255}
      readOnly={isHeadFixed}
      value={draft[name] as string}
      onChange={(value) => put({ [name]: value })}
    />
  );
  const mark = (name: keyof Draft & string, label: string, usual: string) => (
    <TextField
      label={label}
      hint={`Usually ${usual}`}
      letters={5}
      maxLength={5}
      readOnly={isHeadFixed}
      value={draft[name] as string}
      onChange={(value) => put({ [name]: value })}
    />
  );
  const choose = (name: keyof Draft & string, label: string, hint?: string) => (
    <SwitchField
      label={label}
      hint={hint}
      checked={draft[name] as boolean}
      why={isReadOnly ? "You may look at it only." : isHeadFixed ? "Turn the definition on first." : undefined}
      onChange={(value) => put({ [name]: value })}
    />
  );
  const categories = lists
    ? defsOf(lists.Defs, "ImageCats", { withHidden: true }).map(({ DefNum, ItemName, IsHidden }) => ({
        value: DefNum,
        text: ItemName,
        isHidden: IsHidden,
      }))
    : [];
  return (
    <>
      <Card
        title={whole.Description || "HL7 Definition"}
        icon="settings"
        actions={
          <>
            <Button onPress={close}>{isReadOnly ? "Close" : "Back to the list"}</Button>
            <Button kind="primary" {...nothing} {...allowed} busy={isSaving} onPress={() => void store()}>
              Save
            </Button>
          </>
        }
      >
        {fault && <Bar kind="danger">{fault}</Bar>}
        {exchange && whole.IsEnabled && <HowItGoes exchange={exchange} />}
        <SwitchField
          label="Enabled"
          hint={
            isLaboratory
              ? "It stands beside the other definition that is on."
              : "One at a time, and that of a laboratory beside it."
          }
          checked={draft.IsEnabled}
          why={isReadOnly ? "You may look at it only." : undefined}
          onChange={turn}
        />
        {takesOver && (
          <Bar kind="warning">
            The eClinicalWorks program link is enabled. This definition will now control the HL7 messages.
          </Bar>
        )}
        <Fields>
          {text("Description", "Description")}
          <TextField
            label="Kind"
            value={`${whole.InternalType ?? ""}${isInternal ? ", built in" : ", a copy"}`}
            readOnly
            onChange={() => {}}
          />
          <ChoiceField
            label="Mode"
            hint={isLaboratory ? "A laboratory's results come by SFTP." : "How the messages travel."}
            readOnly={isHeadFixed || isLaboratory}
            choices={(Object.keys(modes) as Draft["ModeTx"][]).map((value) => ({ value, text: modes[value] }))}
            value={draft.ModeTx}
            onChange={(ModeTx) => put({ ModeTx })}
          />
        </Fields>
        {draft.ModeTx === "File" && (
          <Fields>
            {text("IncomingFolder", "Inbound Folder", { hint: "On a share that the server reaches." })}
            {text("OutgoingFolder", "Outbound Folder")}
          </Fields>
        )}
        {draft.ModeTx === "TcpIp" && (
          <>
            <Fields>
              {text("IncomingPort", "Inbound Port", { hint: "Such as 5845", letters: 8 })}
              {text("OutgoingIpPort", "Outbound IP:Port", { hint: "Such as 192.168.0.23:5846" })}
            </Fields>
            {!isLaboratory && (
              <NoteField
                label="Addresses That May Send"
                hint="One IP address in each line, 20 at most. Without one nobody may send a message."
                rows={3}
                readOnly={isHeadFixed}
                value={draft.addresses}
                onChange={(addresses) => put({ addresses })}
              />
            )}
          </>
        )}
        {draft.ModeTx === "Sftp" && (
          <Fields>
            {text("SftpInSocket", "SFTP Server", { hint: "Address and port, such as files.example.com:22" })}
            {text("IncomingFolder", "Folder With the Results", { hint: "Such as ./results" })}
            {text("SftpUsername", "User Name")}
            <TextField
              label="Password"
              type="password"
              hint={whole.SftpPasswordIsSet ? "One is stored. Left empty it stays." : "None is stored."}
              maxLength={100}
              readOnly={isHeadFixed}
              value={draft.password}
              onChange={(password) => put({ password })}
            />
            <PickField
              label="Image Category of the Results"
              canBeNone
              none="None"
              showHidden="Show hidden"
              readOnly={isHeadFixed}
              choices={categories}
              value={draft.LabResultImageCat}
              onChange={(LabResultImageCat) => put({ LabResultImageCat })}
            />
          </Fields>
        )}
        <NoteField label="Note" rows={3} readOnly={isReadOnly} value={draft.Note} onChange={(Note) => put({ Note })} />
      </Card>
      <Card title="Marks Between the Parts" level={2}>
        <Fields columns={4}>
          {mark("FieldSeparator", "Field", "|")}
          {mark("RepetitionSeparator", "Repetition", "~")}
          {mark("ComponentSeparator", "Component", "^")}
          {mark("SubcomponentSeparator", "Subcomponent", "&")}
          {mark("EscapeCharacter", "Escape", "\\")}
        </Fields>
      </Card>
      {!isLaboratory && (
        <Card title="In This Program" level={2}>
          <Fields>
            <ChoiceField
              label="Demographics of Patients"
              hint="Address and so on. What is changed here may be overwritten by incoming messages."
              readOnly={isHeadFixed}
              choices={shows}
              value={draft.ShowDemographics}
              onChange={(value) => void showPatients(value)}
            />
          </Fields>
          {choose("ShowAppts", "Show Appointments Module")}
          {choose("ShowAccount", "Show Account Module")}
          {choose("IsProcApptEnforced", "Warn of procedures without an appointment")}
          {choose(
            "IsQuadAsToothNum",
            "Send the quadrant as tooth number",
            "In FT1-26 of outgoing charges, for programs that expect it there.",
          )}
          {whole.InternalType?.startsWith("eCW") &&
            choose(
              "HasLongDCodes",
              "Send long D codes",
              "Codes of more than 5 characters go whole. Else they are cut.",
            )}
        </Card>
      )}
      <Tree
        messages={draft.messages}
        known={known}
        fixed={fixed}
        fieldsFixed={isInternal ? fixed : allowed}
        onChange={(change) => {
          setDraft((now) => ({ ...now, messages: change(now.messages) }));
          setFault(null);
        }}
      />
    </>
  );
}

function HowItGoes({ exchange }: { exchange: NonNullable<Whole["Exchange"]> }) {
  const moment = useMoment();
  const last = exchange.DateTLastContact ? `Last contact ${moment(exchange.DateTLastContact)}.` : "No contact yet.";
  return exchange.IsRunning ? (
    <Bar kind="done">The server exchanges the messages. {last}</Bar>
  ) : (
    <Bar kind="warning">
      {exchange.ProblemText ?? "The messages aren't exchanged now."} {last}
    </Bar>
  );
}
