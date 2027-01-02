// SPDX-License-Identifier: AGPL-3.0-or-later
// The Chart of one patient: the teeth, what one enters or plans beside them, the notes below as one long list, and the pictures at the foot.
import { useRouter } from "@tanstack/react-router";
import { type ReactNode, useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useDensity } from "../../app/density";
import { useSidePanel } from "../../app/panel";
import { useOpenPanel } from "../../app/panels";
import type { QuickButton } from "../../app/picking/names";
import { useRights } from "../../app/rights";
import { useSession } from "../../app/session";
import { consentEntry } from "../../app/sheets/consents";
import { Button } from "../../ui/Button";
import { PageHead } from "../../ui/Card";
import { useToday } from "../../ui/dates";
import type { Key } from "../../ui/grid/select";
import { useKeys } from "../../ui/keys";
import { MenuButton } from "../../ui/Menu";
import type { ToothId } from "../../ui/tooth-chart";
import { useAutomations } from "./automations/useAutomations";
import { useReadyMark } from "./beforeAfter";
import styles from "./Chart.module.css";
import { columnsOf, fitted } from "./columns";
import { useDictationEntries } from "./dictated";
import { DrawTab, firstPen, toolFor } from "./draw/DrawTab";
import { useDrawings } from "./draw/useDrawings";
import { Enter } from "./enter/Enter";
import { factsOf } from "./info";
import { chosenFor, type Kept, type Tab } from "./kept";
import { ListHead } from "./ListHead";
import { LongSegments } from "./LongSegments";
import type { ChartView, Lists } from "./lists";
import { Live } from "./live";
import { linesMarked, placeFor } from "./marking";
import { MissingTab } from "./marks/MissingTab";
import { MovementsTab } from "./marks/MovementsTab";
import type { Mark } from "./marks/marks";
import { Notes } from "./Notes";
import { draftsText, useDrafts } from "./note/drafts";
import { NoteInRow } from "./note/NoteText";
import { OnTeeth } from "./OnTeeth";
import { OrthoTab } from "./OrthoTab";
import { Pictures } from "./PicturesPart";
import { Plans } from "./PlansPart";
import { usePrintChart } from "./paper/ChartPaper";
import { useLeaving } from "./planned/leaving";
import { PlannedTab } from "./planned/PlannedTab";
import { countPlanned } from "./planned/planned";
import { currentPlans, plansMarked, proceduresOn } from "./plans";
import { RowPanel } from "./RowPanel";
import type { useChart } from "./reading";
import type { Chart as Answer, Line } from "./rows";
import { Side, SideLine } from "./Side";
import { filterOf, limitsOf, listName, partsOfPage, showingOf, showsAutomatic, statusOf, viewKeys } from "./showing";
import { TeethPart } from "./TeethPart";
import { numberingOf } from "./teeth";
import { useLater, useLines } from "./useLines";
import { useRowActs } from "./useRowActs";
import { useListWidth, useNarrow, useStays } from "./useStays";

export interface Shared {
  isLarge: boolean;
  lists: Lists;
  kept: Kept;
  keep: (change: Partial<Kept>) => void;
}

function useMatches(wanted: string): boolean {
  return useSyncExternalStore(
    useCallback(
      (listener: () => void) => {
        const query = window.matchMedia(wanted);
        query.addEventListener("change", listener);
        return () => query.removeEventListener("change", listener);
      },
      [wanted],
    ),
    () => window.matchMedia(wanted).matches,
  );
}

const noKeys: ReadonlySet<Key> = new Set();
const noNumbers: ReadonlySet<number> = new Set();
const noMarks: readonly Mark[] = [];
const noTeeth: readonly ToothId[] = [];
const noQuicks: readonly QuickButton[] = [];

