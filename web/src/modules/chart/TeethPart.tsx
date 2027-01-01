// SPDX-License-Identifier: AGPL-3.0-or-later
// The tooth chart with the slider of its days, and the line of text below it.
import { useEffect, useMemo, useState } from "react";
import { useSession } from "../../app/session";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { fromArgb } from "../../ui/colors";
import { type Day, shortDate } from "../../ui/dates";
import { Status } from "../../ui/Mark";
import { MenuButton } from "../../ui/Menu";
import {
  type ChartContent,
  type ChartTool,
  isChanged,
  type Look,
  normalLook,
  ToothChart,
  ToothChartWords,
  type ToothId,
  zoomedAt,
  zoomStep,
} from "../../ui/tooth-chart";
import styles from "./Chart.module.css";
import type { Filter } from "./filters";
import type { Kept } from "./kept";
import { laterEntry } from "./Later";
import type { Lists } from "./lists";
import { type Chart, keyOf, type Line, type Row } from "./rows";
import { TimeSlider } from "./TimeSlider";
import { numberingOf, showRange } from "./teeth";
import { daysOf, onTeeth, ownProviders, rowsOnTeeth } from "./teethContent";
import { happenedOn } from "./time";
import { useToothPicture } from "./useToothPicture";
import { WholeText } from "./WholeText";

/** Places in the practice's colors of the tooth chart. */
const legend = [
  ["Planned", 0],
  ["Completed", 1],
  ["Existing, current provider", 2],
  ["Existing, other provider", 3],
  ["Referred", 4],
  ["Condition", 16],
] as const;

const whyNoSide = "Choose the pointer on the tab Draw first. What is drawn belongs to the normal view.";

export function TeethPart({
  chart,
  rows,
  lines,
  filter,
  lists,
  today,
  planned,
  ortho,
  teeth,
  onTeeth: select,
  tool,
  withDrawings,
  isLarge,
  onLarge,
}: {
  chart: Chart;
  rows: readonly Row[];
  /** The same with their words, by key. */
  lines: ReadonlyMap<string, Line>;
  filter: Filter;
  lists: Lists;
  today: Day;
  /** What is on the chosen treatment plans, while these are shown. */
  planned: ReadonlySet<number> | null;
  /** From the tab Ortho: which hardware shows. */
  ortho: Kept["ortho"];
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
  const [look, setLook] = useState<Look>(normalLook);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another patient, and a tool to draw with, bring the normal view back
  useEffect(() => setLook(normalLook), [chart.PatNum, tool]);
  // Only the large teeth can be tilted, turned and made larger. The small ones keep the side from which they are seen.
  useEffect(() => {
    if (!isLarge) setLook(({ isFromTongue }) => ({ ...normalLook, isFromTongue }));
  }, [isLarge]);
  const zoomBy = (factor: number) => setLook(zoomedAt(look, { x: 0.5, y: 0.5 }, factor));
  const turnAround = () => setLook({ ...look, isFromTongue: !look.isFromTongue });
  const shown = useMemo(() => rowsOnTeeth(rows, filter, lists, planned), [rows, filter, lists, planned]);
  const days = useMemo(() => daysOf(shown, today), [shown, today]);
  const day = chosenDay && days.includes(chosenDay) ? chosenDay : today;
  const own = useMemo(() => ownProviders(chart, lists, User.UserNum, today), [chart, lists, User.UserNum, today]);
  const { content, below } = useMemo(
    () => onTeeth(chart, shown, day, lists, own, ortho),
    [chart, shown, day, lists, own, ortho],
  );

  const shownContent = useMemo(() => withDrawings(content), [withDrawings, content]);

  const picture = useToothPicture(chart.PatNum, lists, today);
  /** What happened on the day that one looks at. */
  const happened = useMemo(
    () =>
      happenedOn(
        shown.flatMap((row) => lines.get(keyOf(row)) ?? []),
        day,
      ),
    [shown, lines, day],
  );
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
          {isLarge && isChanged(look) && <Button onPress={() => setLook(normalLook)}>Back to normal</Button>}
          {isLarge && (
            <Button onPress={turnAround} {...(tool && { why: whyNoSide })}>
              {look.isFromTongue ? "Front side" : "Tongue side"}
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
                text: "Tongue side",
                isChecked: look.isFromTongue,
                onSelect: turnAround,
                why: tool && whyNoSide,
              },
              ...(isLarge
                ? [
                    { text: "Larger", keys: "+", onSelect: () => zoomBy(zoomStep), why: tool && whyNoSide },
                    { text: "Smaller", keys: "-", onSelect: () => zoomBy(1 / zoomStep), why: tool && whyNoSide },
                    { text: "Back to normal", keys: "0", onSelect: () => setLook(normalLook) },
                  ]
                : []),
              {
                text: "Large, in its own window",
                icon: "open",
                onSelect: () =>
                  window.open(`/patients/${chart.PatNum}/chart/teeth`, "_blank", "popup,width=900,height=760"),
              },
              {
                text: "Save to Images",
                onSelect: () =>
                  // In the practice's colors, and not in those that somebody has set for themselves.
                  void picture.save(withDrawings(onTeeth(chart, shown, day, lists, null, ortho).content), day),
                why: picture.isSaving ? "It is being saved." : picture.why,
              },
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
        // The same elements in both sizes, so that the drawing goes on and doesn't begin anew.
        <div className={isLarge ? styles.roomLarge : styles.room}>
          <div className={isLarge ? styles.teethLarge : styles.teeth}>
            <ToothChart
              label="Teeth"
              content={shownContent}
              tool={tool}
              look={tool ? normalLook : look}
              onLook={isLarge ? setLook : undefined}
              selected={teeth}
              onSelect={select}
            />
          </div>
        </div>
      )}
      <TimeSlider days={days} day={day} today={today} isLarge={isLarge} onDay={setDay} />
      {happened && (isLarge || day !== today) && (
        <div role="status">
          <WholeText
            isShort={!isLarge}
            about={`${shortDate(day)}:`}
            text={happened}
            title={`What happened on ${shortDate(day)}`}
            button={`What happened on ${shortDate(day)}`}
          />
        </div>
      )}
      {below && (isLarge || day === today) && (
        <WholeText
          isShort={!isLarge}
          about="Below the chart:"
          text={below}
          title="Below the chart"
          button="Texts below the chart"
        />
      )}
      {isLarge && (
        <ul className={styles.legend}>
          {legend.map(([name, place]) => (
            <li key={name}>
              <Status color={fromArgb(lists.defsOf("ChartGraphicColors")[place]?.ItemColor ?? 0)}>{name}</Status>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
