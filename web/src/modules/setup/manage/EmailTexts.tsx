// SPDX-License-Identifier: AGPL-3.0-or-later
// Email Templates (FormEmailTemplateEdit.cs), Autographs (FormEmailAutographEdit.cs) and the Master Template (FrmEmailMasterTemplate.xaml.cs).

import { type ChangeEvent, type RefObject, type SyntheticEvent, useRef, useState } from "react";
import { ask } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { Inside } from "../../../app/Inside";
import { type ListRows, prefOf, useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSidePanel, useUnsaved } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { NoteField, TextField } from "../../../ui/Field";
import { PickField } from "../../../ui/PickField";
import { Loading } from "../../../ui/States";
import { faultText, useListsAgain, useSaid, versionShown } from "../asking";
import { useTyping } from "../draft";
import { Rows } from "../lists/Rows";
import { inOrder } from "../lists/rules";
import { Opened } from "../Opened";
import { RecordPanel } from "../RecordPanel";
import styles from "../Setup.module.css";
import { changed, type Table, useTable } from "../table";
import { attachForm, download } from "./bytes";
import { putIn, type Template, type TemplateDraft, type TemplateFile, templateFault } from "./emailRules";
import { replacements } from "./replacements.data";

const templates: Table<"EmailTemplateNum"> = {
  lists: ["EmailTemplates"],
  key: "EmailTemplateNum",
  get: "getEmailTemplate",
  create: "createEmailTemplate",
  update: "updateEmailTemplate",
  remove: "deleteEmailTemplate",
};

export function Templates() {
  const { lists, error, refetch } = useLists("EmailTemplates");
  const { missing } = useRights();
  const { close } = useSidePanel();
  const { remove } = useTable<"EmailTemplateNum", Template>(templates);
  const allowed = missing("Setup");
  const readOnly = Boolean(allowed.needs || allowed.why);
  return (
    <Rows<Template, TemplateDraft>
      title="Email Templates"
      one="template"
      rows={lists && inOrder(lists.EmailTemplates, (row) => [row.Description])}
      error={error}
      onRetry={refetch}
      allowed={allowed}
      rowKey={(row) => row.EmailTemplateNum}
      nameOf={(row) => row.Description}
      wordsOf={(row) => [row.Description, row.Subject, row.BodyText]}
      columns={[
        { id: "name", head: "Description", kind: "show", show: (row) => row.Description },
        { id: "subject", head: "Subject", kind: "show", show: (row) => row.Subject },
        { id: "type", head: "Kind", width: "8rem", kind: "show", isExtra: true, show: (row) => kindText(row) },
      ]}
      remove={remove}
      removeText="Emails that were made from it stay as they are."
      panelOf={(row) =>
        row ? (
          <Opened
            key={row.EmailTemplateNum}
            name="listEmailAttaches"
            inputs={{ Query: { EmailTemplateNum: row.EmailTemplateNum, Limit: 1000 } }}
            title="Edit Email Template"
            about={row.Description}
            onClose={close}
          >
            {({ Items }) => <TemplatePanel row={row} files={Items} readOnly={readOnly} onClose={close} />}
          </Opened>
        ) : (
          <TemplatePanel key={0} row={undefined} files={[]} readOnly={false} onClose={close} />
        )
      }
    />
  );
}

const formats: readonly { value: Schemas["EmailType"]; text: string }[] = [
  { value: "Regular", text: "Text" },
  { value: "Html", text: "Formatted, in the practice's layout" },
  { value: "RawHtml", text: "HTML of its own" },
];
const kindText = ({ TemplateType }: Template) =>
  ({ Regular: "Text", Html: "Formatted", RawHtml: "HTML" })[TemplateType] ?? TemplateType;

