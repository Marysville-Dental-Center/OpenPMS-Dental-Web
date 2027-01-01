// SPDX-License-Identifier: AGPL-3.0-or-later
// One clearinghouse in parts (FormClearinghouseEdit.cs), for the practice and for each clinic.
import { type ReactNode, useState } from "react";
import type { Schemas } from "../../../api/types";
import { isPrefOn, type ListRows, prefOf } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { ChoiceField, Fields, NoteField, RadioField, SwitchField, TextField } from "../../../ui/Field";
import { Segments } from "../../../ui/Segments";
import { faultText, useListsAgain } from "../asking";
import { Opened } from "../Opened";
import { RecordPanel } from "../RecordPanel";
import setup from "../Setup.module.css";
import {
  type Bridge,
  bridges,
  clearingFault,
  clinicOf,
  clinicRow,
  type Draft,
  draftOf,
  formats,
  hasServices,
  isCanadian,
  isOldFormat,
  isX12,
  type Own,
  type Secret,
  savingOf,
  takesAttachments,
  withBridge,
} from "./clearing";
import styles from "./Insurance.module.css";

type Whole = Schemas["ClearinghouseEdit"];
interface Props {
  number: number | null;
  /** None where the practice has no clinics. */
  clinics: readonly ListRows["Clinics"][];
  /** The one that the list shows. */
  clinic: number;
  /** Only the clinics are theirs to change, not the practice. */
  isLimited: boolean;
  prefs: readonly ListRows["Prefs"][];
  programs: readonly ListRows["Programs"][];
  readOnly: boolean;
  remove: (() => Promise<string | null | undefined>) | undefined;
  onClose: () => void;
}

export function ClearinghousePanel(props: Props) {
  const { number, onClose } = props;
  if (number === null) return <Form {...props} whole={undefined} etag={null} />;
  return (
    <Opened
      name="getClearinghouseEdit"
      inputs={{ Path: { ClearinghouseNum: number } }}
      title="Edit Clearinghouse or Direct Carrier"
      onClose={onClose}
    >
      {(whole, etag) => <Form {...props} whole={whole} etag={etag} />}
    </Opened>
  );
}

type Part = "signIn" | "x12" | "services" | "payors";
/** With the connection itself: two settings of the practice, and what DentalXChange has given it. */
interface More {
  prefs: Readonly<Record<string, boolean>>;
  DxcPartnerClient: string;
  DxcPartnerServiceID: string;
}
const practicesOnly = "Only under Unassigned/Default.";

