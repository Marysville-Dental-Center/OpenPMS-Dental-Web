// SPDX-License-Identifier: AGPL-3.0-or-later
// Edit Letter Merge (FormLetterMergeEdit): a letter's name, its Word template and the fields that are filled in it. The template lies in the practice's
// folder: one is chosen, begun anew from the fields, put there from this computer, or changed in Word and put back.
import { useMemo, useRef, useState } from "react";
import { ask as askApi } from "../../api/client";
import { useApi } from "../../app/data";
import { type Faults, useForm } from "../../app/form";
import { Link } from "../../app/Link";
import { defsOf, type ListRows, useLists } from "../../app/lists";
import { useTell } from "../../app/notice";
import { useSave } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { useAsk } from "../../ui/Dialog";
import { CheckField, ChoiceField, Fields, TextField } from "../../ui/Field";
import { Panel, Section } from "../../ui/Panel";
import { Failed, Loading } from "../../ui/States";
import { begunTemplate } from "./docx/begun";
import styles from "./Letters.module.css";
import { groups, inOrder, inTemplate, isEnough, othersIn } from "./letterFields";
import { nameInTemplate } from "./values";
import { codeOf, fileName, give, noFolder, sumOf, wordsFor } from "./words";

type Whole = { LetterMergeNum?: number; Fields?: readonly { FieldNum?: number; FieldName?: string }[] } & Partial<
  Omit<ListRows["LetterMerges"], "LetterMergeNum">
>;
interface LetterFields {
  Description: string;
  TemplateName: string;
  DataFileName: string;
  Category: number | null;
  ImageFolder: number | null;
  /** By name, in the order of the lists. */
  Fields: readonly string[];
}
const fieldsOf = (one: Whole): LetterFields => ({
  Description: one.Description ?? "",
  TemplateName: one.TemplateName ?? "",
  DataFileName: one.DataFileName ?? "",
  Category: one.Category ?? null,
  ImageFolder: one.ImageFolder ?? null,
  Fields: inOrder((one.Fields ?? []).map(({ FieldName = "" }) => FieldName)),
});
const check = (mine: LetterFields): Faults<LetterFields> => ({
  Description: mine.Description.trim() ? null : "Please enter a description",
  TemplateName: mine.TemplateName.trim() ? null : "Filenames cannot be left blank.",
  Category: mine.Category ? null : "Please select a category",
  Fields: isEnough(mine.Fields) ? null : "Please select at least one field of the patient or the referral.",
});
/** The Windows app writes the values for Word into this file, and wants a name for it. */
const dataFileOf = (template: string) => `${template.replace(/^.*[\\/]/, "").replace(/\.[^.]*$/, "") || "data"}.txt`;
const wordTypes = ".docx,.dotx";

export function EditLetter({
  number,
  category,
  onDone,
  onClose,
}: {
  /** `null`: a new one, in this category. */
  number: number | null;
  category: number | null;
  /** Back to the letters, with the one that was saved. */
  onDone: (LetterMergeNum: number | null) => void;
  onClose: () => void;
}) {
  const whole = useApi(
    "getLetterMergeWhole",
    { Path: { LetterMergeNum: number ?? 0 } },
    { isOn: number !== null, old: { types: ["lettermerge.*"] } },
  );
  const { lists, error: listError, refetch } = useLists("Defs");
  if (!lists || (number !== null && !whole.data)) {
    const error = whole.error ?? listError;
    return (
      <Panel title="Edit Letter Merge" onClose={onClose}>
        {error ? (
          <Failed
            title={wordsFor(error)}
            onRetry={() => {
              refetch();
              if (number !== null) void whole.refetch();
            }}
          />
        ) : (
          <Loading>Reading the letter</Loading>
        )}
      </Panel>
    );
  }
  return (
    <One
      number={number}
      whole={number === null ? { Category: category } : (whole.data?.data ?? {})}
      etag={whole.data?.etag ?? undefined}
      defs={lists.Defs}
      readAgain={async () => {
        const { data, error } = await whole.refetch();
        if ((error as { status?: number } | null)?.status === 404) return null;
        return data && { whole: data.data, etag: data.etag ?? undefined };
      }}
      onDone={onDone}
      onClose={onClose}
    />
  );
}

