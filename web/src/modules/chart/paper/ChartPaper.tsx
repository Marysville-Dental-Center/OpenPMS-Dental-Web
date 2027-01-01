// SPDX-License-Identifier: AGPL-3.0-or-later
// The progress notes and the day report for the hospital on paper: the web server draws them, beside the page. What was changed meanwhile is said
// and asked about; nothing is printed that isn't so any more.
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ApiError } from "../../../api/client";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { PaperView } from "../../../app/paper";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { Panel, Section } from "../../../ui/Panel";
import { Loading } from "../../../ui/States";
import type { Live } from "../live";
import type { Line } from "../rows";
import { bodyOf, linesFor, nameOf, type PaperBody, type Wanted } from "./body";
import styles from "./ChartPaper.module.css";

/** Off until the web server draws these papers. Until then the entries stand there as what comes later. */
export const chartPaper = { isDrawn: false };

const titles: Readonly<Record<Wanted["kind"], string>> = {
  ProgressNotes: "Progress notes",
  HospitalDayReport: "Day report for hospital",
};

/** Asks when older rows aren't here yet, and opens the paper. */
export function usePrintChart(live: Live): (wanted: Wanted) => Promise<void> {
  const { open } = useSidePanel();
  const ask = useAsk();
  const tell = useTell();
  return async (wanted) => {
    const isOfDay = wanted.kind === "HospitalDayReport";
    const mayGoOn =
      live.get().printable.olderFrom === null ||
      (await ask({
        title: titles[wanted.kind],
        text: "The oldest progress notes are not loaded yet. Go on without them?",
        yes: "Go on",
      }));
    if (!mayGoOn) return;
    if (linesFor(live.get().printable, wanted).length === 0) {
      tell({
        kind: "warning",
        text: isOfDay ? "No completed procedures or notes to print." : "No entries to print: none is shown.",
      });
      return;
    }
    void open(<ChartPaperPanel live={live} first={wanted} />, {
      name: `chart paper ${wanted.kind} ${isOfDay ? wanted.day : ""}`,
      comesBack: true,
      keepsPage: true,
    });
  };
}

interface Asked {
  wanted: Wanted;
  body: PaperBody;
  /** By kind and number, as they stood when the paper was asked for: one that is gone has no name any more. */
  names: ReadonlyMap<string, string>;
  /** Asked for once more, the same words are another question. */
  count: number;
}

function askedNow(live: Live, wanted: Wanted, count: number): Asked {
  const { printable } = live.get();
  const names = new Map(linesFor(printable, wanted).map((line: Line) => [line.key, nameOf(line)]));
  return { wanted, body: bodyOf(printable, wanted), names, count };
}

function ChartPaperPanel({ live, first }: { live: Live; first: Wanted }) {
  const { close } = useSidePanel();
  const [asked, setAsked] = useState(() => askedNow(live, first, 0));
  const { wanted, body, names, count } = asked;
  const again = (next: Wanted) => setAsked(askedNow(live, next, count + 1));
  const title = titles[wanted.kind];
  return (
    <Panel title={title} isWide onClose={close}>
      <PaperView
        key={count}
        paper={{ Chart: body }}
        title={title}
        log={[{ Kind: wanted.kind, PatNum: body.PatNum }]}
        isPreviewEntered
        refused={(error) => {
          if (!(error instanceof ApiError)) return undefined;
          if (error.code === "chart_changed")
            return <Changed problem={error.problem as Changes} names={names} onAgain={() => again(wanted)} />;
          if (error.code === "paper_picture" && wanted.kind === "HospitalDayReport" && !wanted.isWithoutPicture)
            return (
              <Section title="The patient's picture can't be drawn">
                <p>It was cropped or turned, which the paper can't show yet. The report can go without it.</p>
                <Button kind="primary" onPress={() => again({ ...wanted, isWithoutPicture: true })}>
                  Without the picture
                </Button>
              </Section>
            );
          return undefined;
        }}
      />
    </Panel>
  );
}

interface One {
  ObjectType: string;
  ObjectNum: number;
  What?: readonly string[];
}
/** What the server answers with the refusal. */
interface Changes {
  Changed?: readonly One[];
  Gone?: readonly One[];
  New?: number;
}

/** What is different, by name, and whether to print it as it is now. The list behind is read anew meanwhile. */
function Changed({
  problem: { Changed = [], Gone = [], New = 0 },
  names,
  onAgain,
}: {
  problem: Changes;
  names: ReadonlyMap<string, string>;
  onAgain: () => void;
}) {
  const memory = useQueryClient();
  const { close } = useSidePanel();
  const [isRead, setRead] = useState(false);
  useEffect(() => {
    let isHere = true;
    const done = () => {
      if (isHere) setRead(true);
    };
    memory.invalidateQueries({ queryKey: ["getChartModule"] }).then(done, done);
    return () => {
      isHere = false;
    };
  }, [memory]);
  const name = ({ ObjectType, ObjectNum }: One) => names.get(`${ObjectType} ${ObjectNum}`) ?? ObjectType;
  const lines = [
    ...Changed.map((one) => ({
      key: `${one.ObjectType} ${one.ObjectNum}`,
      text: `Changed: ${name(one)}${one.What?.length ? ` (${one.What.join(", ").toLowerCase()})` : ""}`,
    })),
    ...Gone.map((one) => ({ key: `${one.ObjectType} ${one.ObjectNum}`, text: `No longer there: ${name(one)}` })),
    ...(New > 0 ? [{ key: "new", text: New === 1 ? "1 new entry" : `${New} new entries` }] : []),
  ];
  return (
    <Section title="The chart has changed">
      <p>Somebody changed it while you were about to print. Nothing was printed.</p>
      <ul className={styles.changes}>
        {lines.map(({ key, text }) => (
          <li key={key}>{text}</li>
        ))}
      </ul>
      {!isRead && <Loading>Reading the Chart</Loading>}
      <div className={styles.buttons}>
        <Button kind="primary" busy={!isRead} onPress={onAgain}>
          Print as it is now
        </Button>
        <Button onPress={close}>Cancel</Button>
      </div>
    </Section>
  );
}
