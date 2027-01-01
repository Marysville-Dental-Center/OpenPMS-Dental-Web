// SPDX-License-Identifier: AGPL-3.0-or-later
// Letter Merge: one of the practice's Word templates, filled with what the record says of the patient. What can't be filled is said before.
// The letter is a Word file: it goes to the person, into the images when the letter has a folder there, or is kept in the chart.
import { useEffect, useMemo, useRef, useState } from "react";
import type { Operations } from "../../api/types";
import { useInPractice, useNow, useTimeAt } from "../../app/clock";
import { useApi } from "../../app/data";
import { useFile } from "../../app/files";
import { Link } from "../../app/Link";
import { defsOf, type ListRows, useLists } from "../../app/lists";
import { useTell } from "../../app/notice";
import { useRights } from "../../app/rights";
import { useSave } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { useToday } from "../../ui/dates";
import { ChoiceField, Fields } from "../../ui/Field";
import { Section } from "../../ui/Panel";
import { Failed, Loading, Nothing } from "../../ui/States";
import { covered, coveredValues } from "./covered";
import { mergedLetter, NotTaken, openTemplate, type Template } from "./docx/merge";
import styles from "./Letters.module.css";
import { valueLists, valuesOf } from "./values";
import { codeOf, fileForm, fileName, give, noFolder, wordsFor } from "./words";

type LetterMerge = ListRows["LetterMerges"];
const wordType = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export function MergePart({
  PatNum,
  first,
  onMade,
  onEdit,
}: {
  PatNum: number;
  /** The letter to begin with: one that was edited just now. */
  first?: number | null | undefined;
  onMade: (DocNum: number) => void;
  /** Opens a letter's own setup; `null`: a new one, in this category. */
  onEdit: (LetterMergeNum: number | null, category: number | null) => void;
}) {
  const { lists, error, refetch } = useLists("LetterMerges", "Defs");
  const [category, setCategory] = useState<number | null>(null);
  const [number, setNumber] = useState<number | null>(first ?? null);
  if (!lists)
    return error ? <Failed title={wordsFor(error)} onRetry={refetch} /> : <Loading>Reading the letters</Loading>;
  const categories = defsOf(lists.Defs, "LetterMergeCats").filter((one) => !one.IsHidden);
  const begun = lists.LetterMerges.find((one) => one.LetterMergeNum === first)?.Category;
  const now = category ?? begun ?? categories[0]?.DefNum ?? null;
  const letters = lists.LetterMerges.filter((one) => one.Category === now).toSorted((one, other) =>
    one.Description.localeCompare(other.Description, "en-US", { sensitivity: "base" }),
  );
  const letter = letters.find((one) => one.LetterMergeNum === number) ?? letters[0];
  if (categories.length === 0)
    return (
      <div className={styles.part}>
        <Nothing>The practice has no letters to merge. First they need a category.</Nothing>
        <p className={styles.line}>
          <Link to="/setup/definitions/letter-merge-cats">Edit Categories</Link>
        </p>
      </div>
    );
  return (
    <div className={styles.part}>
      <Fields>
        <ChoiceField
          label="Categories"
          value={now}
          choices={categories.map((one) => ({ value: one.DefNum, text: one.ItemName }))}
          onChange={(next) => {
            setCategory(next);
            setNumber(null);
          }}
        />
        <ChoiceField
          label="Letters"
          value={letter?.LetterMergeNum ?? null}
          none="No letter in this category"
          choices={letters.map((one) => ({ value: one.LetterMergeNum, text: one.Description }))}
          onChange={setNumber}
        />
      </Fields>
      <div className={styles.line}>
        <Button icon="add" onPress={() => onEdit(null, now)}>
          Add
        </Button>
        {letter && (
          <Button icon="edit" onPress={() => onEdit(letter.LetterMergeNum, now)}>
            Edit this letter
          </Button>
        )}
      </div>
      {letter && (
        <Merge key={letter.LetterMergeNum} PatNum={PatNum} letter={letter} defs={lists.Defs} onMade={onMade} />
      )}
    </div>
  );
}

