// SPDX-License-Identifier: AGPL-3.0-or-later
// Visit Summary: the page that the patient takes home. The language model writes it from what somebody has ticked of the chart; they read and correct it,
// and then it is printed, e-mailed or kept. After FrmDocumentDraft of the Windows app. It needs a patient and nothing of the page around it, so it
// stands beside the Chart as well as beside an appointment.
import { useEffect, useMemo, useRef, useState } from "react";
import { useInPractice } from "../../../app/clock";
import { useApi } from "../../../app/data";
import { comesLater, useDictationCan, useDictationSettings } from "../../../app/dictation/settings";
import { useLists } from "../../../app/lists";
import { NotRead } from "../../../app/NotRead";
import { useUnsaved } from "../../../app/panel";
import { useOpenPanel } from "../../../app/panels";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { NotPrinted } from "../../../app/sheets/usePrintSheets";
import { Bar } from "../../../ui/Bar";
import { Button, blockedText } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { type Day, longDate, shortDate, useToday } from "../../../ui/dates";
import { CheckField, ChoiceField, NoteField, TextField } from "../../../ui/Field";
import { Panel, Section } from "../../../ui/Panel";
import { Loading } from "../../../ui/States";
import { timeTo } from "../../../ui/times";
import { type Lists, useChartLists } from "../lists";
import { useChart } from "../reading";
import type { Chart, Row } from "../rows";
import { type OwnText, ownTexts, keyOf as settingOf, settingValue, whyNotKeepFor } from "./aftercare";
import { Medicines } from "./medicines";
import { changeOf, inOrder, isPatientNamed, longestBefore, longestRequest, requestOf, takeOut } from "./request";
import type { Span } from "./sentences";
import { type Code, isDiagnostic, namesOf, sourcesOf, visitDays } from "./sources";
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
import { useLetter } from "./useLetter";
import { useWriting } from "./useWriting";
import styles from "./VisitSummary.module.css";

const title = "Visit Summary";
export interface VisitSummaryProps {
  PatNum: number;
  AptNum?: number | undefined;
  /** Of the visit; without it the last one on which something was completed. */
  day?: Day | undefined;
  onClose: () => void;
}

