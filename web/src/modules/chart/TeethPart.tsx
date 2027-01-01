// SPDX-License-Identifier: AGPL-3.0-or-later
// The tooth chart with the slider of its days, and the line of text below it.
import { useMemo, useState } from "react";
import { useSession } from "../../app/session";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { type Day, shortDate } from "../../ui/dates";
import { MenuButton } from "../../ui/Menu";
import { type ChartContent, type ChartTool, ToothChart, ToothChartWords, type ToothId } from "../../ui/tooth-chart";
import styles from "./Chart.module.css";
import type { Filter } from "./filters";
import { laterEntry } from "./Later";
import type { Lists } from "./lists";
import type { Chart, Row } from "./rows";
import { numberingOf, showRange } from "./teeth";
import { daysOf, onTeeth, ownProviders, rowsOnTeeth } from "./teethContent";

export function TeethPart({
  chart,
  rows,
  filter,
  lists,
  today,
  planned,
  teeth,
  onTeeth: select,
  tool,
  withDrawings,
  isLarge,
  onLarge,
}: {
  chart: Chart;
  rows: readonly Row[];
  filter: Filter;
  lists: Lists;
  today: Day;
  /** What is on the chosen treatment plans, while these are shown. */
  planned: ReadonlySet<number> | null;
  teeth: readonly ToothId[];
  onTeeth: (teeth: readonly ToothId[]) => void;
  /** From the tab Draw: what a press does in place of selecting. */
  tool: ChartTool | undefined;
  /** Adds what is drawn and still on its way to the server. */
  withDrawings: (content: ChartContent) => ChartContent;
  isLarge: boolean;
  onLarge: () => void;
}) {
  const { User } = useSession().session;
  const [chosenDay, setDay] = useState<Day | null>(null);
  const [showsWords, setShowsWords] = useState(false);
  const shown = useMemo(() => rowsOnTeeth(rows, filter, lists, planned), [rows, filter, lists, planned]);
  const days = useMemo(() => daysOf(shown, today), [shown, today]);
  const day = chosenDay && days.includes(chosenDay) ? chosenDay : today;
  const own = useMemo(() => ownProviders(chart, lists, User.UserNum, today), [chart, lists, User.UserNum, today]);
  const { content, below } = useMemo(() => onTeeth(chart, shown, day, lists, own), [chart, shown, day, lists, own]);

  const shownContent = useMemo(() => withDrawings(content), [withDrawings, content]);

  const first = days[0];
  const chosen = showRange(teeth.join(","), numberingOf(lists.pref("UseInternationalToothNumbers")));
  return (
    <Card
      title="Tooth Chart"
      actions={
        <>
          {teeth.length > 0 && (
            <Button iconAfter="close" onPress={() => select([])}>
              {`${teeth.length > 1 ? "Teeth" : "Tooth"} ${chosen}`}
            </Button>
          )}
          <Button onPress={onLarge}>{isLarge ? "Back to the Chart" : "Large"}</Button>
          <MenuButton
            icon="more"
            iconOnly
            entries={[
              {
                text: "The same in words",
                isChecked: showsWords,
                onSelect: () => setShowsWords(!showsWords),
              },
              {
                text: "Large, in its own window",
                icon: "open",
                onSelect: () =>
                  window.open(`/patients/${chart.PatNum}/chart/teeth`, "_blank", "popup,width=900,height=760"),
              },
              laterEntry("Save to Images"),
              laterEntry("Print"),
            ]}
          >
            More for the tooth chart
          </MenuButton>
        </>
      }
    >
      {showsWords ? (
        // biome-ignore lint/a11y/noNoninteractiveTabindex: who has no mouse scrolls it with the arrow keys
        <section aria-label="The tooth chart in words" className={styles.words} tabIndex={0}>
          <ToothChartWords content={content} />
        </section>
      ) : (
        <div className={isLarge ? styles.teethLarge : styles.teeth}>
          <ToothChart label="Teeth" content={shownContent} tool={tool} selected={teeth} onSelect={select} />
        </div>
      )}
      <div className={styles.slider}>
        <span>{first && first !== today ? shortDate(first) : ""}</span>
        <input
          type="range"
          aria-label="The teeth as they were on"
          min={0}
          max={days.length - 1}
          value={days.indexOf(day)}
          aria-valuetext={shortDate(day)}
          onChange={(event) => setDay(days[Number(event.target.value)] ?? null)}
        />
        <output>{day === today ? "Today" : shortDate(day)}</output>
      </div>
      {below && (
        <p className={`${styles.quiet} ${styles.cut}`} title={below}>
          Below the chart: <span className={styles.dark}>{below}</span>
        </p>
      )}
    </Card>
  );
}
