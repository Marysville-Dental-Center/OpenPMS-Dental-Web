// SPDX-License-Identifier: AGPL-3.0-or-later
// A document that is written from the chart: a visit's summary, a letter at a referral, a claim's narrative. The language model writes it from what
// somebody has ticked; they read and correct it, and what is still to check is listed. What becomes of it is for the panel around it to say. After
// FrmDocumentDraft of the Windows app. It needs a patient and nothing of the page around it, so it stands beside any.
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { comesLater, useDictationCan, useDictationSettings } from "../../../app/dictation/settings";
import { NotRead } from "../../../app/NotRead";
import { useUnsaved } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { Bar } from "../../../ui/Bar";
import { Button, blockedText } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { CheckField, ChoiceField, NoteField, TextField } from "../../../ui/Field";
import { Panel, Section } from "../../../ui/Panel";
import { Loading } from "../../../ui/States";
import { type Lists, useChartLists } from "../lists";
import { useChart } from "../reading";
import type { Chart, Row } from "../rows";
import type { OwnText } from "./aftercare";
import styles from "./Document.module.css";
import { Keeping } from "./Keeping";
import type { Medicines } from "./medicines";
import {
  changeOf,
  inOrder,
  isPatientNamed,
  longestBefore,
  longestRequest,
  type Names,
  requestOf,
  type Source,
  takeOut,
} from "./request";
import type { Span } from "./sentences";
import { type Code, isDiagnostic } from "./sources";
import {
  type Check,
  canConfirm,
  checksOf,
  confirm,
  draftLine,
  isCorrected,
  ownPart,
  type Part,
  placed,
  read,
  textOf,
  type Written,
  whyNotKeep,
  whyNotUse,
} from "./text";
import { useWriting, type Wanted } from "./useWriting";
import { wordsOf } from "./words";

// ---- The chart that it is written from --------------------------------------------------------------------------------------------------

export interface FromChart {
  chart: Chart;
  rows: readonly Row[];
  lists: Lists;
  /** The older entries are here too. */
  isWhole: boolean;
}

/** Reads the chart and the practice's settings, or says why nothing can be written. */
export function OfChart({
  PatNum,
  title,
  why: own,
  onClose,
  children,
}: {
  PatNum: number;
  title: string;
  /** Why the caller can't have it written. */
  why?: string | undefined;
  onClose: () => void;
  children: (given: FromChart) => ReactNode;
}) {
  const { missing } = useRights();
  const can = useDictationCan();
  const { settings, error: settingsError, retry } = useDictationSettings({ isOn: can.aftercare });
  // It shows the notes of the chart, and the draft goes the way of a dictation.
  const blocked = blockedText(missing("ChartModule")) ?? blockedText(missing("SpeechDictate"));
  const why = !can.aftercare
    ? comesLater
    : settings && !settings.hasDrafts
      ? "Drafts are turned off for the practice (Setup > Chart > Dictation, Practice)."
      : (blocked ?? own);
  const chart = useChart(PatNum, why || !PatNum ? null : ["Appointments", "ProgressNotes"], {
    isAudit: false,
    hasSuperFamily: false,
  });
  const { lists, error: listsError, refetch } = useChartLists();
  const fault = settingsError ?? chart.error ?? listsError;
  if (!why && chart.chart && lists && settings)
    return children({ chart: chart.chart, rows: chart.rows, lists, isWhole: chart.older === "here" });
  return (
    <Panel title={title} isWide onClose={onClose}>
      {why ? (
        <Bar kind="info">{why}</Bar>
      ) : fault ? (
        <NotRead
          error={fault}
          onRetry={() => {
            retry();
            chart.retry();
            refetch();
          }}
        />
      ) : (
        <Loading>Reading the chart</Loading>
      )}
    </Panel>
  );
}

// ---- The document -----------------------------------------------------------------------------------------------------------------------

/** What the panel around it does with the text. */
export interface Out {
  text: string;
  /** Why it can't go out now. */
  why: string | undefined;
  isBusy: boolean;
  /** Asks once about sentences that are still marked. */
  mayUse: () => Promise<boolean>;
  /** It went out: its job is closed as used, and nobody is asked about it any more. */
  used: () => void;
  /** Does something with it and says what became of it: what `work` answers, or why not. */
  during: (work: () => Promise<string>) => Promise<void>;
}

