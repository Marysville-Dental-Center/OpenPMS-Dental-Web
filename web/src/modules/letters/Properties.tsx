// SPDX-License-Identifier: AGPL-3.0-or-later
// Chart Letter Properties: what a letter in the chart is called, when it was written and by whom, its signature, and whether its file is still the
// one that was saved. A browser can't watch Word: so the file goes out, and the changed one comes back as the next version.
import { useEffect, useRef, useState } from "react";
import { ask } from "../../api/client";
import type { Schemas } from "../../api/types";
import { serverNow, useInPractice, useNow, useTimeAt } from "../../app/clock";
import { useApi } from "../../app/data";
import { useForm } from "../../app/form";
import { useLists } from "../../app/lists";
import { useTell } from "../../app/notice";
import { useSidePanel, useUnsaved } from "../../app/panel";
import { useOpenPanel } from "../../app/panels";
import { useRights } from "../../app/rights";
import { useSave } from "../../app/saving";
import { useSession } from "../../app/session";
import { isSameVersion } from "../../app/version";
import { Bar } from "../../ui/Bar";
import { Button, blockedText } from "../../ui/Button";
import { DateTimeField } from "../../ui/DateTimeField";
import { useAsk } from "../../ui/Dialog";
import { Fields, TextField } from "../../ui/Field";
import { Status } from "../../ui/Mark";
import { Panel, Section } from "../../ui/Panel";
import { PickField } from "../../ui/PickField";
import { SignatureBox, type Stroke, signatureSize } from "../../ui/SignatureBox";
import { Failed, Loading } from "../../ui/States";
import { states } from "./ChartPart";
import styles from "./Letters.module.css";
import { usePatientName } from "./reading";
import { fileForm, fileName, give, wordsFor } from "./words";

type State = Schemas["ChartLetterState"];
const title = "Chart Letter Properties";
interface Typed {
  Description: string;
  ProvNum: number | null;
  DateCreated: string | null;
}
const bodyOf = ({ DateCreated, ...changes }: Partial<Typed>) => ({ ...changes, ...(DateCreated && { DateCreated }) });

export function Properties({
  DocNum: first,
  onBack,
  onClose,
}: {
  DocNum: number;
  /** To the list, when it was opened from there. */
  onBack?: (() => void) | undefined;
  onClose: () => void;
}) {
  /** A new version is a document of its own. */
  const [DocNum, setDocNum] = useState(first);
  const answer = useApi("getChartLetter", { Path: { DocNum } }, { old: { types: ["document.*"] } });
  const letter = answer.data?.data;
  if (!letter)
    return (
      <Panel title={title} onClose={onClose}>
        {answer.error ? (
          <Failed
            title={
              (answer.error as { status?: number }).status === 404
                ? "The chart letter no longer exists."
                : wordsFor(answer.error)
            }
            onRetry={() => void answer.refetch()}
          />
        ) : (
          <Loading>Reading the chart letter</Loading>
        )}
      </Panel>
    );
  return (
    <Shown
      key={DocNum}
      letter={letter}
      etag={answer.data?.etag ?? letter.ETag}
      reread={async () => {
        const { data, error } = await answer.refetch();
        if ((error as { status?: number } | null)?.status === 404) return null;
        return error ? undefined : data;
      }}
      onVersion={setDocNum}
      onBack={onBack}
      onClose={onClose}
    />
  );
}

const filed = {
  Match: { text: "Match", kind: "good" },
  Changed: { text: "No Match", kind: "danger" },
  Missing: { text: "File missing", kind: "danger" },
} as const;