function TemplatePanel({
  row,
  files,
  readOnly,
  onClose,
}: {
  row: Template | undefined;
  files: readonly Schemas["EmailAttach"][];
  readOnly: boolean;
  onClose: () => void;
}) {
  const { save, isSaving } = useTable<"EmailTemplateNum", Template>(templates);
  const create = useSave("createEmailTemplate");
  const attach = useSave("createEmailAttach");
  const detach = useSave("deleteEmailAttach");
  const again = useListsAgain();
  const tell = useTell();
  const key = row?.EmailTemplateNum ?? 0;
  const formatted = useRef<Formatted>(null);
  const before: readonly TemplateFile[] = files.map((one) => ({
    key: one.EmailAttachNum ?? null,
    ActualFileName: one.ActualFileName ?? "",
    DisplayedFileName: one.DisplayedFileName ?? "",
  }));
  const first: TemplateDraft = {
    Description: row?.Description ?? "",
    Subject: row?.Subject ?? "",
    BodyText: row?.BodyText ?? "",
    TemplateType: row?.TemplateType ?? "Regular",
    files: before,
  };
  /** Each file is a row of its own; one with another name is made anew. */
  const keepFiles = async (EmailTemplateNum: number, next: readonly TemplateFile[]): Promise<string | null> => {
    const isSame = (one: TemplateFile, other: TemplateFile) =>
      one.key === other.key && one.DisplayedFileName === other.DisplayedFileName;
    for (const one of next) {
      if (before.some((old) => isSame(old, one))) continue;
      const { ActualFileName, DisplayedFileName } = one;
      const sent = await attach.save({ Body: { EmailTemplateNum, ActualFileName, DisplayedFileName } });
      if (!sent.ok) return `"${DisplayedFileName}" isn't attached. ${faultText(sent.error)}`;
    }
    for (const one of before) {
      if (one.key === null || next.some((now) => isSame(one, now))) continue;
      const Path = { EmailAttachNum: one.key };
      const { key: _, ...shown } = one;
      const { etag, fault } = await versionShown<object>(() => ask("getEmailAttach", { Path }), shown);
      if (fault) return `"${one.DisplayedFileName}" is still attached. ${fault}`;
      const sent = await detach.save({ Path }, { etag });
      if (!sent.ok) return `"${one.DisplayedFileName}" is still attached. ${faultText(sent.error)}`;
    }
    return null;
  };
  const store = async ({ files: next, ...draft }: TemplateDraft): Promise<string | null> => {
    const { files: _, ...old } = first;
    if (row) {
      const fault = await save(row, changed(draft, old));
      return fault ?? (await keepFiles(key, next));
    }
    const made = await create.save({ Body: draft });
    again("EmailTemplates");
    if (!made.ok) return faultText(made.error);
    const fault = await keepFiles(made.data.EmailTemplateNum ?? 0, next);
    // The template is there by now: what is open is a new one, and would make it twice.
    if (fault) tell({ kind: "danger", text: `The template is saved, but not all of its files. ${fault}` });
    return null;
  };
  return (
    <RecordPanel<TemplateDraft>
      title={row ? "Edit Email Template" : "Add Email Template"}
      about={row?.Description}
      first={first}
      readOnly={readOnly}
      isSaving={isSaving || create.isSaving || attach.isSaving || detach.isSaving}
      faultOf={(draft) =>
        templateFault(draft) ??
        // One that was wrong before can still get another name.
        (draft.BodyText !== first.BodyText || draft.TemplateType !== first.TemplateType
          ? (formatted.current?.whyNot() ?? null)
          : null)
      }
      onSave={store}
      onClose={onClose}
      fields={({ TemplateType }) => [
        { kind: "text", name: "Description", label: "Description", required: true, maxLength: 1000 },
        {
          kind: "choice",
          name: "TemplateType",
          label: "Kind",
          isWide: true,
          choices: formats,
          hint:
            TemplateType === "Html"
              ? "With the signs for bold, lists and links that the wiki has too. It goes out within the Master Template."
              : undefined,
        },
        {
          kind: "own",
          label: "Words",
          show: ({ Subject, BodyText }, set) => (
            <Words
              subject={Subject}
              body={BodyText}
              type={TemplateType}
              formatted={formatted}
              readOnly={readOnly}
              onChange={set}
            />
          ),
        },
        {
          kind: "own",
          label: "Attachments",
          show: (draft, set) => (
            <Files all={draft.files} readOnly={readOnly} onChange={(next) => set({ files: next })} />
          ),
        },
      ]}
    />
  );
}

/** The editor of a formatted text, as far as its form needs it. */
type Formatted = { insert: (text: string) => void; whyNot: () => string | null };