function Form({
  number,
  whole,
  etag,
  clinics,
  clinic: firstClinic,
  isLimited,
  prefs,
  programs,
  readOnly,
  remove,
  onClose,
}: Props & { whole: Whole | undefined; etag: string | null }) {
  const [first] = useState(() => draftOf(whole ?? {}));
  const [start] = useState<Draft & { more: More }>({
    ...first,
    more: { prefs: {}, DxcPartnerClient: "", DxcPartnerServiceID: "" },
  });
  const [part, setPart] = useState<Part>("signIn");
  const [clinic, setClinic] = useState(firstClinic);
  const [senders, setSenders] = useState<Record<string, boolean>>(() => ({
    "0": first.SenderTIN !== "",
    ...Object.fromEntries(
      Object.entries(first.clinics)
        .filter(([, own]) => own.SenderTIN)
        .map(([key]) => [key, true]),
    ),
  }));
  const { save, isSaving } = useSave("saveClearinghouse");
  const preference = useSave("savePreferences");
  const again = useListsAgain();
  const ask = useAsk();
  const tell = useTell();
  const [fault, setFault] = useState<string | null>(null);

  const store = async ({ more, ...draft }: Draft & { more: More }): Promise<string | null | undefined> => {
    if (draft.Eformat === "None") {
      const text = "Claims will not send. Continue anyway?";
      if (!(await ask({ title: "Format not selected", text, yes: "Continue", isCareful: true }))) return undefined;
    }
    const saved = await save({ Body: savingOf(draft, first, number) }, { etag });
    if (!saved.ok) return faultText(saved.error);
    const { prefs: changed, ...identity } = more;
    const Items = Object.entries(changed).map(([PrefName, isOn]) => ({
      PrefName,
      ValueString: isOn ? "1" : "0",
      ValueOld: prefOf(prefs, PrefName) || null,
    }));
    const ProgramSettings = Object.entries(identity)
      .filter(([, value]) => value.trim())
      .map(([SettingKey, value]) => ({ SettingKey, SettingValue: value.trim() }));
    if (Items.length + ProgramSettings.length > 0) {
      const sent = await preference.save({ Body: { Items, ProgramSettings } });
      if (!sent.ok)
        tell({
          kind: "danger",
          text: `The clearinghouse is saved, its other settings are not. ${faultText(sent.error)}`,
        });
    }
    const isSignIn = [0, ...clinics.map(({ ClinicNum }) => ClinicNum)].some((one) => {
      const now = one === 0 ? draft : clinicOf(draft, one);
      return now.Password !== null || now.LoginID !== (one === 0 ? first : clinicOf(first, one)).LoginID;
    });
    const isBilledThere = prefOf(prefs, "BillingUseElectronic") === "1";
    const isPaidThere = programs.some(({ ProgName, Enabled }) => ProgName === "PayConnect" && Enabled);
    if (draft.CommBridge === "ClaimConnect" && isSignIn && (isBilledThere || isPaidThere))
      tell({
        kind: "done",
        text: "Saved. ClaimConnect, PayConnect, and Electronic Billing credentials are usually all changed at the same time when using DentalXChange.",
      });
    again("Clearinghouses", "Prefs");
    return null;
  };
  const erase = async () => {
    const wrong = await remove?.();
    if (wrong === null) onClose();
    else if (wrong) setFault(wrong);
  };
  return (
    <RecordPanel<Draft & { more: More }>
      title={number ? "Edit Clearinghouse or Direct Carrier" : "Add Clearinghouse or Direct Carrier"}
      first={start}
      readOnly={readOnly}
      faultOf={({ more: _, ...draft }) => clearingFault(draft, senders, number === null ? undefined : first)}
      onSave={store}
      isSaving={isSaving || preference.isSaving}
      onClose={onClose}
      buttons={() =>
        remove &&
        !readOnly &&
        clinic === 0 && (
          <Button kind="danger" onPress={() => void erase()}>
            Delete
          </Button>
        )
      }
      fields={() => [
        {
          kind: "own",
          label: "parts",
          show: (draft, set) => {
            const isApi = draft.CommBridge === "OpenPmsApi";
            const own = clinic === 0 ? draft : clinicOf(draft, clinic);
            const setOwn = (change: Partial<Own>) =>
              set(
                clinic === 0
                  ? change
                  : { clinics: { ...draft.clinics, [clinic]: { ...clinicRow(draft, clinic), ...change } } },
              );
            const row = clinic === 0 ? whole : whole?.Clinics.find(({ ClinicNum }) => ClinicNum === clinic);
            const given = { draft, set, own, setOwn, readOnly: readOnly || (isApi && clinic !== 0) };
            const isPractices = clinic === 0;
            return (
              <div className={styles.stack}>
                <Segments
                  label="Part"
                  value={part}
                  segments={[
                    { value: "signIn", text: "Sign-in" },
                    { value: "x12", text: "X12 fields" },
                    { value: "services", text: "Services" },
                    { value: "payors", text: "Payors" },
                  ]}
                  onChange={(next) => setPart(next as Part)}
                />
                {clinics.length > 0 && (
                  <ChoiceField
                    label="Clinic"
                    value={clinic}
                    hint={isApi ? "One OpenPMS API connection serves every clinic." : undefined}
                    choices={[
                      ...(isLimited ? [] : [{ value: 0, text: "Unassigned/Default" }]),
                      ...clinics.map(({ ClinicNum, Abbr }) => ({ value: ClinicNum, text: Abbr })),
                    ]}
                    onChange={setClinic}
                  />
                )}
                {!isPractices && (
                  <p className={setup.quiet}>
                    A clinic can have a sign-in, folders, a sender and services of its own. What is the same as the
                    practice's follows it.
                  </p>
                )}
                {part === "signIn" && (
                  <SignIn
                    {...given}
                    isApi={isApi}
                    isPractices={isPractices}
                    hasPassword={row?.HasPassword ?? false}
                    isPasswordOfPractice={!isPractices && (whole?.HasPassword ?? false)}
                  >
                    {!isApi && (
                      <SecretField
                        label={draft.CommBridge === "ClaimConnect" ? "API Key" : "Location ID"}
                        value={own.LocationID}
                        isKept={row?.HasLocationID ?? Boolean(row?.LocationID)}
                        isOfPractice={!isPractices && (whole?.HasLocationID ?? Boolean(whole?.LocationID))}
                        readOnly={given.readOnly}
                        onChange={(LocationID) => setOwn({ LocationID })}
                      />
                    )}
                  </SignIn>
                )}
                {part === "x12" && (
                  <X12
                    {...given}
                    isApi={isApi}
                    isPractices={isPractices}
                    has={{
                      ISA02: whole?.HasISA02 ?? Boolean(whole?.ISA02),
                      ISA04: whole?.HasISA04 ?? Boolean(whole?.ISA04),
                    }}
                    isSender={senders[clinic] ?? senders["0"] ?? false}
                    onSender={(isOn) => {
                      setSenders({ ...senders, [clinic]: isOn });
                      const { SenderTIN, SenderName, SenderTelephone } = clinic === 0 ? first : clinicOf(first, clinic);
                      setOwn(
                        isOn
                          ? { SenderTIN, SenderName, SenderTelephone }
                          : { SenderTIN: "", SenderName: "", SenderTelephone: "" },
                      );
                    }}
                  />
                )}
                {part === "services" && (
                  <Services
                    {...given}
                    isPractices={isPractices}
                    isSaved={(name) => draft.more.prefs[name] ?? isPrefOn(prefs, name)}
                    onSaved={(name, isOn) =>
                      set({ more: { ...draft.more, prefs: { ...draft.more.prefs, [name]: isOn } } })
                    }
                    identity={draft.more}
                    onIdentity={(change) => set({ more: { ...draft.more, ...change } })}
                  />
                )}
                {part === "payors" && (
                  <>
                    <NoteField
                      kind={null}
                      label="Payors"
                      hint="The list of payor IDs should be separated by commas with no spaces or other punctuation."
                      rows={8}
                      value={draft.Payors}
                      readOnly={given.readOnly || !isPractices || isApi}
                      onChange={(Payors) => set({ Payors })}
                    />
                    <TextField
                      label="Modem Port (1-4)"
                      hint="Only if dialup"
                      letters={4}
                      inputMode="numeric"
                      value={draft.ModemPort}
                      readOnly={given.readOnly || !isPractices || isApi}
                      onChange={(ModemPort) => set({ ModemPort })}
                    />
                  </>
                )}
              </div>
            );
          },
        },
      ]}
    >
      {fault && <p role="alert">{fault}</p>}
    </RecordPanel>
  );
}