export function VisitSummary(props: VisitSummaryProps) {
  const { PatNum, onClose } = props;
  const { missingAny } = useRights();
  const can = useDictationCan();
  const { settings, error: settingsError, retry } = useDictationSettings({ isOn: can.aftercare });
  // It shows the notes of the chart, and the draft goes the way of a dictation.
  const blocked = blockedText(missingAny(["ChartModule"])) ?? blockedText(missingAny(["SpeechDictate"]));
  const why = !can.aftercare
    ? comesLater
    : settings && !settings.hasDrafts
      ? "Drafts are turned off for the practice (Setup > Chart > Dictation, Practice)."
      : blocked;
  const chart = useChart(PatNum, why ? null : ["Appointments", "ProgressNotes"], {
    isAudit: false,
    hasSuperFamily: false,
  });
  const { lists, error: listsError, refetch } = useChartLists();
  const fault = settingsError ?? chart.error ?? listsError;
  if (!why && chart.chart && lists && settings)
    return <Ready {...props} chart={chart.chart} rows={chart.rows} lists={lists} isWhole={chart.older === "here"} />;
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

const wordsOf = (error: unknown): string => {
  if (error instanceof NotPrinted) return error.message;
  const { title: what, text } = troubleOf(error);
  return [what, text].filter(Boolean).join(". ").replaceAll("..", ".");
};

function Ready({
  PatNum,
  AptNum,
  day: first,
  onClose,
  chart,
  rows,
  lists,
  isWhole,
}: VisitSummaryProps & { chart: Chart; rows: readonly Row[]; lists: Lists; isWhole: boolean }) {
  const today = useToday();
  const ask = useAsk();
  const openPanel = useOpenPanel();
  const { missing } = useRights();
  const can = useDictationCan();
  const writing = useWriting();
  const letter = useLetter(PatNum);
  const drugs = useLists("Medications").lists?.Medications;
  const prescribed = useApi("listRxDefs", { Query: { Limit: 1000 } }).data?.data.Items;
  const medicines = useMemo(
    () =>
      new Medicines([...(drugs ?? []).map((one) => one.MedName), ...(prescribed ?? []).map((one) => one.Drug ?? "")]),
    [drugs, prescribed],
  );

  const days = useMemo(() => visitDays(rows), [rows]);
  const [chosenDay, setDay] = useState<Day | null>(first ?? null);
  const day = chosenDay ?? days[0] ?? null;
  const inPractice = useInPractice();
  /** As the API writes the practice's time. The next appointment is the one after this was opened. */
  const [now] = useState(() => {
    const { day: on, minutes } = inPractice(Date.now());
    return `${on}T${timeTo(minutes)}`.slice(0, 16);
  });
  const { sources, codes, ProvNum } = useMemo(
    () => (day ? sourcesOf(rows, chart, day, lists, now) : { sources: [], codes: [], ProvNum: 0 }),
    [rows, chart, day, lists, now],
  );
  const names = useMemo(() => namesOf(chart, ProvNum, lists), [chart, ProvNum, lists]);
  /** By their texts: what a colleague adds to the chart meanwhile is ticked. */
  const [unticked, setUnticked] = useState<ReadonlySet<string>>(new Set());
  const ticked = inOrder(sources).filter((one) => !unticked.has(one.text));
  const request = requestOf(ticked);

  const own = ownTexts(codes, lists.setting);
  const [isOwnOff, setOwnOff] = useState(false);
  const isOwnWanted = own.length > 0 && !isOwnOff;
  const without = codes.filter(
    (one) => !isDiagnostic(one) && !own.some(({ CodeNums }) => CodeNums.includes(one.CodeNum)),
  );

  const [written, setWritten] = useState<Written | null>(null);
  const [change, setChange] = useState("");
  /** What went out, so that nobody is asked about it when they close. */
  const [usedText, setUsedText] = useState("");
  const [notice, setNotice] = useState<{ text: string; isGood: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [doing, setDoing] = useState<"keeping" | "filing" | null>(null);
  const [shown, setShown] = useState<{ quotes: readonly Span[]; at: number } | null>(null);
  const isAskedOnUse = useRef(false);
  const mainField = useRef<HTMLDivElement>(null);
  const careField = useRef<HTMLDivElement>(null);
  const checks = useMemo(() => (written ? checksOf(written, medicines) : []), [written, medicines]);
  const isUnsaved = written !== null && textOf(written) !== "" && textOf(written) !== usedText;
  useUnsaved(isUnsaved);

  // ---- Writing ------------------------------------------------------------------------------------------------------------------------

  const over = request.chart.length - longestRequest;
  const longest = ticked.toSorted((one, other) => other.text.length - one.text.length)[0];
  const whyNotWrite = !isWhole
    ? "The older entries of the chart are still being read."
    : codes.length === 0
      ? "Nothing is completed on this day. Set the visit's procedures complete first, or choose another visit."
      : ticked.length === 0
        ? "Tick at least one thing to write it from."
        : over > 0
          ? `What is ticked is ${over.toLocaleString("en-US")} characters too long to write from. Untick something; the longest is "${longest?.what}".`
          : undefined;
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
    const wantsAftercare = !isOwnWanted && codes.some((one) => !isDiagnostic(one));
    const content = await writing.write({
      PatNum,
      AptNum: AptNum && day === (first ?? days[0]) ? AptNum : null,
      request,
      change: line,
      before: before.length <= longestBefore ? before : "",
      wantsAftercare,
    });
    if (!content) return;
    const made = read(content, request, names, wantsAftercare);
    if (!made) return setNotice({ text: "No usable draft came back. Try again.", isGood: false });
    const aftercare = isOwnWanted
      ? ownPart(own.map((one) => one.Text.replace(/\r\n?/g, "\n")).join("\n\n"))
      : made.aftercare;
    isAskedOnUse.current = false;
    setShown(null);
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
    const sentence = isInAftercare ? undefined : sentenceAt(written.main, at.start);
    setShown(sentence ? { quotes: sentence.quotes, at: at.start } : null);
  };

  // ---- What goes out ------------------------------------------------------------------------------------------------------------------

  const whyNot = written ? whyNotUse(written, checks) : undefined;
  const summary = written && day ? `Your visit on ${longDate(day)}\n\n${textOf(written)}` : "";
  const mayUse = async (): Promise<boolean> => {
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
  };
  const used = () => {
    writing.used();
    if (written) setUsedText(textOf(written));
  };
  /** Says what became of it. What one wrote stays in every case. */
  const during = async (work: () => Promise<string>) => {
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
  };
  const print = async () => {
    if (await mayUse())
      await during(async () => {
        await letter.print(summary, today);
        return "Sent to the printer, unless you cancelled it there.";
      });
  };
  const email = async () => {
    if (!day || !(await mayUse())) return;
    const Subject = `Your visit on ${shortDate(day)}`;
    await openPanel("email-compose", { PatNum, Subject, Text: summary, onSent: used }, { comesBack: true });
  };
  const file = (DocCategory: number, name: string) =>
    during(async () => {
      if (!day) return "";
      await letter.keep(summary, day, DocCategory);
      setDoing(null);
      return `Kept as a letter of the patient, and filed in Images, ${name}.`;
    });

  const person = chart.Family.Members.find((one) => one.PatNum === PatNum);
  const patient = [person?.FName, person?.LName].filter(Boolean).join(" ");
  const isBusy = busy || writing.isWriting;
  const setPart = (which: "main" | "aftercare", text: string) => {
    setNotice(null);
    setWritten((before) => {
      const part = before?.[which];
      return before && part ? { ...before, [which]: { ...part, text } } : before;
    });
  };
  return (
    <Panel
      title={day ? `${title}, ${shortDate(day)}` : title}
      about={[patient, "What was done, what comes next and how to look after it, for the patient to take home"]
        .filter(Boolean)
        .join(" · ")}
      isWide
      isUnsaved={isUnsaved}
      onClose={onClose}
      message={
        (notice || writing.problem || doing === "filing") && (
          <div className={styles.part}>
            {(notice || writing.problem) && (
              <Bar kind={notice?.isGood ? "done" : "danger"} {...(notice && { onClose: () => setNotice(null) })}>
                {notice?.text ?? writing.problem ?? ""}
              </Bar>
            )}
            {doing === "filing" && <Filing lists={lists} isBusy={busy} onFile={file} onCancel={() => setDoing(null)} />}
          </div>
        )
      }
      buttons={
        writing.isWriting ? (
          <Button onPress={writing.stop}>Stop</Button>
        ) : written ? (
          <>
            <Button
              kind="primary"
              busy={isBusy}
              why={whyNot ?? (letter.isThere ? undefined : "One moment.")}
              onPress={() => void print()}
            >
              Print
            </Button>
            <Button
              busy={isBusy}
              {...missing("EmailSend")}
              {...(whyNot && { why: whyNot })}
              onPress={() => void email()}
            >
              E-mail
            </Button>
            <Button
              busy={isBusy}
              {...missing("ImageCreate")}
              {...(whyNot && { why: whyNot })}
              onPress={() => void mayUse().then((is) => is && setDoing("filing"))}
            >
              Save to Images
            </Button>
          </>
        ) : (
          <Button kind="primary" {...(whyNotWrite && { why: whyNotWrite })} onPress={() => void write()}>
            Write
          </Button>
        )
      }
      hasCancel
    >
      {letter.paper}
      <div className={styles.both}>
        <div className={styles.part}>
          <ChoiceField
            label="Visit of"
            value={day ?? ""}
            choices={[...new Set([...(first ? [first] : []), ...days])].map((value) => ({
              value,
              text: shortDate(value),
            }))}
            readOnly={written !== null || isBusy}
            onChange={(next) => {
              setUnticked(new Set());
              setDay(next);
            }}
          />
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
            quotes={shown?.quotes ?? []}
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
                  label="Summary"
                  rows={14}
                  value={written.main.text}
                  readOnly={isBusy}
                  onChange={(text) => setPart("main", text)}
                />
              </div>
              {written.main.sentences.length > 0 && (
                <div>
                  <Button
                    kind="subtle"
                    onPress={() => {
                      const field = mainField.current?.querySelector("textarea");
                      const sentence = sentenceAt(written.main, field?.selectionStart ?? 0);
                      setShown(sentence ? { quotes: sentence.quotes, at: sentence.start } : null);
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
                    <Button onPress={() => setDoing("keeping")} {...missing("Setup")}>
                      {written.isOwn && written.aftercare.text === written.aftercare.made
                        ? "Stop Using This"
                        : "Use This Next Time"}
                    </Button>
                    <Button busy={isBusy} onPress={() => setWritten({ ...written, aftercare: null, isTicked: false })}>
                      Take Out
                    </Button>
                  </div>
                  {doing === "keeping" && (
                    <Keeping
                      isStopping={written.isOwn && written.aftercare.text === written.aftercare.made}
                      own={own}
                      codes={codes.filter((one) => !isDiagnostic(one))}
                      text={written.aftercare.text}
                      why={whyNotKeep(written, medicines, (text) => isPatientNamed(text, names))}
                      lists={lists}
                      onDone={(text) => {
                        setDoing(null);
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

function Filing({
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

/** For which procedures the aftercare is kept as the practice's own, or that it isn't used any more. */
function Keeping({
  isStopping,
  own,
  codes,
  text,
  why,
  lists,
  onDone,
}: {
  isStopping: boolean;
  own: readonly OwnText[];
  codes: readonly Code[];
  text: string;
  why: string | undefined;
  lists: Lists;
  onDone: (text?: string) => void;
}) {
  const { save, isSaving } = useSave("savePreferences");
  const [chosen, setChosen] = useState<readonly number[]>(() => codes.map((one) => one.CodeNum));
  const [trouble, setTrouble] = useState<string | null>(null);
  const keep: OwnText = { CodeNums: chosen, Text: text };
  const whyNot = isStopping ? undefined : (why ?? whyNotKeepFor(keep));
  const write = async () => {
    const numbers = isStopping ? [...new Set(own.flatMap((one) => one.CodeNums))] : chosen;
    const ProgramSettings = numbers.map((CodeNum) => {
      const SettingKey = settingOf(CodeNum);
      return {
        SettingKey,
        SettingValue: isStopping ? "" : settingValue(keep),
        ValueOld: lists.setting(SettingKey) ?? null,
      };
    });
    const saved = await save({ Body: { ProgramSettings } });
    if (!saved.ok) return setTrouble(`The text could not be kept. ${wordsOf(saved.error)}`);
    onDone(
      isStopping
        ? "The practice's text is no longer used for these procedures."
        : "Kept. It is used word for word the next time these procedures are completed.",
    );
  };
  return (
    <div className={styles.doing}>
      {trouble && <Bar kind="danger">{trouble}</Bar>}
      <fieldset className={styles.codes}>
        <legend>{isStopping ? "It is no longer used for any procedure that it was kept for." : "Keep it for"}</legend>
        {!isStopping &&
          codes.map(({ CodeNum, ProcCode, Descript }) => (
            <CheckField
              key={CodeNum}
              label={`${ProcCode} ${Descript}`}
              checked={chosen.includes(CodeNum)}
              onChange={(is) => setChosen(is ? [...chosen, CodeNum] : chosen.filter((one) => one !== CodeNum))}
            />
          ))}
      </fieldset>
      {whyNot && <p>{whyNot}</p>}
      <Button kind="primary" busy={isSaving} {...(whyNot && { why: whyNot })} onPress={() => void write()}>
        {isStopping ? "Stop Using This" : "Keep"}
      </Button>
      <Button onPress={() => onDone()}>Not Now</Button>
    </div>
  );
}
