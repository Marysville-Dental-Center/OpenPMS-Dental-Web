// SPDX-License-Identifier: AGPL-3.0-or-later
// Print of the appointment book: the book as it is shown, or a routing slip for each visit of it (FormApptPrintSetup.cs).
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ask as read } from "../../../api/client";
import type { Operations } from "../../../api/types";
import { useNow } from "../../../app/clock";
import { wordsFor } from "../../../app/form";
import { type Lists, useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSave } from "../../../app/saving";
import type { Filled } from "../../../app/sheets/drawing";
import { NotPrinted, usePrintSheets } from "../../../app/sheets/usePrintSheets";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { type Day, longDate, shortDate, timeText } from "../../../ui/dates";
import { CheckField, ChoiceField, Fields, TextField } from "../../../ui/Field";
import { Panel, Section } from "../../../ui/Panel";
import { Segments } from "../../../ui/Segments";
import { layoutFor } from "../act/Printing";
import type { Appointment, Block, BookLists, Patient, Period } from "../book/answers";
import type { View } from "../book/view";
import { BookPaper, Page, type Pages } from "./BookPaper";
import styles from "./PrintPanel.module.css";
import { type Colors, columnsOf, faultOf, pagesOf, type Setup, setupOf, sizeOf } from "./pages";

type What = "book" | "slips";
type Log = Omit<Operations["logPrinting"]["Body"], "Action">;

/** What somebody chose stays as long as the window is open. The practice's own is changed in Setup. */
let last: Setup | null = null;
/** As many as the API fills at a time. */
const most = 200;

const hours = Array.from({ length: 25 }, (_, hour) => ({
  value: hour,
  text: hour === 24 ? "Midnight" : timeText(hour * 60),
}));
const colorNames: readonly { value: Colors; text: string }[] = [
  { value: "full", text: "Full color" },
  { value: "less", text: "Less color" },
  { value: "gray", text: "Gray" },
];

export interface PrintPanelProps {
  days: readonly Day[];
  view: View;
  lists: BookLists;
  period: Period;
  /** Minutes in one step of the book. */
  step: number;
  onClose: () => void;
}

export function PrintPanel({ days, view, lists, period, step, onClose }: PrintPanelProps) {
  const [what, setWhat] = useState<What>("book");
  const [setup, setSetup] = useState<Setup>(() => last ?? setupOf(lists));
  const now = useNow();
  const isWeek = days.length > 1;
  const appointments = (period.Appointments ?? []) as readonly Appointment[];
  const rows = (60 / step) * view.linesPerStep;
  const columns = useMemo(
    () =>
      columnsOf(days, {
        view,
        lists,
        blocks: (period.Schedules ?? []) as readonly Block[],
        appointments: (period.Appointments ?? []) as readonly Appointment[],
        patients: new Map((period.Patients ?? []).map((one): [number, Patient] => [one.PatNum, one as Patient])),
      }),
    [days, view, lists, period],
  );
  const fault = faultOf(setup);
  const book: Pages = {
    parts: fault ? [] : pagesOf(setup, columns.length, rows, isWeek),
    columns,
    setup,
    rows,
    lists,
    days,
    printedAt: timeText(now.minutes),
  };
  const isNobody = view.operatories.length === 0;
  const change = (next: Partial<Setup>) => {
    last = { ...setup, ...next };
    setSetup(last);
  };
  const [first = "", until = ""] = [days[0], days.at(-1)];
  // In the order in which they come.
  const slips = useMemo(() => {
    const here = new Set(view.operatories.map((one) => one.OperatoryNum));
    return appointments
      .filter((one) => here.has(one.Op ?? 0))
      .toSorted((one, other) => (one.AptDateTime ?? "").localeCompare(other.AptDateTime ?? ""))
      .map((one) => one.AptNum);
  }, [appointments, view]);

  const { isBusy, trouble, paper, run } = usePrinting(first, book);
  return (
    <Panel
      title="Print"
      onClose={onClose}
      message={trouble && <Bar kind="danger">{trouble}</Bar>}
      buttons={
        <>
          <Button
            kind="primary"
            icon="print"
            busy={isBusy}
            {...(isNobody
              ? { why: "There must be at least one operatory showing in order to Print Appointments." }
              : what === "slips" && slips.length === 0
                ? { why: "There are no routing slips to print." }
                : what === "book" && fault
                  ? { why: fault }
                  : {})}
            onPress={() => void run(what, slips)}
          >
            Print
          </Button>
          <Button onPress={onClose}>Cancel</Button>
        </>
      }
    >
      {paper}
      <Segments<What>
        label="What"
        value={what}
        segments={[
          { value: "book", text: "The book" },
          // A week has none: each slip is for a day's work.
          ...(isWeek ? [] : [{ value: "slips" as const, text: `Routing slips ${slips.length}` }]),
        ]}
        onChange={setWhat}
      />
      <p>{isWeek ? `${shortDate(first)} to ${shortDate(until)}` : longDate(first)}</p>
      {what === "slips" ? (
        <p className={styles.quiet}>
          One for each visit of the operatories that are shown, in the order of their times. Those of a whole day, by
          providers and clinics, are the report Routing Slips.
        </p>
      ) : (
        <>
          <Setting setup={setup} onChange={change} isWeek={isWeek} />
          {fault ? <Bar kind="warning">{fault}</Bar> : <Preview book={book} />}
        </>
      )}
    </Panel>
  );
}

