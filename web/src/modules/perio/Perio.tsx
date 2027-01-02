// SPDX-License-Identifier: AGPL-3.0-or-later
// The perio chart of a patient (docs/pages/perio.md). One types into it as into the old window: numbers, B, S, P, C, and it goes on by itself.
import { useRouter } from "@tanstack/react-router";
import { lazy, type RefObject, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { ask as askApi } from "../../api/client";
import type { PageProps } from "../../app/built";
import { useDensity } from "../../app/density";
import { prefOf, useLists } from "../../app/lists";
import { useTell } from "../../app/notice";
import { useSidePanel, useUnsaved } from "../../app/panel";
import { useOpenPaper } from "../../app/paper";
import { usePrintPages } from "../../app/printPages";
import { troubleOf } from "../../app/problems";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { PageHead } from "../../ui/Card";
import { useAsk } from "../../ui/Dialog";
import { shortDate, timeText } from "../../ui/dates";
import { useKeys } from "../../ui/keys";
import { MenuButton, type MenuEntry } from "../../ui/Menu";
import { Empty, Failed, Loading, Nothing } from "../../ui/States";
import { type Action, type ActionName, arrange } from "./actions";
import { AdvanceSequence, ExamNotes, Exams, Index, NumberPad, NumbersInRed, PlaqueHistory } from "./Cards";
import { allReadings, chartOf, countNumbers } from "./chart";
import { useClosing } from "./closing";
import type { Entering } from "./entering";
import { isAtEnd, skipsAsked, toFirst } from "./entering";
import { numberOf, whichExam } from "./exams";
import type { Drawn } from "./graphical/scene";
import { bindingsOf, spaceBar } from "./keys";
import { EditPerioDate, RedPanel } from "./Panels";
import styles from "./Perio.module.css";
import { PerioGrid } from "./PerioGrid";
import { type Content, NoPicture, pictureOf, pngOf } from "./picture";
import { isSame, placeName, toothName, toothOf } from "./places";
import type { Settings } from "./settings";
import { type Done, type Perio as Everything, usePerio } from "./usePerio";
import { roomFor, rowsShown, teethOf, termOf } from "./view";
import { useShown, useVoice } from "./voice/useVoice";
import { VoicePanel } from "./voice/VoicePanel";

const built: ReadonlySet<ActionName> = new Set([
  "Add",
  "Copy",
  "Default",
  "Delete",
  "Edit Perio Date",
  "Copy Note",
  "SkipTeeth",
  "Undo",
  "Count Teeth",
  "Graphical",
  "Voice Charting",
  "Print",
  "Save to Images",
  "Numbers in red",
  "Setup",
]);

const Graphical = lazy(() => import("./graphical/Graphical").then((file) => ({ default: file.Graphical })));

export function Perio({ number }: PageProps) {
  // Nothing of one patient is left for the next.
  if (number && Number.isSafeInteger(number)) return <OfPatient key={number} PatNum={number} />;
  return (
    <>
      <h1 className="only-read">Perio Chart</h1>
      <Empty title="No patient is selected">
        <p>Choose one with Select Patient.</p>
      </Empty>
    </>
  );
}

function OfPatient({ PatNum }: { PatNum: number }) {
  const tell = useTell();
  const perio = usePerio(PatNum, (text) => tell({ kind: "danger", text }));
  const { error, retry, settings, isReady } = perio;
  // What somebody may not see any more isn't shown, also when it was read before.
  const trouble = error ? troubleOf(error) : null;
  const isShown = isReady && settings !== undefined;
  if (trouble && !isShown)
    return (
      <div className={styles.page}>
        <PageHead title="Perio Chart" />
        <Failed title={trouble.title} request={trouble.request} onRetry={retry}>
          <p>{trouble.text}</p>
        </Failed>
      </div>
    );
  if (!isShown)
    return (
      <>
        <h1 className="only-read">Perio Chart</h1>
        <Loading>Reading the perio chart</Loading>
      </>
    );
  return (
    <div className={styles.page}>
      <Page perio={perio} settings={settings} />
    </div>
  );
}

// ---- Where the keys go --------------------------------------------------------------------------------------------------------------

/** What has the keyboard: the chart or nothing, a button, or a field in which somebody types. */
type Focus = "chart" | "button" | "text";
function focusOf(chart: HTMLElement | null): Focus {
  const at = document.activeElement;
  if (!at || at === document.body || at === chart) return "chart";
  const isText = at.matches("textarea, select, [contenteditable], input:not([type=checkbox], [type=radio])");
  return isText || at.closest("aside, dialog, [popover]") ? "text" : "button";
}
function useFocus(chart: RefObject<HTMLElement | null>): Focus {
  const [focus, setFocus] = useState<Focus>("chart");
  useEffect(() => {
    const look = () => setFocus(focusOf(chart.current));
    const later = () => queueMicrotask(look);
    document.addEventListener("focusin", look);
    document.addEventListener("focusout", later);
    return () => {
      document.removeEventListener("focusin", look);
      document.removeEventListener("focusout", later);
    };
  }, [chart]);
  return focus;
}
const moves = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Backspace", "Delete"]);

/** How high the place of the chart is. Where it has no height of its own, as below 62 rem, the rows are as high as letters need. */
function useHeight(ref: RefObject<HTMLElement | null>): number {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const look = () => setHeight(getComputedStyle(element).overflowY === "visible" ? 0 : element.clientHeight - 14);
    const watch = new ResizeObserver(look);
    watch.observe(element);
    return () => watch.disconnect();
  }, [ref]);
  return height;
}