/** A value that the server never tells. Left alone it stays; typed it is a new one. */
function SecretField({
  label,
  value,
  isKept,
  readOnly,
  isPassword = false,
  isOfPractice = false,
  maxLength = isPassword ? 100 : 255,
  onChange,
}: {
  label: string;
  value: Secret;
  isKept: boolean;
  readOnly: boolean;
  isPassword?: boolean;
  /** Without one of its own a clinic uses what the practice has. */
  isOfPractice?: boolean;
  maxLength?: number;
  onChange: (value: Secret) => void;
}) {
  const isCleared = value === "" && isKept;
  return (
    <div>
      <TextField
        label={label}
        {...(isPassword && { type: "password" as const })}
        maxLength={maxLength}
        value={value ?? ""}
        readOnly={readOnly}
        hint={
          isCleared
            ? "Cleared when you save."
            : isKept
              ? "Saved, and never shown. Blank keeps it."
              : isOfPractice && !value
                ? "The practice's is used."
                : undefined
        }
        onChange={(typed) => onChange(typed || null)}
      />
      {isKept && !readOnly && !isCleared && (
        <Button kind="link" onPress={() => onChange("")}>
          {`Clear the ${label}`}
        </Button>
      )}
    </div>
  );
}

interface PartProps {
  draft: Draft;
  set: (change: Partial<Draft>) => void;
  own: Own;
  setOwn: (change: Partial<Own>) => void;
  readOnly: boolean;
}