function Setting({
  setup,
  onChange,
  isWeek,
}: {
  setup: Setup;
  onChange: (next: Partial<Setup>) => void;
  isWeek: boolean;
}) {
  const number = (text: string) => (/^\d{1,3}$/.test(text.trim()) ? Number(text) : 0);
  return (
    <>
      <Fields>
        <ChoiceField
          label="From"
          value={setup.from}
          choices={hours.slice(0, 24)}
          onChange={(from) => onChange({ from })}
        />
        <ChoiceField label="To" value={setup.to} choices={hours.slice(1)} onChange={(to) => onChange({ to })} />
        <ChoiceField
          label="Colors"
          value={setup.colors}
          choices={colorNames}
          onChange={(colors) => onChange({ colors })}
        />
        <TextField
          label="Size of letters"
          value={setup.letters ? String(setup.letters) : ""}
          onChange={(text) => onChange({ letters: number(text) })}
        />
        {!isWeek && (
          <TextField
            label="Operatories on a page"
            value={setup.columns ? String(setup.columns) : ""}
            onChange={(text) => onChange({ columns: number(text) })}
          />
        )}
      </Fields>
      <CheckField
        label="Across: the long side of the paper lies at the bottom"
        checked={setup.isAcross}
        onChange={(isAcross) => onChange({ isAcross })}
      />
    </>
  );
}

/** What the browser takes for an inch, whatever the screen has. */
const dots = 96;

function Preview({ book }: { book: Pages }) {
  const [at, setAt] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setWidth(element.clientWidth));
    observer.observe(element);
    setWidth(element.clientWidth);
    return () => observer.disconnect();
  }, []);
  const count = book.parts.length;
  const now = Math.min(at, count - 1);
  const size = sizeOf(book.setup);
  const scale = width / ((size.width / 100) * dots);
  return (
    <Section title={count === 1 ? "One page" : `Page ${now + 1} of ${count}`}>
      {count > 1 && (
        <div className={styles.turn}>
          <Button
            icon="left"
            iconOnly
            onPress={() => setAt(now - 1)}
            {...(now === 0 && { why: "This is the first page." })}
          >
            Page before
          </Button>
          <Button
            icon="right"
            iconOnly
            onPress={() => setAt(now + 1)}
            {...(now === count - 1 && { why: "This is the last page." })}
          >
            Next page
          </Button>
        </div>
      )}
      {/* A picture of the paper. Who can't see it has the same in the book. */}
      <div
        ref={box}
        className={styles.preview}
        style={{ height: `${(size.height / 100) * dots * scale}px` }}
        aria-hidden="true"
      >
        <div className={styles.sheet} style={{ transform: `scale(${scale})` }}>
          <Page {...book} at={now} />
        </div>
      </div>
    </Section>
  );
}

function usePrinting(day: Day, book: Pages) {
  const tell = useTell();
  const { lists } = useLists("SheetDefs");
  const { put, paper } = usePrintSheets();
  const { save } = useSave("logPrinting");
  const [isBusy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState("");
  const [isOnPaper, setOnPaper] = useState<(() => void) | null>(null);
  useEffect(() => {
    if (!isOnPaper) return;
    window.addEventListener("afterprint", isOnPaper, { once: true });
    window.print();
    return () => window.removeEventListener("afterprint", isOnPaper);
  }, [isOnPaper]);

  const note = async (log: Log) => {
    const noted = await save({ Body: { ...log, Action: "Previewed" } });
    if (!noted.ok) throw noted.error;
  };
  const putSlips = async (known: Lists<"SheetDefs">, AptNums: readonly number[]) => {
    const layout = layoutFor("RoutingSlip", known);
    const sheets: Filled[] = [];
    let gone = 0;
    for (let from = 0; from < AptNums.length; from += most) {
      const { data } = await read("fillSheets", { Body: { ...layout, AptNums: AptNums.slice(from, from + most) } });
      sheets.push(...data.Sheets);
      gone += data.LeftOut.length;
    }
    if (sheets.length === 0) throw new NotPrinted("There are no routing slips to print.");
    await note({ Kind: "SheetBatch", ...("SheetDefNum" in layout ? layout : { Name: "Routing Slip" }) });
    await put(sheets);
    if (gone > 0)
      tell({ kind: "warning", text: `Without a slip, because they were deleted in the meantime: ${gone}.` });
  };
  const run = async (what: What, slips: readonly number[]) => {
    setBusy(true);
    setTrouble("");
    try {
      if (what === "slips") {
        if (!lists) throw new NotPrinted("The practice's layouts aren't here yet. Try it again in a moment.");
        await putSlips(lists, slips);
      } else {
        await note({ Kind: "DayView", Date: day });
        await new Promise<void>((done) => setOnPaper(() => done));
        setOnPaper(null);
      }
    } catch (error) {
      setTrouble(`Not printed. ${error instanceof NotPrinted ? error.message : wordsFor(error)}`);
    }
    setBusy(false);
  };
  return {
    isBusy,
    trouble,
    run,
    paper: (
      <>
        {paper}
        {isOnPaper && <BookPaper {...book} />}
      </>
    ),
  };
}