function One({
  number,
  whole,
  etag,
  defs,
  readAgain,
  onDone,
  onClose,
}: {
  number: number | null;
  whole: Whole;
  etag: string | undefined;
  defs: readonly ListRows["Defs"][];
  readAgain: () => Promise<{ whole: Whole; etag: string | undefined } | null | undefined>;
  onDone: (LetterMergeNum: number | null) => void;
  onClose: () => void;
}) {
  const ask = useAsk();
  const { save } = useSave("saveLetterMerge");
  const { save: erase } = useSave("deleteLetterMerge");
  const stored = useMemo(() => ({ fields: fieldsOf(whole), etag }), [whole, etag]);
  const rows = useRef(whole.Fields);
  rows.current = whole.Fields;
  const saved = useRef<number | null>(number);
  const form = useForm<LetterFields>({
    stored,
    isNew: number === null,
    check,
    send: async (mine, changes, version) => {
      const { Fields: names, ...texts } = number === null ? mine : changes;
      // Every row is named, or the API deletes it: one that is there by its number.
      const Fields = mine.Fields.map((FieldName) => {
        const row = rows.current?.find((one) => one.FieldName === FieldName);
        return row?.FieldNum ? { FieldNum: row.FieldNum } : { FieldName };
      });
      const DataFileName = mine.DataFileName.trim() || dataFileOf(mine.TemplateName);
      const Body = {
        ...texts,
        ...((number === null || DataFileName !== whole.DataFileName) && { DataFileName }),
        ...(number !== null && { LetterMergeNum: number }),
        Fields,
      };
      const done = await save({ Body }, { etag: version });
      if (done.ok) saved.current = done.data.LetterMergeNum ?? number;
      return done;
    },
    readAgain: async () => {
      const now = await readAgain();
      return now && { fields: fieldsOf(now.whole), etag: now.etag };
    },
  });
  const { mine, faults, set } = form;
  const remove = async () => {
    if (number === null) return;
    const isYes = await ask({
      title: "Delete this letter?",
      text: "Its template stays in the folder, and letters that were made with it stay as they are.",
      yes: "Delete",
      isDanger: true,
    });
    if (!isYes) return;
    const Path = { LetterMergeNum: number };
    if (await form.sendWith((_, version) => erase({ Path }, { etag: version }), { isAnyway: true })) onDone(null);
  };
  const back = async () => {
    const question = { title: "Leave without saving?", text: "What you changed in this letter is lost.", yes: "Leave" };
    if (!form.isUnsaved || (await ask({ ...question, isCareful: true }))) onDone(number);
  };
  const categories = defsOf(defs, "LetterMergeCats").filter((one) => !one.IsHidden || one.DefNum === mine.Category);
  const folders = defsOf(defs, "ImageCats").filter((one) => !one.IsHidden || one.DefNum === mine.ImageFolder);
  const tick = (name: string, isOn: boolean) =>
    set({ Fields: inOrder(isOn ? [...mine.Fields, name] : mine.Fields.filter((one) => one !== name)) });
  const others = othersIn(mine.Fields);
  return (
    <Panel
      title={number === null ? "New Letter Merge" : "Edit Letter Merge"}
      message={form.trouble && <Bar kind="danger">{form.trouble}</Bar>}
      buttons={
        <>
          <Button onPress={() => void back()}>Back</Button>
          {number !== null && (
            <Button kind="danger" onPress={() => void remove()}>
              Delete
            </Button>
          )}
        </>
      }
      onSave={async () => {
        if (await form.save()) onDone(saved.current);
        return false;
      }}
      isSaving={form.isSaving}
      isUnsaved={form.isUnsaved}
      onClose={onClose}
    >
      <div className={styles.part}>
        <Fields>
          <TextField
            label="Description"
            isWide
            required
            maxLength={255}
            value={mine.Description}
            fault={faults.Description}
            onChange={(Description) => set({ Description })}
          />
          <ChoiceField
            label="Category"
            value={mine.Category}
            none="None chosen"
            fault={faults.Category}
            choices={categories.map((one) => ({ value: one.DefNum, text: one.ItemName }))}
            onChange={(Category) => set({ Category })}
          />
          <ChoiceField
            label="Save to Image Folder"
            value={mine.ImageFolder ?? 0}
            choices={[{ value: 0, text: "none" }, ...folders.map((one) => ({ value: one.DefNum, text: one.ItemName }))]}
            onChange={(ImageFolder) => set({ ImageFolder: ImageFolder || null })}
          />
        </Fields>
        {categories.length === 0 && (
          <p className={styles.quiet}>
            There is no category yet. <Link to="/setup/definitions/letter-merge-cats">Edit Categories</Link>
          </p>
        )}
        <TemplatePart mine={mine} fault={faults.TemplateName} set={set} />
        <Section title="Fields">
          <p className={styles.quiet}>
            What the letter can say of the patient. In the template each stands by the name that it has here.
          </p>
          {faults.Fields && <p role="alert">{faults.Fields}</p>}
          {groups.map(({ title, prefix, names }) => (
            <fieldset key={title} className={styles.names}>
              <legend>{title}</legend>
              {names.map((name) => (
                <CheckField
                  key={name}
                  label={nameInTemplate(prefix + name)}
                  checked={mine.Fields.includes(prefix + name)}
                  onChange={(isOn) => tick(prefix + name, isOn)}
                />
              ))}
            </fieldset>
          ))}
          {others.length > 0 && (
            <fieldset className={styles.names}>
              <legend>Not known here, kept as they are</legend>
              {others.map((name) => (
                <CheckField key={name} label={name} checked onChange={() => tick(name, false)} />
              ))}
            </fieldset>
          )}
        </Section>
      </div>
    </Panel>
  );
}