/** Subject and body; a field in brackets goes where one wrote last. */
function Words({
  subject,
  body,
  type,
  formatted,
  readOnly,
  onChange,
}: {
  subject: string;
  body: string;
  type: Schemas["EmailType"];
  formatted: RefObject<Formatted | null>;
  readOnly: boolean;
  onChange: (change: Partial<TemplateDraft>) => void;
}) {
  const last = useRef<{ isSubject: boolean; at: number }>({ isSubject: false, at: body.length });
  const note = (isSubject: boolean) => (event: SyntheticEvent) => {
    const { target } = event;
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)
      last.current = { isSubject, at: target.selectionStart ?? target.value.length };
  };
  const insert = !readOnly && (
    <PickField
      label="Insert a field"
      hint="It goes where you wrote last. Each email then has the patient's own."
      none="Choose one"
      value={null}
      choices={replacements.map(([value, text]) => ({ value, text: `[${value}] ${text}` }))}
      onChange={(field) => {
        if (!field) return;
        const { isSubject, at } = last.current;
        if (!isSubject && type !== "Regular") return formatted.current?.insert(`[${field}]`);
        onChange(isSubject ? { Subject: putIn(subject, field, at) } : { BodyText: putIn(body, field, at) });
        last.current = { isSubject, at: at + field.length + 2 };
      }}
    />
  );
  return (
    <>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: it only notes where one writes */}
      <div onSelect={note(true)} onBlur={note(true)}>
        <TextField
          label="Subject"
          letters={40}
          maxLength={1000}
          readOnly={readOnly}
          value={subject}
          onChange={(Subject) => onChange({ Subject })}
        />
      </div>
      {/* Below a formatted text stands its preview. */}
      {type !== "Regular" && insert}
      {/* biome-ignore lint/a11y/noStaticElementInteractions: it only notes where one writes */}
      <div onSelect={note(false)} onBlur={note(false)}>
        {type === "Regular" ? (
          <NoteField
            kind="Email"
            label="Body"
            rows={12}
            readOnly={readOnly}
            value={body}
            onChange={(BodyText) => onChange({ BodyText })}
          />
        ) : (
          <Inside
            id="formatted-text"
            handle={formatted}
            type={type}
            value={body}
            readOnly={readOnly}
            onChange={(BodyText) => onChange({ BodyText })}
            onType={(TemplateType) => onChange({ TemplateType })}
          />
        )}
      </div>
      {type === "Regular" && insert}
    </>
  );
}

function Files({
  all,
  readOnly,
  onChange,
}: {
  all: readonly TemplateFile[];
  readOnly: boolean;
  onChange: (all: readonly TemplateFile[]) => void;
}) {
  const { save, isSaving } = useSave("uploadEmailAttach");
  const file = useRef<HTMLInputElement>(null);
  const [fault, setFault] = useState<string | null>(null);
  const add = async (event: ChangeEvent<HTMLInputElement>) => {
    const [chosen] = event.target.files ?? [];
    event.target.value = "";
    if (!chosen) return;
    setFault(null);
    const sent = await save({ Body: await attachForm(chosen) });
    if (!sent.ok) return setFault(`"${chosen.name}" isn't attached. ${faultText(sent.error)}`);
    const { ActualFileName } = sent.data;
    onChange([...all, { key: null, ActualFileName, DisplayedFileName: chosen.name.slice(-255) }]);
  };
  return (
    <section aria-label="Attachments">
      <h3>Attachments</h3>
      {all.map((one, at) => (
        <div key={`${one.key} ${one.ActualFileName}`} className={styles.line}>
          <TextField
            label={`Name of file ${at + 1}`}
            labelHidden
            letters={28}
            readOnly={readOnly}
            value={one.DisplayedFileName}
            onChange={(DisplayedFileName) => onChange(all.with(at, { ...one, DisplayedFileName }))}
          />
          {one.key !== null && (
            <Button
              onPress={() =>
                void download(
                  () => ask("getEmailAttachFile", { Path: { EmailAttachNum: one.key ?? 0 } }),
                  one.DisplayedFileName,
                ).then((wrong) => wrong !== null && setFault(faultText(wrong)))
              }
            >
              Download
            </Button>
          )}
          {!readOnly && (
            <Button icon="close" iconOnly onPress={() => onChange(all.toSpliced(at, 1))}>
              {`Remove ${one.DisplayedFileName}`}
            </Button>
          )}
        </div>
      ))}
      {fault && <p role="alert">{fault}</p>}
      {!readOnly && (
        <>
          <Button icon="attach" busy={isSaving} onPress={() => file.current?.click()}>
            Attach...
          </Button>
          <input
            ref={file}
            type="file"
            hidden
            aria-label="A file for the template"
            onChange={(event) => void add(event)}
          />
        </>
      )}
    </section>
  );
}