export interface Care {
  /** The practice's own texts for what was completed. */
  own: readonly OwnText[];
  codes: readonly Code[];
  medicines: Medicines;
}

export function WrittenDocument({
  PatNum,
  AptNum = null,
  type,
  place,
  title,
  about,
  name,
  sources,
  names,
  lists,
  isWhole,
  whyNot: whyNotYet,
  first,
  care,
  length,
  outs,
  more,
  onClose,
}: {
  PatNum: number;
  AptNum?: number | null;
  type: Wanted["type"];
  place: Wanted["place"];
  title: string;
  about: string;
  /** Of the field with the text: "Summary". */
  name: string;
  sources: readonly Source[];
  names: Names;
  lists: Lists;
  isWhole: boolean;
  /** Why there is nothing to write from. */
  whyNot?: string | undefined;
  /** Above what it is written from: of which visit. `isFixed`: something is written. */
  first?: (isFixed: boolean) => ReactNode;
  /** Only what a patient takes home has aftercare, and its medicines are checked. */
  care?: Care;
  /** Under the text, as somebody types: how long it is, and whether that is too long. */
  length?: (text: string) => { text: string; isOver: boolean };
  outs: (out: Out) => ReactNode;
  /** What is asked before it goes out, above the text. */
  more?: (out: Out) => ReactNode;
  onClose: () => void;
}) {
  const ask = useAsk();
  const { missing } = useRights();
  const can = useDictationCan();
  const writing = useWriting();
  const isLetter = type === "ReferralLetter";
  /** By their texts: what a colleague adds to the chart meanwhile is ticked. */
  const [unticked, setUnticked] = useState<ReadonlySet<string>>(new Set());
  const ticked = inOrder(sources).filter((one) => !unticked.has(one.text));
  const request = requestOf(ticked, isLetter);

  const [isOwnOff, setOwnOff] = useState(false);
  const own = care?.own ?? [];
  const isOwnWanted = own.length > 0 && !isOwnOff;
  const cared = (care?.codes ?? []).filter((one) => !isDiagnostic(one));
  const without = cared.filter((one) => !own.some(({ CodeNums }) => CodeNums.includes(one.CodeNum)));

  const [written, setWritten] = useState<Written | null>(null);
  const [change, setChange] = useState("");
  /** What went out, so that nobody is asked about it when they close. */
  const [usedText, setUsedText] = useState("");
  const [notice, setNotice] = useState<{ text: string; isGood: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [isKeeping, setKeeping] = useState(false);
  const [shown, setShown] = useState<readonly Span[]>([]);
  const isAskedOnUse = useRef(false);
  const mainField = useRef<HTMLDivElement>(null);
  const careField = useRef<HTMLDivElement>(null);
  const medicines = care?.medicines ?? null;
  const checks = useMemo(() => (written ? checksOf(written, medicines) : []), [written, medicines]);
  const isUnsaved = written !== null && textOf(written) !== "" && textOf(written) !== usedText;
  useUnsaved(isUnsaved);

  // ---- Writing ------------------------------------------------------------------------------------------------------------------------

  const over = request.chart.length - longestRequest;
  const longest = ticked.toSorted((one, other) => other.text.length - one.text.length)[0];
  const whyNotWrite = !isWhole
    ? "The older entries of the chart are still being read."
    : (whyNotYet ??
      (sources.length === 0
        ? "There is nothing on the chart to write this from."
        : ticked.length === 0
          ? "Tick at least one thing to write it from."
          : over > 0
            ? `What is ticked is ${over.toLocaleString("en-US")} characters too long to write from. Untick something; the longest is "${longest?.what}".`
            : undefined));
  const write = async () => {
    if (whyNotWrite || writing.isWriting) return;
    if (
      written &&
      isCorrected(written) &&
      !(await ask({
        title: "Write it again?",
        text: "The draft on the screen, with your changes, goes along as the one to change, but the new one may say things differently.",
        yes: "Write Again",
      }))
    )
      return;
    setNotice(null);
    const line = can.change ? changeOf(change, names) : "";
    const before = line && written ? takeOut(written.main.text, names) : "";
    const wantsAftercare = !isOwnWanted && cared.length > 0;
    const content = await writing.write({
      ...{ PatNum, AptNum, type, place, request, change: line, wantsAftercare },
      before: before.length <= longestBefore ? before : "",
    });
    if (!content) return;
    const made = read(content, request, names, wantsAftercare, isLetter);
    if (!made) return setNotice({ text: "No usable draft came back. Try again.", isGood: false });
    const aftercare = isOwnWanted
      ? ownPart(own.map((one) => one.Text.replace(/\r\n?/g, "\n")).join("\n\n"))
      : made.aftercare;
    isAskedOnUse.current = false;
    setShown([]);
    setUsedText("");
    setWritten({
      ...made,
      ...{ aftercare, request, isOwn: isOwnWanted, isTicked: false, confirmed: [] },
      isMissing: wantsAftercare && !aftercare,
    });
  };

  const show = (check: Check) => {
    const { at, isInAftercare } = check;
    if (!at || !written) return;
    const field = (isInAftercare ? careField : mainField).current?.querySelector("textarea");
    field?.focus();
    field?.setSelectionRange(at.start, at.start + at.length);
    setShown((isInAftercare ? undefined : sentenceAt(written.main, at.start))?.quotes ?? []);
  };

  // ---- What goes out ------------------------------------------------------------------------------------------------------------------

  const isBusy = busy || writing.isWriting;
  const used = () => {
    writing.used();
    if (written) setUsedText(textOf(written));
  };
  const out: Out | null = written && {
    text: textOf(written),
    why: whyNotUse(written, checks),
    isBusy,
    used,
    mayUse: async () => {
      const count = checks.filter((one) => one.kind === "notFound").length;
      if (count === 0 || isAskedOnUse.current) return true;
      const isYes = await ask({
        title: "Use it?",
        text: `${count === 1 ? "1 sentence is" : `${count} sentences are`} still marked to check. Use the text all the same?`,
        yes: "Use It",
        no: "Go Back",
      });
      isAskedOnUse.current = isYes;
      return isYes;
    },
    // What one wrote stays in every case.
    during: async (work) => {
      setBusy(true);
      setNotice(null);
      try {
        const text = await work();
        used();
        setNotice({ text, isGood: true });
      } catch (error) {
        setNotice({ text: wordsOf(error), isGood: false });
      } finally {
        setBusy(false);
      }
    },
  };

  const setPart = (which: "main" | "aftercare", text: string) => {
    setNotice(null);
    setWritten((before) => {
      const part = before?.[which];
      return before && part ? { ...before, [which]: { ...part, text } } : before;
    });
  };
  const asked = out && more?.(out);
  const isOwnUnchanged = written?.isOwn === true && written.aftercare?.text === written.aftercare?.made;
  const long = written && length?.(written.main.text);
  return (
    <Panel
      title={title}
      about={about}
      isWide
      isUnsaved={isUnsaved}
      onClose={onClose}
      message={
        (notice || writing.problem || asked) && (
          <div className={styles.part}>
            {(notice || writing.problem) && (
              <Bar kind={notice?.isGood ? "done" : "danger"} {...(notice && { onClose: () => setNotice(null) })}>
                {notice?.text ?? writing.problem ?? ""}
              </Bar>
            )}
            {asked}
          </div>
        )
      }
      buttons={
        writing.isWriting ? (
          <Button onPress={writing.stop}>Stop</Button>
        ) : out ? (
          outs(out)
        ) : (
          <Button kind="primary" {...(whyNotWrite && { why: whyNotWrite })} onPress={() => void write()}>
            Write
          </Button>
        )
      }
      hasCancel
    >
      <div className={styles.both}>
        <div className={styles.part}>
          {first?.(written !== null || isBusy)}
          <Section title="Written From">
            {!written && whyNotWrite && <p className={styles.quiet}>{whyNotWrite}</p>}
            {!written && !whyNotWrite && (
              <p className={styles.quiet}>Untick what it should not be written from, then press Write.</p>
            )}
            <ul className={styles.sources}>
              {inOrder(sources).map((one) => (
                <li key={`${one.from} ${one.text}`}>
                  <CheckField
                    label={one.what}
                    checked={!unticked.has(one.text)}
                    readOnly={writing.isWriting}
                    onChange={(is) => {
                      const next = new Set(unticked);
                      if (is) next.delete(one.text);
                      else next.add(one.text);
                      setUnticked(next);
                    }}
                  />
                  <span className={styles.quiet}>{one.from}</span>
                </li>
              ))}
            </ul>
            {own.length > 0 && (
              <CheckField
                label={`Use the practice's own aftercare text${withoutWords(without)}`}
                checked={isOwnWanted}
                readOnly={writing.isWriting}
                onChange={(is) => setOwnOff(!is)}
              />
            )}
          </Section>
          <Rests
            text={(written?.request ?? request).chart}
            quotes={shown}
            words={
              !written
                ? "The text it is written from. The patient's name, birth date and numbers are taken out before it leaves the practice."
                : written.request.chart === request.chart
                  ? "What it was written from. Choose a place in the list, or press the button below the text, to see what it rests on."
                  : "What is ticked has changed: Write Again uses it."
            }
          />
        </div>
        <div className={styles.part}>
          {writing.isWriting && (
            <Loading>Writing the draft. This can take a minute or two; you can go on working meanwhile.</Loading>
          )}
          {written && (
            <>
              <p role="status">{draftLine(written, checks)}</p>
              <div ref={mainField}>
                <NoteField
                  label={name}
                  rows={14}
                  value={written.main.text}
                  readOnly={isBusy}
                  onChange={(text) => setPart("main", text)}
                />
              </div>
              {long && <p className={long.isOver ? styles.over : styles.quiet}>{long.text}</p>}
              {written.main.sentences.length > 0 && (
                <div>
                  <Button
                    kind="subtle"
                    onPress={() => {
                      const field = mainField.current?.querySelector("textarea");
                      const sentence = sentenceAt(written.main, field?.selectionStart ?? 0);
                      setShown(sentence?.quotes ?? []);
                      if (!sentence || sentence.quotes.length === 0)
                        setNotice({
                          text: "Nothing in the chart is named for the sentence at the cursor.",
                          isGood: false,
                        });
                    }}
                  >
                    What does the sentence at the cursor rest on?
                  </Button>
                </div>
              )}
              {checks.length > 0 && (
                <Checks
                  checks={checks}
                  isBusy={isBusy}
                  onShow={show}
                  onConfirm={(check) => setWritten(confirm(written, check))}
                />
              )}
              {written.aftercare && (
                <Section
                  title={
                    written.isOwn
                      ? "Aftercare: the practice's own text. Read it before it goes out."
                      : "Aftercare: general advice, not from the visit's notes. Read it before it goes out."
                  }
                >
                  <div ref={careField}>
                    <NoteField
                      label="Aftercare"
                      labelHidden
                      rows={8}
                      value={written.aftercare.text}
                      readOnly={isBusy}
                      onChange={(text) => setPart("aftercare", text)}
                    />
                  </div>
                  <div className={styles.buttons}>
                    <CheckField
                      label="I have read the aftercare"
                      checked={written.isTicked}
                      readOnly={isBusy}
                      onChange={(isTicked) => setWritten({ ...written, isTicked })}
                    />
                    <Button onPress={() => setKeeping(true)} {...missing("Setup")}>
                      {isOwnUnchanged ? "Stop Using This" : "Use This Next Time"}
                    </Button>
                    <Button busy={isBusy} onPress={() => setWritten({ ...written, aftercare: null, isTicked: false })}>
                      Take Out
                    </Button>
                  </div>
                  {isKeeping && care && (
                    <Keeping
                      isStopping={isOwnUnchanged}
                      own={own}
                      codes={cared}
                      text={written.aftercare.text}
                      why={whyNotKeep(written, care.medicines, (text) => isPatientNamed(text, names))}
                      lists={lists}
                      onDone={(text) => {
                        setKeeping(false);
                        if (text) setNotice({ text, isGood: true });
                      }}
                    />
                  )}
                </Section>
              )}
              <div className={styles.change}>
                {can.change && (
                  <TextField
                    label="What to change"
                    value={change}
                    maxLength={500}
                    readOnly={isBusy}
                    onChange={setChange}
                  />
                )}
                <Button busy={isBusy} {...(whyNotWrite && { why: whyNotWrite })} onPress={() => void write()}>
                  Write Again
                </Button>
              </div>
            </>
          )}
        </div>
      </div>
    </Panel>
  );
}

const sentenceAt = (part: Part, at: number) =>
  placed(part).find((one) => one.start <= at && at <= one.start + one.length);

/** The completed procedures that the practice's own text says nothing about. */
function withoutWords(without: readonly Code[]): string {
  if (without.length === 0) return "";
  const more = without.length - 3;
  const names = without.slice(0, 3).map((one) => one.ProcCode);
  return ` (none for ${names.join(", ")}${more > 0 ? ` and ${more} more` : ""})`;
}

function Checks({
  checks,
  isBusy,
  onShow,
  onConfirm,
}: {
  checks: readonly Check[];
  isBusy: boolean;
  onShow: (check: Check) => void;
  onConfirm: (check: Check) => void;
}) {
  return (
    <Section title="To Check">
      <ul className={styles.checks}>
        {checks.map((one, at) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the same words can stand there twice
          <li key={at}>
            <span>
              {one.at ? (
                <button type="button" className={styles.place} onClick={() => onShow(one)}>
                  {one.what}
                </button>
              ) : (
                one.what
              )}
              <small className={styles.quiet}>{`${one.isInAftercare ? "Aftercare. " : ""}${one.why}`}</small>
            </span>
            {canConfirm(one) && (
              <Button busy={isBusy} aria={{ "aria-label": `Confirm ${one.what}` }} onPress={() => onConfirm(one)}>
                Confirm
              </Button>
            )}
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** The text that it was written from, with the words marked on which a sentence rests. */
function Rests({ text, quotes, words }: { text: string; quotes: readonly Span[]; words: string }) {
  const box = useRef<HTMLElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: other words are in another place
  useEffect(() => {
    box.current?.querySelector("mark")?.scrollIntoView?.({ block: "nearest" });
  }, [quotes]);
  const parts: { text: string; isQuote: boolean }[] = [];
  let done = 0;
  for (const { start, length } of quotes.toSorted((one, other) => one.start - other.start)) {
    if (start < done) continue;
    parts.push(
      { text: text.slice(done, start), isQuote: false },
      { text: text.slice(start, start + length), isQuote: true },
    );
    done = start + length;
  }
  parts.push({ text: text.slice(done), isQuote: false });
  return (
    <details className={styles.rests} open={quotes.length > 0 || undefined}>
      <summary>{words}</summary>
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a long text is scrolled with the keys too */}
      <section ref={box} tabIndex={0} aria-label="What it is written from">
        {parts.map(({ text: own, isQuote }, at) =>
          // biome-ignore lint/suspicious/noArrayIndexKey: they stand in their order
          isQuote ? <mark key={at}>{own}</mark> : <span key={at}>{own}</span>,
        )}
      </section>
    </details>
  );
}

/** In which category of the patient's images it is kept. */
export function Filing({
  lists,
  isBusy,
  onFile,
  onCancel,
}: {
  lists: Lists;
  isBusy: boolean;
  onFile: (DocCategory: number, name: string) => void;
  onCancel: () => void;
}) {
  const categories = lists.defsOf("ImageCats").filter((one) => !one.IsHidden);
  const [chosen, setChosen] = useState(0);
  const name = categories.find((one) => one.DefNum === chosen)?.ItemName ?? "";
  return (
    <div className={styles.doing}>
      <ChoiceField
        label="Choose the Images category"
        value={chosen}
        choices={[{ value: 0, text: "" }, ...categories.map((one) => ({ value: one.DefNum, text: one.ItemName }))]}
        onChange={setChosen}
      />
      <Button
        kind="primary"
        busy={isBusy}
        why={name ? undefined : "Choose a category first."}
        onPress={() => onFile(chosen, name)}
      >
        File
      </Button>
      <Button onPress={onCancel}>Not Now</Button>
    </div>
  );
}