function Shown({
  letter,
  etag,
  reread,
  onVersion,
  onBack,
  onClose,
}: {
  letter: State;
  etag: string;
  reread: () => Promise<{ data: State; etag: string | null } | null | undefined>;
  onVersion: (DocNum: number) => void;
  onBack: (() => void) | undefined;
  onClose: () => void;
}) {
  const { DocNum, PatNum } = letter;
  const askFirst = useAsk();
  const { mayLeave } = useSidePanel();
  const name = usePatientName(PatNum);
  const tell = useTell();
  const openPanel = useOpenPanel();
  const now = useNow();
  const timeAt = useTimeAt();
  const inPractice = useInPractice();
  const rights = useRights();
  const { User } = useSession().session;
  const { lists } = useLists("Providers", "Userods");
  const { save: change } = useSave("updateChartLetter");
  const { save: remove } = useSave("deleteChartLetter");
  const { save: keepVersion } = useSave("saveChartLetterVersion");
  const { save: note } = useSave("logChartLetterMismatch");
  const [strokes, setStrokes] = useState<readonly Stroke[]>([]);
  const [isCleared, setCleared] = useState(false);
  /** The letter as it was when somebody began to sign, or took the signature away. */
  const signed = useRef(etag);
  const [isBusy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const sent = useRef<{ file: File; form: Promise<FormData> } | null>(null);

  const day = inPractice(letter.DateCreated).day;
  const isOld = letter.Status !== "Current";
  const right = rights.missing("ProcCompleteNote", { day });
  const why = isOld ? "Only the current version of a chart letter can be changed." : blockedText(right);
  const isLocked = why !== undefined;

  const fieldsOf = ({ Description, DateCreated, ProvNum }: State): Typed => ({
    Description,
    ProvNum: ProvNum || null,
    DateCreated,
  });
  const signature = strokes.length > 0 ? "new" : isCleared ? "gone" : null;
  useUnsaved(signature !== null);
  const form = useForm({
    stored: { fields: fieldsOf(letter), etag },
    isNew: false,
    check: ({ DateCreated }) => ({
      DateCreated: !DateCreated
        ? "Please enter a date and time."
        : // The minute that is now is no later one.
          DateCreated !== letter.DateCreated && Date.parse(DateCreated) > (serverNow() ?? Date.now())
          ? "A chart letter cannot be dated in the future."
          : null,
    }),
    send: (_, changes, version) => change({ Path: { DocNum }, Body: bodyOf(changes) }, { etag: version }),
    readAgain: async () => {
      const found = await reread();
      return found && { fields: fieldsOf(found.data), etag: found.etag ?? found.data.ETag };
    },
  });
  const { mine, faults, set, take } = form;

  // That the file was changed outside the program stands in the security log once it has been seen.
  const isNoted = useRef(false);
  useEffect(() => {
    if (letter.File !== "Changed" || isNoted.current) return;
    isNoted.current = true;
    void note({ Path: { DocNum } });
  }, [letter.File, note, DocNum]);

  const save = async (): Promise<boolean> => {
    if (signature === "new" && letter.File !== "Match") {
      form.say(
        "The letter's file does not match its stored hash, so it cannot be signed. Put in the file as a new version first.",
      );
      return false;
    }
    if (signature && !isSameVersion(signed.current, etag)) {
      setStrokes([]);
      setCleared(false);
      form.say("Someone else changed this letter just now. Look at it, and then sign it again.");
      return false;
    }
    const isDone = signature
      ? await form.sendWith((changes, version) =>
          change(
            {
              Path: { DocNum },
              Body: {
                ...bodyOf(changes),
                ...(signature === "gone"
                  ? { Clear: true }
                  : {
                      Strokes: strokes.map((stroke) => stroke.map(([x, y]) => [x, y])),
                      BoxWidth: signatureSize.width,
                      BoxHeight: signatureSize.height,
                    }),
              },
            },
            { etag: version },
          ),
        )
      : await form.save();
    if (!isDone) return false;
    setStrokes([]);
    setCleared(false);
    void reread();
    tell({ kind: "done", text: "The chart letter is saved." });
    return true;
  };
  const clear = () => {
    signed.current = etag;
    setCleared(true);
  };
  const erase = async () => {
    const isYes = await askFirst({
      title: "Delete this chart letter?",
      text: "It stays visible in the audit trail.",
      yes: "Delete",
      isDanger: true,
    });
    if (!isYes) return;
    if (!(await form.sendWith((_, version) => remove({ Path: { DocNum } }, { etag: version }), { isAnyway: true })))
      return;
    tell({ kind: "done", text: "The chart letter is deleted." });
    (onBack ?? onClose)();
  };
  const extension = /\.[^.]+$/.exec(letter.FileName)?.[0].toLowerCase() ?? ".docx";
  const download = async () => {
    setBusy(true);
    try {
      const { data } = await ask("getDocumentFile", { Path: { DocNum }, Query: { Attachment: true } });
      // No patient's name in it, and the description could have one.
      give(data, fileName(`Chart Letter ${DocNum}`, extension));
    } catch (error) {
      form.say(wordsFor(error));
    }
    setBusy(false);
  };
  const putIn = async (file: File | undefined) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(extension)) {
      form.say(`The file must be a ${extension} file, as the letter is.`);
      return;
    }
    setBusy(true);
    if (sent.current?.file !== file) sent.current = { file, form: fileForm("Version", {}, file, `letter${extension}`) };
    try {
      const saved = await keepVersion({ Path: { DocNum }, Body: await sent.current.form });
      if (!saved.ok) throw saved.error;
      tell({
        kind: "done",
        text:
          saved.data.DocNum === DocNum
            ? "The file is the same as the letter's, so nothing was changed."
            : "The file is the letter's new version.",
      });
      if (saved.data.DocNum !== DocNum) onVersion(saved.data.DocNum);
    } catch (error) {
      form.say(wordsFor(error));
    }
    setBusy(false);
  };

  const by = lists?.Userods.find((one) => one.UserNum === letter.UserNum)?.UserName ?? "";
  const moment = mine.DateCreated ? inPractice(mine.DateCreated) : { day: null, minutes: null };
  const about = !letter.IsSigned
    ? undefined
    : isCleared
      ? "The signature goes when you save."
      : letter.Valid === false
        ? "Invalid signature: it doesn't belong to this file."
        : letter.Valid === null
          ? "Signed on a signature pad, which only the Windows app can read."
          : "Signed";
  return (
    <Panel
      title={title}
      about={name}
      isWide
      isUnsaved={form.isUnsaved || signature !== null}
      isSaving={form.isSaving || isBusy}
      message={
        (why || form.trouble) && (
          <>
            {why && <Bar kind="info">{why}</Bar>}
            {form.trouble && <Bar kind="danger">{form.trouble}</Bar>}
          </>
        )
      }
      {...(!isLocked && { onSave: save })}
      buttons={
        <>
          {onBack && (
            <Button onPress={() => void mayLeave().then((isYes) => isYes && onBack())}>All chart letters</Button>
          )}
          <Button
            onPress={() =>
              void openPanel(
                "audit",
                { Kind: "ChartLetter", PatNum, Key: DocNum },
                { comesBack: true, keepsPage: true },
              )
            }
          >
            Audit Trail
          </Button>
          <Button kind="danger" why={why} onPress={() => void erase()}>
            Delete Chart Letter
          </Button>
        </>
      }
      onClose={onClose}
    >
      <div className={styles.part}>
        <Fields>
          <TextField
            label="Description"
            isWide
            value={mine.Description}
            maxLength={255}
            readOnly={isLocked}
            onChange={(Description) => set({ Description })}
          />
          <DateTimeField
            label="Date and Time"
            value={moment}
            fault={faults.DateCreated}
            readOnly={isLocked}
            now={now}
            onChange={({ day: to, minutes }, wrong) =>
              take("DateCreated")(wrong ? mine.DateCreated : to && timeAt(to, minutes ?? 0), wrong)
            }
          />
          <PickField
            label="Provider"
            value={mine.ProvNum}
            canBeNone
            choices={(lists?.Providers ?? []).map((one) => ({
              value: one.ProvNum,
              short: one.Abbr,
              text: [one.FName, one.LName].filter(Boolean).join(" ") || one.Abbr,
              isHidden: one.IsHidden,
            }))}
            readOnly={isLocked}
            onChange={(ProvNum) => set({ ProvNum })}
          />
          <TextField label="Content changed by" value={by} readOnly onChange={() => {}} />
          <TextField label="Status" value={states[letter.Status].text} readOnly onChange={() => {}} />
        </Fields>
        <Section title="Signature">
          <SignatureBox
            label={`Signer: ${User.UserName}`}
            strokes={strokes}
            onChange={(next) => {
              if (!signature) signed.current = etag;
              setStrokes(next);
              setCleared(false);
            }}
            about={about}
            onClear={letter.IsSigned && !isLocked ? clear : undefined}
            why={why}
          />
          <p className={styles.quiet}>Any new version of the letter clears the signature.</p>
        </Section>
        <Section title="The letter">
          <p className={styles.line}>
            <span>Unchanged since it was saved</span>
            <Status kind={filed[letter.File].kind}>{filed[letter.File].text}</Status>
          </p>
          <dl className={styles.facts}>
            <dt>File hash</dt>
            <dd>{letter.FileHash ?? ""}</dd>
            <dt>Stored hash</dt>
            <dd>{letter.ChartLetterHash}</dd>
          </dl>
          <div className={styles.line}>
            <Button
              icon="open"
              busy={isBusy}
              why={letter.File === "Missing" ? "The letter's file is missing." : undefined}
              onPress={() => void download()}
            >
              Word File
            </Button>
            <Button busy={isBusy} why={why} onPress={() => input.current?.click()}>
              Put in a changed file
            </Button>
            <input
              ref={input}
              type="file"
              hidden
              aria-label="The changed letter"
              accept={extension}
              onChange={(event) => {
                void putIn(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
          </div>
          <p className={styles.quiet}>
            To change the letter: open the Word file, save it, and put it in here. It becomes the next version. Save PDF
            Copy is in the Windows app.
          </p>
        </Section>
      </div>
    </Panel>
  );
}