function Merge({
  PatNum,
  letter,
  defs,
  onMade,
}: {
  PatNum: number;
  letter: LetterMerge;
  defs: readonly ListRows["Defs"][];
  onMade: (DocNum: number) => void;
}) {
  const { LetterMergeNum, TemplateName } = letter;
  const today = useToday();
  const inPractice = useInPractice();
  const { lists, error: listError, refetch } = useLists(...valueLists);
  const data = useApi(
    "getLetterMergeData",
    { Path: { LetterMergeNum }, Query: { PatNum } },
    // A letter is of this moment.
    { isReread: true, old: { types: ["patient.*", "lettermerge.*"], PatNum } },
  );
  const facts = data.data?.data.Values;
  const values = useMemo(
    () => lists && facts && valuesOf(facts, lists, { today, inPractice }),
    [lists, facts, today, inPractice],
  );
  const template = useTemplate(TemplateName);
  const error = data.error ?? listError;
  if (error && !values)
    return (
      <Failed
        title={wordsFor(error)}
        onRetry={() => {
          if (data.error) void data.refetch();
          if (listError) refetch();
        }}
      />
    );
  if (template.error)
    return (
      <Bar kind="danger" actions={<Button onPress={template.retry}>Retry</Button>}>
        {noFolder[codeOf(template.error)] ??
          (codeOf(template.error) === "file_missing"
            ? `Template file does not exist: ${TemplateName}`
            : wordsFor(template.error))}
      </Bar>
    );
  if (!values || !template.value) return <Loading>Filling the letter</Loading>;
  return (
    <Ready PatNum={PatNum} letter={letter} template={template.value} values={values} defs={defs} onMade={onMade} />
  );
}

type Opened = { of: Blob; value: Template } | { of: Blob; error: unknown };

/** The practice's file, taken apart. It is read anew each time that somebody chooses the letter. */
function useTemplate(Name: string): { value: Template | undefined; error: unknown; retry: () => void } {
  const inputs = useMemo(() => ({ Query: { Folder: "LetterTemplates" as const, Name } }), [Name]);
  const { file, error, retry } = useFile("getPracticeFile", inputs);
  const [opened, setOpened] = useState<Opened | null>(null);
  useEffect(() => {
    if (!file) return;
    let isHere = true;
    file
      .arrayBuffer()
      .then((bytes) => openTemplate(new Uint8Array(bytes), Name))
      .then(
        (value) => isHere && setOpened({ of: file, value }),
        (fault: unknown) => isHere && setOpened({ of: file, error: fault }),
      );
    return () => {
      isHere = false;
    };
  }, [file, Name]);
  const now = opened?.of === file ? opened : null;
  return {
    value: now && "value" in now ? now.value : undefined,
    error: error ?? (now && "error" in now ? now.error : null),
    retry,
  };
}

interface Merged {
  file: Blob;
  /** What the preview shows. */
  lines: readonly string[];
  isCovered: boolean;
}
const links = {
  "data source": "the data of an earlier merge",
  template: "the template on which it was made",
} as const;
const listed = (names: readonly string[]) => names.join(", ");

