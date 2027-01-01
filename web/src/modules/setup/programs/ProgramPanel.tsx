// SPDX-License-Identifier: AGPL-3.0-or-later
// The setup of one program link (FormProgramLinkEdit.cs and the windows that single links had). All of it is saved together; passwords and keys go
// to the server and never come back.
import { type ReactNode, useState } from "react";
import { useClinics } from "../../../app/clinics";
import { useApi } from "../../../app/data";
import { Link } from "../../../app/Link";
import { useLists } from "../../../app/lists";
import { useUnsaved } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { useSession } from "../../../app/session";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { CheckField, ChoiceField, NoteField, SwitchField, TextField } from "../../../ui/Field";
import { Panel } from "../../../ui/Panel";
import { Loading } from "../../../ui/States";
import { faultText, useListsAgain } from "../asking";
import { Picture, pictureFrom } from "../chart/Picture";
import { Certificates } from "./Certificates";
import { Erx } from "./Erx";
import { HiddenClinics } from "./HiddenClinics";
import { ItemField } from "./ItemField";
import { bodyOf, type Draft, draftOf, isDiscontinued, keyOf, ownClinics, toolBars, type Whole } from "./link";
import styles from "./Programs.module.css";
import { useTests } from "./useTests";
import { elsewhere, linkFault, type Now, opensFrom, plainWindow, windows } from "./windows";