function SignIn({
  draft,
  set,
  own,
  setOwn,
  readOnly,
  isApi,
  isPractices,
  hasPassword,
  isPasswordOfPractice,
  children,
}: PartProps & {
  isApi: boolean;
  isPractices: boolean;
  hasPassword: boolean;
  isPasswordOfPractice: boolean;
  children: ReactNode;
}) {
  const word = (name: "LoginID" | "ExportPath" | "ResponsePath" | "ClientProgram", label: string, hint?: string) => (
    <TextField
      label={label}
      hint={hint}
      value={own[name]}
      maxLength={name === "ExportPath" ? 4000 : 255}
      readOnly={readOnly}
      onChange={(value) => setOwn({ [name]: value })}
    />
  );
  return (
    <>
      <TextField
        label="Description"
        required
        value={draft.Description}
        maxLength={255}
        readOnly={readOnly || !isPractices}
        onChange={(Description) => set({ Description })}
      />
      <Fields>
        <ChoiceField
          label="Format"
          value={draft.Eformat}
          choices={[
            ...formats.map((value) => ({ value, text: value })),
            ...(isOldFormat(draft.Eformat)
              ? [{ value: draft.Eformat, text: `${draft.Eformat} (no longer supported)` }]
              : []),
          ]}
          readOnly={readOnly || !isPractices || isApi}
          onChange={(Eformat) => set({ Eformat })}
        />
        <ChoiceField<Bridge>
          label="Comm Bridge"
          value={draft.CommBridge}
          choices={bridges.map((value) => ({ value, text: value === "OpenPmsApi" ? "OpenPMS API" : value }))}
          readOnly={readOnly || !isPractices}
          onChange={(bridge) => set(withBridge(draft, bridge))}
        />
      </Fields>
      {draft.CommBridge === "BCBSGA" && (
        <Bar kind="warning">
          The BCBS Georgia dial-up connection was removed from Open PMS - Dental. Choose another Comm Bridge for this
          clearinghouse.
        </Bar>
      )}
      {isApi ? (
        <p className={setup.quiet}>
          Claims, reports and eligibility go through the OpenPMS API. It needs no sign-in, no folders and no program.
        </p>
      ) : (
        <>
          <p className={setup.quiet}>Not all values are required by each clearinghouse / carrier.</p>
          <Fields>
            {word("LoginID", "Login ID")}
            <SecretField
              label="Password"
              isPassword
              value={own.Password}
              isKept={hasPassword}
              isOfPractice={isPasswordOfPractice}
              readOnly={readOnly}
              onChange={(Password) => setOwn({ Password })}
            />
            {children}
            {word("ExportPath", "Claim Export Path", "A folder as the computer that sends sees it")}
            {word("ResponsePath", "Report Path")}
            {word("ClientProgram", draft.CommBridge === "DentiCal" ? "SFTP Host Name" : "Launch Client Program")}
          </Fields>
        </>
      )}
    </>
  );
}