function Ready({
  PatNum,
  letter,
  template,
  values,
  defs,
  onMade,
}: {
  PatNum: number;
  letter: LetterMerge;
  template: Template;
  values: ReadonlyMap<string, string>;
  defs: readonly ListRows["Defs"][];
  onMade: (DocNum: number) => void;
}) {
  const tell = useTell();
  const now = useNow();
  const timeAt = useTimeAt();
  const { missing } = useRights();
  const today = useToday();
  const [merged, setMerged] = useState<Merged | null>(null);
  const [folder, setFolder] = useState<number>(letter.ImageFolder ?? 0);
  const [trouble, setTrouble] = useState("");
  const [isBusy, setBusy] = useState(false);
  const { save: upload } = useSave("uploadDocumentFile");
  const { save: record } = useSave("createDocument");
  const { save: writeLog } = useSave("createCommlogs");
  const { save: keep } = useSave("createChartLetter");
  useEffect(() => {
    let isHere = true;
    setMerged(null);
    Promise.all([mergedLetter(template, values), mergedLetter(template, coveredValues(values))]).then(
      ([{ file, lines: whole }, { lines }]) =>
        isHere &&
        setMerged({
          file: new Blob([file], { type: wordType }),
          lines,
          isCovered: whole.join("\n") !== lines.join("\n"),
        }),
      (error: unknown) => isHere && setTrouble(wordsFor(error)),
    );
    return () => {
      isHere = false;
    };
  }, [template, values]);
  /** What was sent for this file. Sent again, after an answer that was lost, it is the very same, so nothing is there twice. */
  const sent = useRef<{
    of: Merged;
    image?: Promise<FormData>;
    chart?: Promise<FormData>;
    time: string;
    done: Set<string>;
  } | null>(null);
  const sentFor = (of: Merged) => {
    if (sent.current?.of !== of) sent.current = { of, time: timeAt(now.day, now.minutes), done: new Set() };
    return sent.current as NonNullable<typeof sent.current>;
  };

  const key = (name: string) => values.get(name.toLowerCase());
  const unknown = template.fields.filter(({ name }) => key(name) === undefined).map(({ name }) => name);
  const empty = template.fields.filter(({ name }) => key(name) === "").map(({ name }) => name);
  const plain = template.fields.filter(({ hasPicture }) => hasPicture).map(({ name }) => name);
  const folders = defsOf(defs, "ImageCats").filter((one) => !one.IsHidden || one.DefNum === letter.ImageFolder);
  const name = fileName(letter.Description, ".docx");

  const run = async (work: (of: Merged) => Promise<void>) => {
    if (!merged || isBusy) return;
    setBusy(true);
    setTrouble("");
    try {
      await work(merged);
    } catch (error) {
      setTrouble(wordsFor(error));
    }
    setBusy(false);
  };
  /** As the old Preview: into the images where the letter has a folder there, a commlog, and the file to the person. */
  const toWord = () =>
    run(async (of) => {
      const one = sentFor(of);
      const inFolder = `image ${folder}`;
      if (folder && !one.done.has(inFolder)) {
        one.image ??= fileForm("Document", { PatNum, Extension: ".docx", Origin: "LetterMerge" }, of.file, name);
        const stored = await upload({ Body: await one.image });
        if (!stored.ok) throw stored.error;
        const made = await record({
          Body: {
            PatNum: stored.data.PatNum,
            DocCategory: folder,
            FileName: stored.data.FileName,
            Description: letter.Description,
            ImgType: "Document",
            Sha256: stored.data.Sha256,
            Origin: "LetterMerge",
          } as Operations["createDocument"]["Body"],
        });
        if (!made.ok) throw made.error;
        one.done.add(inFolder);
      }
      give(of.file, name);
      if (one.done.has("commlog")) return;
      const logged = await writeLog({
        Body: {
          Origin: "Letter",
          Items: [
            {
              PatNum,
              CommDateTime: one.time,
              TypeAuto: "MISC",
              Mode_: "Mail",
              SentOrReceived: "Sent",
              Note: `Letter sent: ${letter.Description}. `,
            },
          ],
        },
      });
      if (!logged.ok) throw new NotTaken(`The letter is made, but its commlog is not: ${wordsFor(logged.error)}`);
      one.done.add("commlog");
      tell({ kind: "done", text: `${letter.Description}: the Word file is downloaded, and a commlog says so.` });
    });
  const toChart = () =>
    run(async (of) => {
      const one = sentFor(of);
      one.chart ??= fileForm("Letter", { PatNum, Extension: ".docx", Description: letter.Description }, of.file, name);
      const made = await keep({ Body: await one.chart });
      if (!made.ok) throw made.error;
      tell({ kind: "done", text: "Chart letter created." });
      onMade(made.data.DocNum);
    });

  return (
    <>
      {trouble && <Bar kind="danger">{trouble}</Bar>}
      {(unknown.length > 0 || empty.length > 0) && (
        <Bar kind="warning">
          {[
            empty.length > 0 && `Left empty, as nothing is known: ${listed(empty)}.`,
            unknown.length > 0 &&
              `Left empty, as the template has them, but this letter in the setup doesn't: ${listed(unknown)}.`,
          ]
            .filter(Boolean)
            .join(" ")}
        </Bar>
      )}
      {template.takenOff.length > 0 && (
        <Bar kind="info">
          {`The template has a link to ${template.takenOff.map((one) => links[one]).join(" and to ")}. The letter is made without it.`}
        </Bar>
      )}
      {plain.length > 0 && (
        <Bar kind="info">{`The template asks for a form of its own for ${listed(plain)}. It is written as usual.`}</Bar>
      )}
      <ChoiceField
        label="Image Folder"
        hint="Where the letter is kept in Imaging. With none it is kept nowhere but in your download."
        value={folder}
        choices={[{ value: 0, text: "none" }, ...folders.map((one) => ({ value: one.DefNum, text: one.ItemName }))]}
        onChange={setFolder}
      />
      <Section title="Preview">
        {merged ? (
          <div className={styles.letter}>
            {merged.lines.map((line, at) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: the lines of one letter never change their order
              <p key={at}>{line || "\u00a0"}</p>
            ))}
          </div>
        ) : (
          !trouble && <Loading>Filling the letter</Loading>
        )}
        {merged?.isCovered && <p className={styles.quiet}>{covered}</p>}
        <p className={styles.quiet}>The words only: how the letter looks, Word shows.</p>
      </Section>
      <div className={styles.line}>
        <Button
          kind="primary"
          icon="open"
          busy={isBusy}
          why={merged ? undefined : "The letter isn't filled yet."}
          onPress={() => void toWord()}
        >
          Word File
        </Button>
        <Button
          busy={isBusy}
          {...missing("ProcComplCreate", { day: today })}
          {...(!merged && { why: "The letter isn't filled yet." })}
          onPress={() => void toChart()}
        >
          Chart Letter
        </Button>
      </div>
      <p className={styles.quiet}>
        Word File is printed from Word. Chart Letter keeps the letter in the chart, where it can be signed.
      </p>
    </>
  );
}