export function ProgramPanel({
  whole,
  etag,
  onSaved,
  onClose,
}: {
  /** Without it, a link of the practice's own. */
  whole: Whole | null;
  etag: string | null;
  onSaved: () => void;
  onClose: () => void;
}) {
  const { lists, error } = useLists("Prefs", "Defs", "UserGroups", "Clinics");
  const clinics = useClinics(lists);
  const { session } = useSession();
  const { may } = useRights();
  const computer = session.Workstation.Name;
  const place = elsewhere[whole?.ProgName ?? ""];
  const window = (whole?.ProgName && windows[whole.ProgName]) || {
    ...plainWindow(whole),
    ...(place && { groups: [] }),
  };
  const [first] = useState(() => draftOf(whole, computer));
  const [draft, setDraft] = useState<Draft>(first);
  const [clinic, setClinic] = useState(0);
  const [hasHidden, setHidden] = useState(false);
  const [fault, setFault] = useState<string | null>(null);
  const [isPassed, setPassed] = useState(false);
  const { save, isSaving } = useSave("saveProgramLink");
  const credentials = useSave("setSystemProgramLinkCredentials");
  const erase = useSave("deleteProgram");
  const again = useListsAgain();
  const ask = useAsk();
  const number = whole?.ProgramNum ?? 0;
  const items = window.groups.flatMap((group) => group.items);
  const keeps = items.some(({ is }) => is === "credential");
  const atServer = useApi("getSystemProgramLink", { Path: { ProgramNum: number } }, { isOn: keeps && number > 0 });
  const isChanged = JSON.stringify(draft) !== JSON.stringify(first);
  useUnsaved(isChanged);
  const isRestricted = clinics?.isRestricted ?? false;
  const mayAll = may("Setup") && (!window.needs || may(window.needs));
  // Who is limited to some clinics changes nothing that counts for the others.
  const isLocked = !mayAll || isRestricted;
  const now: Now = { whole, draft, clinic };
  const tests = useTests({ window, now, program: number, isRestricted });
  const put = (next: Draft) => {
    setDraft(next);
    setFault(null);
  };
  const change = (more: Partial<Draft>) => put({ ...draft, ...more });
  const credential = (key: string): boolean | undefined => {
    const [at, name] = key.split("|");
    return (
      atServer.data &&
      (atServer.data.data.Credentials.find((one) => one.Name === name && one.ClinicNum === Number(at))?.IsSet ?? false)
    );
  };

  const keepCredentials = async (): Promise<string | null> => {
    for (const [key, value] of Object.entries(draft.credentials)) {
      const [at, name = ""] = key.split("|");
      const Values = { [name]: value || null };
      const saved = await credentials.save({ Path: { ProgramNum: number }, Body: { ClinicNum: Number(at), Values } });
      if (!saved.ok) return `${faultText(saved.error)} Nothing was saved.`;
    }
    return null;
  };
  const store = async () => {
    const wrong =
      linkFault(now) ??
      window.fault?.(now) ??
      (window.needsTest && draft.Enabled && !whole?.Enabled && !isPassed
        ? "Use Test connection and get a successful result before turning this on."
        : null);
    setFault(wrong);
    if (wrong) return;
    const question = window.question?.(now);
    if (question && !(await ask({ title: "One question", text: question, yes: "Continue", isCareful: true }))) return;
    if (draft.PluginDllName && draft.Path && isChanged) {
      const text = "If both a path and a plug-in are specified, the path will be ignored. Continue anyway?";
      if (!(await ask({ title: "Path and plug-in", text, yes: "Continue", isCareful: true }))) return;
    }
    // Those first: when the server refuses one, nothing is saved.
    const refused = await keepCredentials();
    if (refused) return setFault(refused);
    const saved = await save({ Body: bodyOf(whole, draft, computer) }, { etag });
    again("Programs", "ProgramProperties", "ToolButItems", "Prefs");
    if (!saved.ok) return setFault(faultText(saved.error));
    onSaved();
    onClose();
  };
  const remove = async () => {
    if (!whole?.ProgramNum) return;
    const text = `${whole.ProgDesc}, with its buttons and settings.`;
    if (!(await ask({ title: "Delete this program link?", text, yes: "Delete", isDanger: true }))) return;
    const saved = await erase.save({ Path: { ProgramNum: whole.ProgramNum } }, { etag });
    again("Programs", "ProgramProperties", "ToolButItems");
    if (!saved.ok) return setFault(faultText(saved.error));
    onSaved();
    onClose();
  };
  const turn = async (Enabled: boolean) => {
    if (whole?.ProgName === "eClinicalWorks") {
      const text = window.enabling ?? "";
      if (!(await ask({ title: "Turn it on or off?", text, yes: "Continue", isCareful: true }))) return;
    }
    change({ Enabled });
  };

  const has = (part: (typeof window.parts)[number]) => window.parts.includes(part);
  const byClinic = items.some((item) => item.byClinic) && clinics?.isOn;
  const isOwn = ownClinics(whole, draft).includes(clinic);
  const ended = whole ? isDiscontinued({ ProgName: whole.ProgName ?? "" }) : false;
  const why = isLocked ? "You may look at it only." : ended ? "This service has ended." : undefined;
  const plain = (
    name: "ProgDesc" | "Path" | "CommandLine" | "PluginDllName" | "ButtonText",
    label: string,
    hint?: string,
  ) => (
    <TextField
      label={label}
      hint={hint}
      readOnly={isLocked}
      value={draft[name]}
      onChange={(value) => change({ [name]: value })}
    />
  );
  return (
    <Panel
      title={whole ? window.title : "New Program Link"}
      about={whole ? [whole.ProgDesc, whole.ProgName].filter(Boolean).join(" · ") : "A link of your own."}
      onClose={onClose}
      message={fault && <p role="alert">{fault}</p>}
      buttons={
        <>
          <Button
            kind="primary"
            busy={isSaving || credentials.isSaving}
            {...(!mayAll && { why: "You may look at it only." })}
            {...(mayAll && whole && !isChanged && { why: "Nothing has changed" })}
            onPress={() => void store()}
          >
            Save
          </Button>
          <Button onPress={onClose}>Cancel</Button>
          {whole && !whole.ProgName && !isLocked && (
            <Button kind="danger" onPress={() => void remove()}>
              Delete
            </Button>
          )}
        </>
      }
    >
      {error ? (
        <p role="alert">{faultText(error)}</p>
      ) : !lists || !clinics ? (
        <Loading />
      ) : (
        <div className={styles.stack}>
          {window.about && <p>{window.about}</p>}
          {place && (
            <p>
              Its accounts and everything else of it: <Link to={place.address}>{place.text}</Link>.
            </p>
          )}
          {whole && opensFrom(whole) === "windows" && (
            <p className={styles.quiet}>
              Opens only from the Windows app: a web page can't start a program on the computer. Its settings are the
              same for both.
            </p>
          )}
          {isRestricted && (
            <p className={styles.quiet}>
              You are limited to some clinics. What counts for all of them can be changed only by somebody who isn't.
            </p>
          )}
          <SwitchField
            label="Enabled"
            hint={window.enabling}
            why={why}
            checked={draft.Enabled && !ended}
            onChange={(isOn) => void turn(isOn)}
          />
          {(has("desc") || !whole) && plain("ProgDesc", "Description")}
          {has("path") && plain("Path", "Path of file to open")}
          {has("path") && has("more") && plain("CommandLine", "Optional command line arguments", "Blank for most")}
          {byClinic && (
            <ChoiceField
              label="Clinic"
              hint="Settings without one of their own are the practice's"
              value={clinic}
              choices={[
                ...(isRestricted ? [] : [{ value: 0, text: "Practice (default)" }]),
                ...(hasHidden ? clinics.rows() : clinics.shown).map(({ ClinicNum, Abbr, IsHidden }) => ({
                  value: ClinicNum,
                  text: IsHidden ? `${Abbr} (hidden)` : Abbr,
                })),
              ]}
              onChange={setClinic}
            />
          )}
          {byClinic && clinics.rows().length > clinics.shown.length && (
            <CheckField
              label="Show Hidden Clinics"
              checked={hasHidden}
              onChange={(isOn) => {
                setHidden(isOn);
                // The one that is shown may not be among them any more.
                if (!isOn && clinic !== 0 && !clinics.shown.some(({ ClinicNum }) => ClinicNum === clinic))
                  setClinic(isRestricted ? (clinics.shown[0]?.ClinicNum ?? 0) : 0);
              }}
            />
          )}
          {byClinic && window.isWholeClinic && clinic > 0 && isOwn && (
            <div>
              <Button
                {...(!mayAll && { why: "You may look at it only." })}
                onPress={() => {
                  const not = (all: Readonly<Record<string, string>>) =>
                    Object.fromEntries(Object.entries(all).filter(([key]) => !key.startsWith(keyOf(clinic, ""))));
                  change({
                    removed: [...draft.removed, clinic],
                    values: not(draft.values),
                    secrets: not(draft.secrets),
                  });
                }}
              >
                Use the practice's for this clinic
              </Button>
            </div>
          )}
          {window.groups.map(({ title, items: own }) => {
            const shown = own.filter((item) => item.isShown?.(now) ?? true);
            return (
              shown.length > 0 && (
                <Group key={title ?? "first"} title={title}>
                  {shown.map((item) => (
                    <ItemField
                      // A time and a number keep what is typed: another one for each clinic.
                      key={`${item.name} ${item.byClinic ? clinic : ""}`}
                      item={item}
                      now={now}
                      practice={lists}
                      readOnly={!mayAll || (isRestricted && (!item.byClinic || clinic === 0))}
                      mayKeys={may("ManageHighSecurityProgProperties")}
                      credential={credential}
                      onChange={put}
                    />
                  ))}
                </Group>
              )
            );
          })}
          {tests.canTest && (
            <div className={styles.line}>
              <Button
                busy={tests.isTesting}
                {...(!may("Setup") && { why: "You may look at it only." })}
                onPress={() => void tests.test().then((passed) => passed && setPassed(true))}
              >
                {window.test === "pdmp" ? "Check setup" : "Test connection"}
              </Button>
              <div role="status">{tests.said}</div>
            </div>
          )}
          {whole?.ProgName === "Bamboo" && (
            <Certificates whole={whole} clinic={clinic} readOnly={!mayAll} onSaved={onSaved} />
          )}
          {whole?.ProgName === "eRx" && (
            <Erx whole={whole} draft={draft} clinic={clinic} onSaved={onSaved} onChange={put} />
          )}
          {has("button") && (
            <Group title="Button Settings">
              {plain("ButtonText", "Text on button")}
              <ButtonImage
                image={draft.ButtonImage}
                readOnly={isLocked}
                onChange={(ButtonImage) => change({ ButtonImage })}
              />
              {whole?.ProgName !== "RapidCall" && (
                <fieldset className={styles.marks}>
                  <legend>Add a button to these toolbars</legend>
                  {toolBars.map(({ value, text }) => (
                    <CheckField
                      key={value}
                      label={text}
                      readOnly={isLocked || ended}
                      checked={draft.bars.includes(value)}
                      onChange={(isOn) =>
                        change({ bars: isOn ? [...draft.bars, value] : draft.bars.filter((one) => one !== value) })
                      }
                    />
                  ))}
                </fieldset>
              )}
              {whole && clinics.isOn && <HiddenClinics whole={whole} clinics={clinics} readOnly={!may("Setup")} />}
            </Group>
          )}
          {(has("override") || has("more")) && (
            <details>
              <summary>More</summary>
              <div className={styles.stack}>
                {has("override") && computer && (
                  <TextField
                    label={`Local path override for ${computer}`}
                    hint="Usually left blank"
                    readOnly={!mayAll}
                    value={draft.override}
                    onChange={(override) => change({ override })}
                  />
                )}
                {has("more") && (
                  <>
                    {plain(
                      "PluginDllName",
                      "Plug-in dll name",
                      "Example: Something.dll. Plug-ins run only in the Windows app",
                    )}
                    <TextField
                      label="Output File: path"
                      hint="Written by the Windows app when the link is opened"
                      maxLength={255}
                      readOnly={isLocked}
                      value={draft.FilePath}
                      onChange={(FilePath) => change({ FilePath })}
                    />
                    <NoteField
                      kind="ProgramLink"
                      label="Output File: template"
                      hint="With fields such as [NameFL], [PatNum] and [Birthdate]"
                      rows={4}
                      readOnly={isLocked}
                      value={draft.FileTemplate}
                      onChange={(FileTemplate) => change({ FileTemplate })}
                    />
                    <NoteField
                      label="Notes"
                      rows={5}
                      readOnly={isLocked}
                      value={draft.Note}
                      onChange={(Note) => change({ Note })}
                    />
                  </>
                )}
              </div>
            </details>
          )}
          {window.steps && (
            <details>
              <summary>Registering the app in the office's tenant</summary>
              {window.steps.map((step) => (
                <p key={step}>{step}</p>
              ))}
            </details>
          )}
        </div>
      )}
    </Panel>
  );
}

const Group = ({ title, children }: { title?: string | undefined; children: ReactNode }) => (
  <section className={styles.stack} aria-label={title}>
    {title && <h3>{title}</h3>}
    {children}
  </section>
);

function ButtonImage({
  image,
  readOnly,
  onChange,
}: {
  image: string;
  readOnly: boolean;
  onChange: (image: string) => void;
}) {
  const [fault, setFault] = useState<string | null>(null);
  return (
    <div className={styles.line}>
      <span>Button Image (22x22)</span>
      <Picture image={image} size={22} />
      {!readOnly && (
        <>
          <label className={styles.file}>
            Import
            <input
              type="file"
              accept="image/*"
              onChange={async (event) => {
                const [file] = event.target.files ?? [];
                event.target.value = "";
                if (!file) return;
                const read = await pictureFrom(file, 22);
                setFault("fault" in read ? read.fault : null);
                if ("image" in read) onChange(read.image);
              }}
            />
          </label>
          {image && <Button onPress={() => onChange("")}>Clear</Button>}
        </>
      )}
      {fault && <p role="alert">{fault}</p>}
    </div>
  );
}