function X12({
  draft,
  set,
  own,
  setOwn,
  readOnly,
  isApi,
  isPractices,
  has,
  isSender,
  onSender,
}: PartProps & {
  isApi: boolean;
  isPractices: boolean;
  has: { ISA02: boolean; ISA04: boolean };
  isSender: boolean;
  onSender: (isOn: boolean) => void;
}) {
  type Name = "ISA05" | "ISA07" | "ISA08" | "ISA15" | "GS03" | "SeparatorData" | "ISA16" | "SeparatorSegment";
  const word = (name: Name, label: string, hint: string, isFixed = false) => (
    <TextField
      label={label}
      hint={hint}
      value={draft[name]}
      maxLength={["SeparatorData", "ISA16", "SeparatorSegment"].includes(name) ? 2 : 255}
      readOnly={readOnly || !isPractices || (isApi && isFixed)}
      onChange={(value) => set({ [name]: value })}
    />
  );
  return (
    <>
      {!isX12(draft.Eformat) && <p className={setup.quiet}>Only the formats x837 use these.</p>}
      {!isPractices && <p className={setup.quiet}>{`All but the sender: ${practicesOnly.toLowerCase()}`}</p>}
      <RadioField
        label="Sender ID"
        value={isSender ? "below" : "practice"}
        choices={[
          {
            value: "practice",
            text: "The practice is the sender (much more common)",
            why: readOnly ? "You may look at it only." : undefined,
          },
          {
            value: "below",
            text: "The information below identifies the sender",
            why: readOnly ? "You may look at it only." : undefined,
          },
        ]}
        onChange={(value) => onSender(value === "below")}
      />
      {isSender && (
        <Fields>
          <TextField
            label="Tax ID Number"
            value={own.SenderTIN}
            readOnly={readOnly}
            onChange={(SenderTIN) => setOwn({ SenderTIN })}
          />
          <TextField
            label="Name"
            value={own.SenderName}
            readOnly={readOnly}
            onChange={(SenderName) => setOwn({ SenderName })}
          />
          <TextField
            label="Telephone Number"
            hint="10 digits with no punctuation"
            value={own.SenderTelephone}
            readOnly={readOnly}
            onChange={(SenderTelephone) => setOwn({ SenderTelephone })}
          />
        </Fields>
      )}
      <h3>Provided by Clearinghouse or Carrier</h3>
      <Fields>
        {!isApi && (
          <>
            <SecretField
              label="Authorization Information (ISA02)"
              value={draft.ISA02}
              isKept={has.ISA02}
              maxLength={10}
              readOnly={readOnly || !isPractices}
              onChange={(ISA02) => set({ ISA02 })}
            />
            <SecretField
              label="Security Information (ISA04)"
              value={draft.ISA04}
              isKept={has.ISA04}
              maxLength={10}
              readOnly={readOnly || !isPractices}
              onChange={(ISA04) => set({ ISA04 })}
            />
          </>
        )}
        {word("ISA05", "Sender ID Qualifier (ISA05)", 'Usually "ZZ", sometimes "30"')}
        {word("ISA07", "Receiver ID Qualifier (ISA07)", 'Usually "ZZ", sometimes "30"', true)}
        {word("ISA08", "Clearinghouse ID (ISA08)", "Also used in 1000B NM109", true)}
        {word("GS03", "GS03", "Usually the same as ISA08", true)}
        {word("ISA15", "Test or Production (ISA15)", '"P" for Production or "T" for Test', true)}
      </Fields>
      {!isApi && (
        <>
          <h3>Hexadecimal Delimiters (Always blank except for Denti-Cal)</h3>
          <Fields>
            {word("SeparatorData", "Data Element Separator", '"1D" for Denti-Cal')}
            {word("ISA16", "Component Element Separator (ISA16)", '"22" for Denti-Cal')}
            {word("SeparatorSegment", "Segment Terminator", '"1C" for Denti-Cal')}
          </Fields>
        </>
      )}
    </>
  );
}

const readsEras: Readonly<Record<Schemas["EraBehaviors"], string>> = {
  None: "Do Not Download ERAs",
  DownloadDoNotReceive: "Download ERAs, Do Not Auto Receive",
  DownloadAndReceive: "Download ERAs and Auto Receive",
};