// ---- The template --------------------------------------------------------------------------------------------------------------------

function TemplatePart({
  mine,
  fault,
  set,
}: {
  mine: LetterFields;
  fault: string | null | undefined;
  set: (change: Partial<LetterFields>) => void;
}) {
  const ask = useAsk();
  const tell = useTell();
  const [trouble, setTrouble] = useState("");
  const [isBusy, setBusy] = useState(false);
  const { save: upload } = useSave("uploadPracticeFile", { hasOwnRule: true });
  const files = useApi("listPracticeFiles", { Query: { Folder: "LetterTemplates" } });
  const names = files.data?.data.Items.map(({ Name }) => Name) ?? [];
  const name = mine.TemplateName.trim();
  const isThere = names.some((one) => one.toLowerCase() === name.toLowerCase());
  const input = useRef<HTMLInputElement>(null);
  const changed = useRef<HTMLInputElement>(null);
  /** The stored file that somebody took from here to change it: only that one is written over unasked. */
  const taken = useRef<{ name: string; sum: string } | null>(null);

  const run = async (work: () => Promise<void>) => {
    if (isBusy) return;
    setBusy(true);
    setTrouble("");
    try {
      await work();
    } catch (error) {
      setTrouble(
        codeOf(error) === "name_in_use"
          ? "A file with that name already exists. Choose a different name, or choose that file."
          : codeOf(error) === "file_changed"
            ? "Somebody else has changed the template meanwhile. Take the Word File again, and make the change in that one."
            : (noFolder[codeOf(error)] ?? wordsFor(error)),
      );
    }
    setBusy(false);
  };
  const put = async (Name: string, file: Blob, Replaces?: string) => {
    const form = new FormData();
    const about = { Folder: "LetterTemplates", Name, Sha256: await sumOf(file), ...(Replaces && { Replaces }) };
    form.append("About", new Blob([JSON.stringify(about)], { type: "application/json" }));
    form.append("File", file, Name.replace(/^.*[\\/]/, ""));
    const stored = await upload({ Body: form });
    if (!stored.ok) throw stored.error;
    void files.refetch();
    return stored.data.Name;
  };
  const read = async () =>
    (await askApi("getPracticeFile", { Query: { Folder: "LetterTemplates", Name: name } })).data as Blob;

  const begin = () =>
    run(async () => {
      const wanted = /\.docx$/i.test(name) ? name : fileName(name.replace(/\.[^.]*$/, "") || mine.Description, ".docx");
      const file = new Blob([await begunTemplate(mine.Description.trim(), inTemplate(mine.Fields))]);
      set({ TemplateName: await put(wanted, file) });
      tell({
        kind: "done",
        text: "The new template lists the selected fields. Open the Word File to write the letter.",
      });
    });
  const bring = (file: File | undefined) => file && run(async () => set({ TemplateName: await put(file.name, file) }));
  const take = () =>
    run(async () => {
      const file = await read();
      taken.current = { name, sum: await sumOf(file) };
      give(file, name.replace(/^.*[\\/]/, ""));
    });
  const putBack = (file: File | undefined) =>
    file &&
    run(async () => {
      let before = taken.current?.name === name ? taken.current.sum : null;
      if (before === null) {
        // newest: it is what the question is about
        before = await sumOf(await read());
        const isYes = await ask({
          title: "Put this file in place of the template?",
          text: `${name} was not taken from here to be changed. What somebody else has changed in it is lost.`,
          yes: "Put it in",
          isCareful: true,
        });
        if (!isYes) return;
      }
      await put(name, file, before);
      taken.current = { name, sum: await sumOf(file) };
      tell({ kind: "done", text: `${name} is changed. The next letters are made with it.` });
    });
  const isOld = /\.(?:doc|dot|rtf|odt|docm|dotm)$/i.test(name);
  return (
    <Section title="Template">
      {trouble && <Bar kind="danger">{trouble}</Bar>}
      {files.error ? <Bar kind="warning">{noFolder[codeOf(files.error)] ?? wordsFor(files.error)}</Bar> : null}
      <Fields>
        <TextField
          label="Template File Name"
          isWide
          required
          maxLength={255}
          value={mine.TemplateName}
          fault={fault}
          {...(isOld && { hint: "Only the Windows app can fill a template in this format. Save it in Word as .docx." })}
          onChange={(TemplateName) => set({ TemplateName })}
        />
        {names.length > 0 && (
          <ChoiceField
            label="In the folder"
            isWide
            value={names.find((one) => one.toLowerCase() === name.toLowerCase()) ?? null}
            none="Choose one"
            choices={names.map((one) => ({ value: one, text: one }))}
            onChange={(TemplateName) => set({ TemplateName })}
          />
        )}
        <TextField
          label="Datafile Name"
          isWide
          maxLength={255}
          hint="For the Windows app, which gives Word the values in this file. Left empty it gets the template's name."
          value={mine.DataFileName}
          onChange={(DataFileName) => set({ DataFileName })}
        />
      </Fields>
      <div className={styles.line}>
        {isThere ? (
          <>
            <Button icon="open" busy={isBusy} onPress={() => void take()}>
              Word File
            </Button>
            <Button busy={isBusy} onPress={() => changed.current?.click()}>
              Put in a changed file
            </Button>
          </>
        ) : (
          <Button
            busy={isBusy}
            {...(mine.Fields.length === 0 && { why: "Select the fields first: the new template lists them." })}
            onPress={() => void begin()}
          >
            New template
          </Button>
        )}
        <Button busy={isBusy} onPress={() => input.current?.click()}>
          From this computer
        </Button>
        {(
          [
            [input, "A template from this computer", bring],
            [changed, "The changed template", putBack],
          ] as const
        ).map(([ref, label, use]) => (
          <input
            key={label}
            ref={ref}
            type="file"
            hidden
            aria-label={label}
            accept={wordTypes}
            onChange={(event) => {
              void use(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
        ))}
      </div>
      <p className={styles.quiet}>To change the template: open the Word File, save it, and put it in here.</p>
    </Section>
  );
}