const isTablet = () => window.matchMedia?.("(pointer: coarse)").matches ?? false;

const clock = (time: string | null | undefined): string => {
  const [, hour, minute] = /T(\d\d):(\d\d)/.exec(time ?? "") ?? [];
  return hour && minute ? timeText(Number(hour) * 60 + Number(minute)) : "";
};

// ---- The page -----------------------------------------------------------------------------------------------------------------------

function Page({ perio, settings }: { perio: Everything; settings: Settings }) {
  const { now, chart: all, act, keeper, previous, rights, today } = perio;
  const { exam, entering, trouble } = now;
  const exams = all?.Exams ?? [];
  const router = useRouter();
  const ask = useAsk();
  const tell = useTell();
  const { open } = useSidePanel();
  const openPaper = useOpenPaper();
  const isTouch = useDensity() === "touch";
  const chart = useRef<HTMLTableElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const height = useHeight(sheet);
  const focus = useFocus(chart);
  /** The drawing stands in the place of the numbers; nothing is typed into it. */
  const [isGraphical, setGraphical] = useState(false);
  const toChart = () => chart.current?.focus({ preventScroll: true });

  // One types at once, as in the old window.
  const opening = now.opening;
  // biome-ignore lint/correctness/useExhaustiveDependencies: each exam that opens is the reason
  useEffect(() => {
    if (focusOf(chart.current) !== "text") toChart();
  }, [opening]);

  const bindings = useMemo(() => bindingsOf(act), [act]);
  useKeys(
    !entering || isGraphical || focus === "text"
      ? []
      : focus === "button"
        ? bindings.filter(({ keys }) => !moves.has(keys))
        : bindings,
  );
  useClosing(
    () => trouble === null && keeper.isUnsaved,
    () => void keeper.save(),
  );
  const isStuck = trouble !== null && (entering?.changed.length ?? 0) > 0;
  useUnsaved(isStuck);

  const change = (next: (before: Entering) => Entering) => keeper.do(next);
  const say = (done: Done, text?: string) => {
    if (done.ok) {
      if (text) tell({ kind: "done", text });
      return;
    }
    // What couldn't be saved of the exam itself stands above the chart already.
    if (!done.error) return;
    const { title, text: more } = troubleOf(done.error);
    tell({ kind: "danger", text: `${title}. ${more}` });
  };

  const openExam = (PerioExamNum: number) => {
    const one = keeper.examOf(PerioExamNum);
    const isMissing = !rights.may("PerioEdit", { day: one?.ExamDate ?? undefined });
    if (!one || isMissing) return;
    void open(<EditPerioDate exam={one} settings={settings} describe={perio.describe} />, {
      name: `perio ${PerioExamNum}`,
    });
  };
  const openRed = () => void open(<RedPanel keeper={keeper} />, { name: "perio red" });
  /** The paper shows what is stored: so what was typed is saved first. */
  const print = async () => {
    if (isGraphical) return await printDrawing();
    if (!(await keeper.save())) return;
    const PerioExamNum = keeper.now.exam && numberOf(keeper.now.exam);
    if (!PerioExamNum) return;
    openPaper({
      paper: { PerioExam: PerioExamNum, Previous: previous.exams, PreviousProbing: previous.probing },
      title: "Perio exam",
      log: [{ Kind: "PerioChart", PerioExamNum }],
    });
  };
  const { lists: names } = useLists("Clinics", "Prefs");
  const isFiling = useRef(false);
  /** A picture of what shows, the numbers or the drawing. What was typed is saved first. */
  const picture = async (): Promise<Blob | null> => {
    if (!(await keeper.save())) return null;
    const { shown: shownNow, drawn: drawnNow } = latest.current;
    const examNow = keeper.now.exam;
    if (!shownNow || !drawnNow || !examNow || !names) return null;
    // The birth date is whole on it, as on paper. The server enters that in the log.
    const { data } = await askApi("getPatient", { Path: { PatNum: perio.PatNum }, Query: { ForPrint: true } });
    const clinic = names.Clinics.find((one) => one.ClinicNum === data.ClinicNum)?.Description;
    const practice = clinic || prefOf(names.Prefs, "PracticeTitle") || "";
    const name = [data.Title, data.FName, data.MiddleI, data.LName].filter(Boolean).join(" ");
    const born = data.Birthdate ? `DOB: ${shortDate(data.Birthdate)}` : "";
    if (!isGraphical) {
      const heading = [practice, born ? `${name} (${born})` : name, shortDate(today)];
      return await pngOf(pictureOf({ ...shownNow, heading }));
    }
    const { graphicalPicture } = await import("./graphical/paint");
    // The exam's day stands nowhere else on it.
    return await graphicalPicture(drawnNow, [practice, name, born, shortDate(examNow.ExamDate)]);
  };
  const saveImage = () =>
    alone(async () => {
      const made = await picture();
      if (made) say(await perio.saveToImages(made), "The perio chart is saved to Images.");
    });
  const { print: printPages, paper } = usePrintPages();
  const printDrawing = () =>
    alone(async () => {
      const made = await picture();
      if (!made) return;
      const address = URL.createObjectURL(made);
      try {
        // Decoded before, so that the print window finds it.
        const image = new Image();
        image.src = address;
        await image.decode();
        const page = <img src={address} alt="" className={styles.paper} decoding="sync" />;
        await printPages({
          pages: [{ key: "perio", page }],
          log: { Kind: "GraphicalPerioChart", PatNum: perio.PatNum },
        });
      } finally {
        URL.revokeObjectURL(address);
      }
    });
  /** One at a time, and what goes wrong is said. */
  const alone = async (work: () => Promise<void>) => {
    if (isFiling.current) return;
    isFiling.current = true;
    try {
      await work();
    } catch (error) {
      if (error instanceof NoPicture) tell({ kind: "danger", text: error.message });
      else say({ ok: false, error });
    } finally {
      isFiling.current = false;
    }
  };
  /** A second press, as with gloves on, makes no second exam: the next numbers would stand in that one, from the first tooth on. */
  const addNew = async () => {
    if (exam?.ExamDate === today && entering?.canEdit && allReadings(entering.chart).length === 0)
      return tell({ kind: "info", text: "Today's exam is still empty: enter its numbers here." });
    const isMore =
      !exams.some((one) => one.ExamDate === today) ||
      (await ask({
        title: "An exam of today is there. Add another one?",
        text: "The next numbers go into the new one then, from its first tooth on.",
        yes: "Add another",
        isCareful: true,
      }));
    toChart();
    if (isMore) say(await perio.add("New"));
  };
  /** The one that is shown, if it is of today, or else the last of today. */
  const todaysExam = () =>
    keeper.now.exam?.ExamDate === today ? keeper.now.exam : exams.findLast((one) => one.ExamDate === today);
  // The page is left while words are on their way: nobody would know that they aren't in the chart.
  const onVoiceLost = () => {
    const { exam: last } = keeper.now;
    const which = last ? ` for the perio exam of ${whichExam(last, perio.PatNum)}` : "";
    tell({ kind: "danger", text: `The last words said${which} were not entered.` });
  };
  const { voice, blocked } = useVoice(
    keeper,
    {
      skip: async (teeth) => (await perio.skipTeeth(teeth)).ok,
      addExam: async (isCopy) => (await perio.add(isCopy ? "Copy" : "New")).ok,
      today: () => {
        const { exam: shownNow, entering: here } = keeper.now;
        const one = todaysExam();
        if (!one) return null;
        const readings = here && shownNow && numberOf(shownNow) === numberOf(one) ? here.chart : chartOf(one.Measures);
        return { isEmpty: allReadings(readings).length === 0, numbers: countNumbers(readings) };
      },
      showToday: async () => {
        const one = todaysExam();
        return one !== undefined && (await keeper.show(numberOf(one)));
      },
    },
    onVoiceLost,
  );
  const spoken = useShown(voice);
  const isListening = spoken.state !== "off";
  /** The voice's card says where one is and what went in last. Paused it says neither. */
  const isTold = isListening && spoken.state !== "paused" && !spoken.isPausedByVoice;
  // The card that comes up then may cover the place where one is.
  useEffect(() => {
    if (!isListening) return;
    const at = document.getElementById(chart.current?.getAttribute("aria-activedescendant") ?? "");
    at?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [isListening]);
  // Its question had the keyboard: the chart has it again.
  const isAsked = spoken.question !== null;
  const wasAsked = useRef(false);
  useEffect(() => {
    if (wasAsked.current && !isAsked && focusOf(chart.current) !== "text") toChart();
    wasAsked.current = isAsked;
  });
  const run: Partial<Record<ActionName, () => void>> = {
    Add: () => void addNew(),
    Copy: () =>
      void ask({
        title: "A copy will be made of the previous exam. Continue?",
        text: `The exam of ${shortDate(exams.at(-1)?.ExamDate)}, with today's date.`,
        yes: "Copy",
      }).then(async (isYes) => isYes && say(await perio.add("Copy"))),
    Default: () => void perio.add("Default").then(say),
    Delete: () => {
      const asked = perio.keeper.asked;
      void ask({
        title: "Delete Exam?",
        text: `The exam of ${shortDate(exam?.ExamDate)} goes with all its numbers. Nothing brings it back.`,
        yes: "Delete",
        isDanger: true,
      }).then(async (isYes) => isYes && say(await perio.deleteExam(asked), "The perio exam is deleted."));
    },
    "Edit Perio Date": () => exam && openExam(numberOf(exam)),
    "Copy Note": () =>
      void navigator.clipboard.writeText(exam?.Note ?? "").then(
        () => tell({ kind: "done", text: "The note is copied." }),
        () => tell({ kind: "danger", text: "The browser didn't allow copying the note." }),
      ),
    SkipTeeth: () => entering && void perio.skipTeeth(skipsAsked(entering)).then(say),
    Undo: () => act({ do: "undo" }),
    "Count Teeth": openRed,
    Print: () => void print(),
    "Save to Images": () => void saveImage(),
    Graphical: () => setGraphical(!isGraphical),
    "Voice Charting": () => (isListening ? voice.stop() : void voice.start()),
    "Numbers in red": openRed,
    Setup: () => router.history.push("/setup/chart/perio"),
  };
  const { first, others, more } = arrange({
    exam: exam ? (exam.ExamDate ?? today) : null,
    exams: exams.length,
    teeth: entering?.teeth.length ?? 0,
    canUndo: (entering?.before.length ?? 0) > 0,
    hasNote: Boolean(exam?.Note),
    hasDefault: settings.hasDefault,
    hasImageCategory: perio.hasImageCategory,
    voice: blocked,
    today,
    rights,
    built,
  });
  const press = ({ name }: Action) => {
    run[name]?.();
    toChart();
  };
  const entry = (action: Action): MenuEntry => ({
    text: action.name,
    ...(action.keys && { keys: action.keys }),
    ...(action.needs && { needs: action.needs }),
    ...(action.why && { why: action.why }),
    isDanger: action.name === "Delete",
    onSelect: () => press(action),
  });

  const toCheck = useMemo(
    () => spoken.marks.flatMap(({ readings }) => readings.map(({ cell }) => cell)),
    [spoken.marks],
  );

  const [cell] = entering?.cells ?? [];
  const count = entering?.cells.length ?? 0;
  const teeth = entering?.teeth.length ?? 0;
  const where =
    count > 1
      ? `${count} places selected`
      : teeth > 0
        ? `${teeth} ${teeth === 1 ? "tooth" : "teeth"} selected`
        : cell && placeName(cell, settings.numbering);
  const atEnd = !isGraphical && entering !== null && isAtEnd(entering);
  // The button stays as long as the exam is shown, so that nothing moves below a hand that types.
  const begin = !isGraphical && entering?.isResumed && entering.canEdit ? toFirst(entering).cells[0] : undefined;
  const goesOn = begin && cell && count === 1 && entering?.before.length === 0 && !isSame(begin, cell);
  const saved = now.isSaving
    ? "saving"
    : now.savedAt !== null && !trouble
      ? `saved ${clock(exam?.DateTMeasureEdit)}`
      : "";

  const { most, row } = roomFor(height, exams.length, isTouch);
  // Also for who wants small rows on a tablet: it has no other way to enter a number.
  const hasPad = (isTouch || isTablet()) && !isGraphical && entering !== null;
  const skipped = entering?.skipped;
  const shown = useMemo(
    () =>
      exam && entering
        ? rowsShown({
            exams,
            exam,
            chart: entering.chart,
            previous,
            limits: settings.limits,
            usesRecession: settings.usesRecession,
            most,
          })
        : null,
    [exams, exam, entering, previous, settings, most],
  );
  const jaws = useMemo(() => {
    const implants = all?.ImplantTeeth ?? [];
    const of = (isUpper: boolean) => teethOf(isUpper, skipped ?? [], implants, settings.numbering);
    return { upper: of(true), lower: of(false) };
  }, [all, skipped, settings]);

  /** For the picture, as it is when the exam is saved. */
  const drawn = useMemo<Drawn | null>(
    () =>
      entering && {
        chart: entering.chart,
        skipped: entering.skipped,
        implants: all?.ImplantTeeth ?? [],
        crowns: all?.CrownTeeth ?? [],
        limits: settings.limits,
        usesRecession: settings.usesRecession,
        numbering: settings.numbering,
        colors: settings.graphical,
      },
    [entering, all, settings],
  );
  const latest = useRef<{ shown: Omit<Content, "heading"> | null; drawn: Drawn | null }>({ shown: null, drawn: null });
  latest.current = { shown: shown && { rows: shown, ...jaws, colors: settings.colors }, drawn };

  return (
    <>
      {paper}
      <PageHead
        title="Perio Chart"
        about={
          <output>
            {[
              !isGraphical && (goesOn ? `Goes on at ${where}` : where),
              atEnd && "last place: another number replaces this one",
              saved,
            ]
              .filter(Boolean)
              .join(" · ")}
          </output>
        }
        actions={
          <>
            {begin && (
              <Button
                onPress={() => {
                  change(toFirst);
                  toChart();
                }}
              >
                {`Begin at tooth ${toothName(toothOf(begin), settings.numbering)}`}
              </Button>
            )}
            {others.map((action) => (
              <Button
                key={action.name}
                onPress={() => press(action)}
                {...(action.name === "Graphical" && { pressed: isGraphical })}
                {...(action.name === "Voice Charting" && { pressed: isListening })}
              >
                {action.name}
              </Button>
            ))}
            <MenuButton icon="more" iconOnly iconAfter={undefined} entries={more.map(entry)}>
              More for this chart
            </MenuButton>
            {first && (
              <Button kind="primary" icon="add" busy={perio.isAdding} onPress={() => press(first)}>
                {first.name}
              </Button>
            )}
          </>
        }
      />
      {perio.error ? (
        <Bar kind="danger" actions={<Button onPress={perio.retry}>Retry</Button>}>
          {`${troubleOf(perio.error).title}. What you see may have changed since.`}
        </Bar>
      ) : null}
      {trouble && <Trouble perio={perio} />}
      {now.isSavedAsNew && (
        <Bar kind="warning">Another user changed this exam. Your readings were saved as a new exam.</Bar>
      )}
      {entering && !entering.canEdit && (
        <Bar kind="info">
          {rights.missing("PerioEdit").needs
            ? 'This exam can only be looked at. To change it you need the permission "Perio Chart Edit".'
            : `This exam can only be looked at. ${rights.missing("PerioEdit", { day: exam?.ExamDate ?? undefined }).why ?? ""}`}
        </Bar>
      )}
      <div
        className={`${styles.body} ${hasPad ? styles.withPad : ""} ${isTold ? styles.told : ""} ${isListening || spoken.end || spoken.marks.length > 0 ? styles.spoken : ""}`}
      >
        <div className={styles.left}>
          <Exams
            exams={exams}
            shown={exam}
            provider={settings.provider}
            previous={previous}
            onShow={(one) => void keeper.show(numberOf(one)).then(toChart)}
            onOpen={(one) => openExam(numberOf(one))}
            onPrevious={(next) => void perio.choosePrevious(next).then(say)}
          />
          {exam && entering && (
            <ExamNotes
              key={now.opening}
              PatNum={perio.PatNum}
              exam={exam}
              canEdit={entering.canEdit}
              describe={perio.describe}
            />
          )}
          {exam && <PlaqueHistory exams={exams} shown={exam} />}
        </div>
        <div ref={sheet} className={styles.sheet} style={{ "--perio-row": `${row}px` } as React.CSSProperties}>
          {isGraphical && drawn ? (
            <Suspense fallback={<Loading />}>
              <Graphical drawn={drawn} name={`The perio exam of ${shortDate(exam?.ExamDate)}`} />
            </Suspense>
          ) : entering && shown ? (
            <div className={styles.wide}>
              <PerioGrid
                ref={chart}
                entering={entering}
                rows={shown}
                upper={jaws.upper}
                lower={jaws.lower}
                numbering={settings.numbering}
                usesRecession={settings.usesRecession}
                colors={settings.colors}
                written={spoken.written}
                toCheck={toCheck}
                onSpace={() => act(spaceBar)}
                change={change}
              />
            </div>
          ) : (
            <Nothing>This patient has no perio exam yet. Add begins one with today's date.</Nothing>
          )}
        </div>
        <VoicePanel
          voice={voice}
          entering={entering}
          numbering={settings.numbering}
          term={entering ? termOf(entering.chart, settings.usesRecession) : "Ging Marg"}
        />
        {entering && hasPad && (
          <div className={styles.pad}>
            <NumberPad
              entering={entering}
              colors={settings.colors}
              where={isTold ? null : atEnd ? `${where}: last place` : (where ?? "")}
              act={act}
            />
          </div>
        )}
        {entering && (
          <div className={styles.right}>
            {!isGraphical && (
              <AdvanceSequence
                entering={entering}
                term={termOf(entering.chart, settings.usesRecession)}
                onSequence={(sequence) => void perio.chooseSequence(sequence).then(say)}
                change={change}
              />
            )}
            <Index entering={entering} colors={settings.colors} act={act} />
            <NumbersInRed
              chart={entering.chart}
              limits={settings.limits}
              term={termOf(entering.chart, settings.usesRecession)}
            />
          </div>
        )}
      </div>
    </>
  );
}

/** What was typed and isn't saved. It stays in the chart, and a person decides. */
function Trouble({ perio }: { perio: Everything }) {
  const { keeper, now } = perio;
  const { trouble } = now;
  const save = <Button onPress={() => void keeper.save()}>Save</Button>;
  if (!trouble) return null;
  if (trouble.is === "doubt")
    return (
      <Bar kind="warning" actions={<Button onPress={() => keeper.lookAgain()}>Look again</Button>}>
        The last numbers may have been saved: the answer was lost. They are being looked for, and nothing is sent twice.
      </Bar>
    );
  if (trouble.is === "notSaved")
    return (
      <Bar kind="danger" actions={save}>
        The last numbers were not saved. They still stand in the chart.
      </Bar>
    );
  const { title, text } = troubleOf(trouble.error);
  return (
    <Bar kind="danger" actions={save}>
      {`${title}. ${text} What you typed isn't saved yet; it stays in the chart.`}
    </Bar>
  );
}