export function Everything({
  isLarge: isOwnWindow,
  lists,
  kept,
  keep,
  chart,
  reading,
  showsPlans,
  trouble,
}: Shared & {
  chart: Answer;
  reading: ReturnType<typeof useChart>;
  showsPlans: boolean;
  trouble: ReactNode;
}) {
  const today = useToday();
  const router = useRouter();
  // Within the page it is no other address, which would be another opening of the patient.
  const isLarge = isOwnWindow || kept.isLarge;
  const { User } = useSession().session;
  const isUpright = useMatches("(max-width: 52rem)");
  const isTouch = useDensity() === "touch";
  const { view: number, boxes: ownBoxes, dates: ownDates, isTpView } = kept;
  const showing = useMemo(
    () => showingOf(lists, { view: number, boxes: ownBoxes, dates: ownDates, isTpView }, today),
    [lists, number, ownBoxes, ownDates, isTpView, today],
  );
  const { view, boxes } = showing;
  const limits = limitsOf(lists, showsPlans);
  const [teeth, setTeeth] = useState<readonly ToothId[]>([]);
  /** Those of the line in Enter Treatment, as long as it stands there. */
  const [teethTyped, setTeethTyped] = useState(noTeeth);
  const [words, setWords] = useState("");
  const wanted = useLater(words, 500);
  const [marked, setMarked] = useState(noKeys);
  const [markedPlans, setMarkedPlans] = useState<ReadonlySet<Key> | null>(null);

  const { rows } = reading;
  const isAutomaticShown = kept.isAutomatic ?? showsAutomatic(lists, User.UserNum);
  const filter = useMemo(
    () => filterOf(showing, { teeth, showsPlans, showsAutomatic: isAutomaticShown }),
    [showing, teeth, showsPlans, isAutomaticShown],
  );
  const columns = useMemo(
    () => columnsOf(view, lists, isTouch || isUpright, today),
    [view, lists, isTouch, isUpright, today],
  );
  const { all, byKey, lines } = useLines({ chart, rows, lists, today }, filter, columns, wanted);

  const plans = useMemo(() => (chart.TreatPlans ? currentPlans(chart) : null), [chart]);
  const chosenPlans = useMemo(() => plansMarked(plans, markedPlans), [plans, markedPlans]);
  const onPlans = useMemo(
    () => (showsPlans ? proceduresOn(plans, chosenPlans) : null),
    [showsPlans, plans, chosenPlans],
  );

  const setView = (next: ChartView) => keep({ view: next.ChartViewNum, boxes: null, dates: null, isTpView: null });
  useKeys(
    viewKeys(lists.views).flatMap(({ view: one, keys }) =>
      keys ? [{ keys, does: `Chart view ${one.Description}`, run: () => setView(one) }] : [],
    ),
  );

  // ---- Panels and what is done with rows ------------------------------------------------------------------------------------------------

  const { open } = useSidePanel();
  const openPanel = useOpenPanel();
  const { missing } = useRights();
  const treatment = chart.PatientNote?.Treatment ?? "";
  const noteETag = chart.ETags.find(({ Resource }) => Resource === "patientnotes")?.ETag;
  const facts = useMemo(
    () => (lists.isOn("EasyHideClinical") ? null : factsOf(chart, lists, today)),
    [chart, lists, today],
  );
  const { isCustom } = showing;
  const { olderFrom } = reading;
  const printable = useMemo(
    () => ({ chart, rows, shown: lines, lists, today, view, isCustom, filter, words: wanted, olderFrom }),
    [chart, rows, lines, lists, today, view, isCustom, filter, wanted, olderFrom],
  );
  const now = useMemo(
    () => ({ PatNum: chart.PatNum, lines: byKey, lists, treatment, noteETag, facts, printable }),
    [chart.PatNum, byKey, lists, treatment, noteETag, facts, printable],
  );
  const [live] = useState(() => new Live(now));
  useEffect(() => live.set(now), [live, now]);
  const chosen = chosenFor(kept.entry, chart.PatNum, lists.isOn("AutoResetTPEntryStatus"));
  /** A row opens where it is changed. In audit, and when a procedure is deleted, one sees what it was, with all its notes. */
  const openRow = (line: Line) => {
    const isOver = boxes.audit || line.row.Procedure?.ProcStatus === "D";
    const edit = isOver ? undefined : placeFor(line, openPanel, chart.PatNum, router.history.push, {});
    if (line.isGroupNote) acts.openGroupNote(line);
    else if (edit) edit();
    else void open(<RowPanel live={live} line={line.key} />, { name: `chart ${line.key}` });
  };
  const automations = useAutomations(chart.PatNum);
  const dictated = useDictationEntries(chart, today);
  useLeaving({ chart, rows, lists, today });
  const print = usePrintChart(live);
  const printNotes = () => void print({ kind: "ProgressNotes" });
  /** How often the list of codes was asked for from the progress notes. */
  const [listAsked, setListAsked] = useState(0);
  const acts = useRowActs({
    onPrint: print,
    onAddProcedure: () => {
      keep({ tab: "enter", isNotesOnly: false });
      setListAsked(listAsked + 1);
    },
    live,
    lists,
    PatNum: chart.PatNum,
    isAudit: boxes.audit,
    shown: lines,
    day: chosen.day,
    onOpen: openRow,
    onCompleted: (steps) => void automations.run(steps),
    onGone: () => setMarked(noKeys),
  });
  const ready = useReadyMark(chart.PatNum);
  const { all: drafts } = useDrafts();
  const { PatNum } = chart;
  const isAudit = boxes.audit;
  const [typed, setTyped] = useState(noNumbers);
  const onShown = useCallback(
    (ProcNum: number, is: boolean) =>
      setTyped((before) => new Set(is ? [...before, ProcNum] : [...before].filter((one) => one !== ProcNum))),
    [],
  );
  /** A group note opens right in its row. */
  const notes = useStays();
  const isNarrow = useNarrow(notes);
  const listWidth = useListWidth(notes);
  const fitting = useMemo(() => fitted(columns, listWidth), [columns, listWidth]);
  const details = useCallback(
    ({ isGroupNote, row }: Line) =>
      isGroupNote
        ? () => <NoteInRow live={live} PatNum={PatNum} ProcNum={row.ObjectNum} isAudit={isAudit} onShown={onShown} />
        : undefined,
    [live, PatNum, isAudit, onShown],
  );

  const tabs: readonly (readonly [Tab, string])[] = [
    ...partsOfPage(lists, limits, countPlanned(chart.PlannedAppts ?? [])),
  ];
  const tab = tabs.some(([one]) => one === kept.tab) ? kept.tab : "enter";
  const openOrtho = (one: number | null) =>
    router.history.push(`/patients/${PatNum}/ortho${one === null ? "" : `?tab=${one}`}`);
  const marks = chart.ToothInitials ?? noMarks;
  const drawings = useDrawings(PatNum);
  const [pen, setPen] = useState(firstPen);
  // Only while one sees the tools: elsewhere a press selects teeth.
  const isDrawing = tab === "draw" && (isLarge || !kept.isNotesOnly);
  const tool = isDrawing ? toolFor(pen, marks, drawings) : undefined;
  const proceduresMarked = useMemo(
    () => new Set(linesMarked(marked, byKey).flatMap(({ row }) => (row.Procedure ? [row.ObjectNum] : []))),
    [marked, byKey],
  );

  // ---- Drawing ------------------------------------------------------------------------------------------------------------------------

  const teethPart = (
    <TeethPart
      chart={chart}
      rows={rows}
      lines={byKey}
      filter={filter}
      lists={lists}
      today={today}
      planned={onPlans}
      ortho={kept.ortho}
      teeth={teethTyped.length > 0 ? teethTyped : teeth}
      onTeeth={setTeeth}
      tool={tool}
      withDrawings={drawings.shown}
      isLarge={isLarge}
      onLarge={() => {
        keep({ isLarge: !isLarge });
        if (isOwnWindow) router.history.push(`/patients/${chart.PatNum}/chart`);
      }}
    />
  );
  const marking = {
    PatNum,
    marks,
    numbering: numberingOf(lists.pref("UseInternationalToothNumbers")),
    teeth,
  };
  const { isPlain } = limits;
  const status = statusOf({
    isChanging: reading.isChanging,
    showsPlans,
    older: reading.older,
    words: wanted,
    countFound: lines.length,
  });

  return (
    <div className={styles.frame}>
      {automations.dialog}
      <div className={styles.page}>
        <PageHead
          title="Chart"
          actions={
            <>
              <Button onPress={() => void openPanel("prescriptions", { PatNum })} {...missing("RxCreate")}>
                New Rx
              </Button>
              {!limits.isMedical && (
                <Button onPress={() => router.history.push(`/patients/${PatNum}/perio`)}>Perio Chart</Button>
              )}
              <MenuButton
                icon="more"
                iconOnly
                entries={[
                  { text: "Print", onSelect: printNotes },
                  ...dictated,
                  { text: "Lab Case", onSelect: () => void openPanel("lab-case", { PatNum: chart.PatNum }) },
                  { text: "Medical", onSelect: () => router.history.push(`/patients/${PatNum}/medical`) },
                  { text: "Decision Support", onSelect: () => void openPanel("decision-support", { PatNum }) },
                  consentEntry(
                    lists.consents,
                    (SheetDefNum) =>
                      void openPanel("patient-forms", { PatNum, SheetDefNum, ProcNums: [...proceduresMarked] }),
                  ),
                  { text: "Exam Sheet", onSelect: () => router.history.push(`/patients/${PatNum}/exam-sheets`) },
                  { text: "Referrals...", onSelect: () => void openPanel("referrals-patient", { PatNum }) },
                  { text: "Rx Manage", onSelect: () => router.history.push(`/patients/${PatNum}/prescriptions`) },
                  { text: "eRx", onSelect: () => void openPanel("erx", { PatNum }), ...missing("RxCreate") },
                  {
                    text: "eRx: Pending, Refill Requests, Errors",
                    onSelect: () => void openPanel("erx", { PatNum, Page: "RefillsErrors" }),
                    ...missing("RxCreate"),
                  },
                  { text: "Ortho Chart", onSelect: () => openOrtho(null) },
                  { text: "Communication", onSelect: () => router.history.push(`/patients/${PatNum}/communication`) },
                  ...(lists.isOn("ShowFeatureEhr")
                    ? [{ text: "EHR", onSelect: () => router.history.push(`/patients/${PatNum}/ehr`) }]
                    : []),
                  ...(lists.hl7 !== undefined
                    ? [{ text: lists.hl7 || "HL7", why: "In the Windows app.", onSelect: () => {} }]
                    : []),
                  ...(lists.medLab !== undefined
                    ? [
                        {
                          text: lists.medLab || "Medical labs",
                          onSelect: () => router.history.push(`/patients/${PatNum}/labs`),
                        },
                      ]
                    : []),
                  ...lists.links(PatNum),
                ]}
              >
                More for the Chart
              </MenuButton>
            </>
          }
        >
          <SideLine facts={facts} live={live} isAlone={isLarge || kept.isNotesOnly} />
        </PageHead>
        {trouble}
        {(isLarge || !kept.isNotesOnly) && (
          <div className={`${styles.top} ${isLarge ? styles.large : ""}`}>
            {teethPart}
            <section className={styles.work} aria-label="Enter and plan">
              <LongSegments
                label="Parts of the Chart"
                value={tab}
                segments={tabs.map(([value, text]) => ({ value, text }))}
                onChange={(next) => keep({ tab: next })}
              />
              {tab === "enter" && (
                <Enter
                  PatNum={chart.PatNum}
                  lists={lists}
                  quicks={chart.ProcButtonQuicks ?? noQuicks}
                  teeth={teeth}
                  onTeeth={setTeeth}
                  onTyped={setTeethTyped}
                  onCompleted={(ProcCodes, ProcNums) =>
                    void automations.run([{ Trigger: "ProcedureComplete", ProcCodes, ProcNums }])
                  }
                  chosen={chosen}
                  onChosen={(next) => keep({ entry: { of: chart.PatNum, chosen: next } })}
                  {...(showsPlans && { plans: [...chosenPlans].map(Number) })}
                  isPlain={isPlain}
                  listAsked={listAsked}
                  onListOpened={() => setListAsked(0)}
                />
              )}
              {tab === "missing" && <MissingTab {...marking} onTeeth={setTeeth} />}
              {tab === "movements" && <MovementsTab {...marking} />}
              {tab === "draw" && <DrawTab lists={lists} marks={marks} pen={pen} onPen={setPen} drawings={drawings} />}
              {tab === "ortho" && (
                <OrthoTab
                  chart={chart}
                  lists={lists}
                  ortho={kept.ortho}
                  onOrtho={(ortho) => keep({ ortho })}
                  onOpen={openOrtho}
                />
              )}
              {tab === "planned" && (
                <PlannedTab
                  chart={chart}
                  lists={lists}
                  live={live}
                  today={today}
                  marked={proceduresMarked}
                  showsCompleted={kept.showsCompleted}
                  onShowCompleted={(showsCompleted) => keep({ showsCompleted })}
                />
              )}
            </section>
            {isLarge ? (
              <OnTeeth lines={all} teeth={teeth} numbering={marking.numbering} onOpen={openRow} />
            ) : (
              <Side note={treatment} facts={facts} live={live} />
            )}
          </div>
        )}
        <section
          ref={notes}
          className={styles.notes}
          // It stays as it is, with what is typed in it and how far it is scrolled.
          hidden={isLarge}
          aria-label={showsPlans ? "Treatment Plans" : "Progress Notes"}
        >
          <ListHead
            onPrint={printNotes}
            live={live}
            lists={lists}
            showing={showing}
            limits={limits}
            showsPlans={showsPlans}
            countPlans={plans?.length ?? null}
            isNotesOnly={kept.isNotesOnly}
            isCompact={isTouch || isUpright || isNarrow}
            words={words}
            onWords={setWords}
            status={status}
            drafts={draftsText(drafts, chart.PatNum)}
            keep={keep}
            onView={setView}
            onGroupNote={acts.newGroupNote}
            {...(reading.older === "failed" && { onRetry: reading.retryOlder })}
          />
          {showsPlans ? (
            <Plans
              PatNum={PatNum}
              plans={plans}
              lines={all}
              lists={lists}
              marked={chosenPlans}
              onMark={setMarkedPlans}
            />
          ) : (
            <div className={styles.list}>
              <Notes
                lines={lines}
                columns={fitting}
                width={listWidth}
                showsNotes={boxes.notes}
                typed={typed}
                isAudit={boxes.audit}
                marked={marked}
                onMark={setMarked}
                onOpen={openRow}
                menu={acts.menu}
                actions={acts.bar}
                details={details}
                ready={ready}
                name={listName(showing, teeth, wanted)}
                isSearched={wanted.trim() !== ""}
                hasNothing={all.length === 0}
              />
            </div>
          )}
        </section>
      </div>
      {!isLarge && (
        <Pictures chart={chart} lists={lists} open={kept.pictures} onOpen={(pictures) => keep({ pictures })} />
      )}
    </div>
  );
}