type Autograph = ListRows["EmailAutographs"];
type AutographDraft = Pick<Autograph, "Description" | "EmailAddress" | "AutographText">;
const autographs: Table<"EmailAutographNum"> = {
  lists: ["EmailAutographs"],
  key: "EmailAutographNum",
  get: "getEmailAutograph",
  create: "createEmailAutograph",
  update: "updateEmailAutograph",
  remove: "deleteEmailAutograph",
};

export function Autographs() {
  const { lists, error, refetch } = useLists("EmailAutographs");
  const { missing } = useRights();
  const { save, remove, isSaving } = useTable<"EmailAutographNum", Autograph>(autographs);
  const draftOf = (row: Autograph | undefined): AutographDraft => ({
    Description: row?.Description ?? "",
    EmailAddress: row?.EmailAddress ?? "",
    AutographText: row?.AutographText ?? "",
  });
  return (
    <Rows<Autograph, AutographDraft>
      title="Autographs"
      one="autograph"
      about="What stands at the end of an email."
      rows={lists && inOrder(lists.EmailAutographs, (row) => [row.Description])}
      error={error}
      onRetry={refetch}
      allowed={missing("EmailSend")}
      rowKey={(row) => row.EmailAutographNum}
      nameOf={(row) => row.Description}
      wordsOf={(row) => [row.Description, row.EmailAddress, row.AutographText]}
      columns={[
        { id: "name", head: "Description", kind: "show", show: (row) => row.Description },
        { id: "address", head: "Email address", kind: "show", show: (row) => row.EmailAddress },
      ]}
      form={{
        first: draftOf,
        fields: () => () => [
          { kind: "text", name: "Description", label: "Description", required: true, maxLength: 1000 },
          { kind: "text", name: "EmailAddress", label: "Email address", hint: "It is put under emails from this one." },
          { kind: "note", name: "AutographText", label: "Autograph Text", rows: 8 },
        ],
        faultOf: ({ AutographText, Description }) =>
          !AutographText ? "Autograph Text cannot be blank." : Description ? null : "Description cannot be blank.",
        save: (row, draft) => save(row, row ? changed(draft, draftOf(row)) : draft),
        isSaving,
      }}
      remove={remove}
    />
  );
}

const master = "EmailMasterTemplate";
export function Master() {
  const { lists, error } = useLists("Prefs");
  const { missing } = useRights();
  const { save, isSaving } = useSave("savePreferences");
  const again = useListsAgain();
  const said = useSaid();
  const before = lists ? prefOf(lists.Prefs, master) : "";
  const { mine, isChanged, set, newest, reset } = useTyping({ text: before });
  const { text } = mine;
  useUnsaved(isChanged);
  const allowed = missing("Setup");
  const store = async () => {
    const { fault } = newest();
    if (fault) return void said(fault);
    const sent = await save({ Body: { Items: [{ PrefName: master, ValueString: text, ValueOld: before }] } });
    again("Prefs");
    if (said(sent, "The Master Template is saved.")) reset();
  };
  return (
    <Card title="Email Master Template">
      <p className={styles.quiet}>Setup &gt; Manage &gt; E-mail</p>
      <p className={styles.quiet}>The HTML around every formatted email. The email itself stands at @@@body@@@.</p>
      {lists ? (
        <>
          <NoteField
            kind="Email"
            label="Master Template"
            rows={22}
            readOnly={Boolean(allowed.needs || allowed.why)}
            value={text}
            fault={isChanged && !text.includes("@@@body@@@") ? "Without @@@body@@@ an email would be empty." : null}
            onChange={(next) => set({ text: next })}
          />
          <div className={styles.line}>
            <Button
              kind="primary"
              busy={isSaving}
              {...allowed}
              {...(!isChanged && { why: "Nothing was changed." })}
              {...(isChanged && !text.includes("@@@body@@@") && { why: "Without @@@body@@@ an email would be empty." })}
              onPress={() => void store()}
            >
              Save
            </Button>
            {isChanged && <Button onPress={reset}>Discard</Button>}
          </div>
        </>
      ) : error ? (
        <p role="alert">{faultText(error)}</p>
      ) : (
        <Loading />
      )}
    </Card>
  );
}