function Services({
  draft,
  own,
  setOwn,
  readOnly,
  isPractices,
  isSaved,
  onSaved,
  identity,
  onIdentity,
}: PartProps & {
  isPractices: boolean;
  isSaved: (name: string) => boolean;
  onSaved: (name: string, isOn: boolean) => void;
  identity: { DxcPartnerClient: string; DxcPartnerServiceID: string };
  onIdentity: (change: Partial<{ DxcPartnerClient: string; DxcPartnerServiceID: string }>) => void;
}) {
  const { CommBridge } = draft;
  const isConnect = CommBridge === "ClaimConnect";
  const look = readOnly ? "You may look at it only." : undefined;
  const isHere = hasServices(CommBridge);
  const canada = isCanadian(CommBridge);
  const eras = (Object.keys(readsEras) as Schemas["EraBehaviors"][])
    .filter((value) => canada || value !== "DownloadDoNotReceive")
    .map((value) => ({
      value,
      text: canada
        ? readsEras[value].replaceAll("ERA", "EOB")
        : value === "DownloadAndReceive"
          ? "Download ERAs"
          : readsEras[value],
    }));
  // Outside Canada there are only two, and an old third one means the second.
  const era = !canada && own.IsEraDownloadAllowed !== "None" ? "DownloadAndReceive" : own.IsEraDownloadAllowed;
  const saves = isConnect ? "SaveDXCAttachments" : "SaveEDSAttachments";
  if (CommBridge === "OpenPmsApi")
    return <p className={setup.quiet}>The OpenPMS API imports this clearinghouse's reports itself.</p>;
  return (
    <>
      <ChoiceField
        label={canada ? "EOBs" : "ERAs"}
        value={era}
        choices={eras}
        readOnly={readOnly || !isHere}
        onChange={(IsEraDownloadAllowed) => setOwn({ IsEraDownloadAllowed })}
      />
      <SwitchField
        label="Use Claim Export Path"
        checked={own.IsClaimExportAllowed}
        why={look ?? (isHere ? undefined : "Not with this Comm Bridge.")}
        onChange={(IsClaimExportAllowed) => setOwn({ IsClaimExportAllowed })}
      />
      <SwitchField
        label="Allow sending attachments"
        checked={own.IsAttachmentSendAllowed && takesAttachments(CommBridge)}
        why={look ?? (takesAttachments(CommBridge) ? undefined : "Only with ClaimConnect and EDS.")}
        onChange={(IsAttachmentSendAllowed) => setOwn({ IsAttachmentSendAllowed })}
      />
      {takesAttachments(CommBridge) && own.IsAttachmentSendAllowed && (
        <SwitchField
          label="Save Attachments to Imaging Module"
          hint="For the whole practice"
          checked={isSaved(saves)}
          why={look}
          onChange={(isOn) => onSaved(saves, isOn)}
        />
      )}
      {isConnect && (
        <>
          <SwitchField
            label="Save DXC Transmissions (Troubleshooting Only)"
            hint="For the whole practice"
            checked={isSaved("SaveDXCSOAPAsXML")}
            why={look}
            onChange={(isOn) => onSaved("SaveDXCSOAPAsXML", isOn)}
          />
          <h3>DentalXChange</h3>
          <SwitchField
            label="Enable XConnect (validates claims on save and send)"
            hint="It uses the login and the API Key of the part Sign-in"
            checked={own.EnableXConnect}
            why={look}
            onChange={(EnableXConnect) => setOwn({ EnableXConnect })}
          />
          <p className={setup.quiet}>
            Partner identity issued by DentalXChange to this office, for all clinics. Without it, claim upload,
            eligibility, ERAs and the payer list are off. What is stored isn't shown; blank keeps it.
          </p>
          <Fields>
            <TextField
              label="Client"
              value={identity.DxcPartnerClient}
              readOnly={readOnly || !isPractices}
              onChange={(DxcPartnerClient) => onIdentity({ DxcPartnerClient })}
            />
            <TextField
              label="Service ID"
              value={identity.DxcPartnerServiceID}
              readOnly={readOnly || !isPractices}
              onChange={(DxcPartnerServiceID) => onIdentity({ DxcPartnerServiceID })}
            />
          </Fields>
        </>
      )}
    </>
  );
}
