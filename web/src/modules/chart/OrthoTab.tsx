// SPDX-License-Identifier: AGPL-3.0-or-later
// The tab Ortho: what hardware shows on the teeth, and the way to the ortho chart with its own tabs, where all of it is changed.
import { Button } from "../../ui/Button";
import { type Day, shortDate } from "../../ui/dates";
import { CheckField, ChoiceField } from "../../ui/Field";
import styles from "./Chart.module.css";
import type { Kept } from "./kept";
import type { Lists } from "./lists";
import type { Chart } from "./rows";
import { examDays } from "./showing";

export function OrthoTab({
  chart,
  lists,
  ortho,
  onOrtho,
  onOpen,
}: {
  chart: Chart;
  lists: Lists;
  ortho: Kept["ortho"];
  onOrtho: (ortho: Kept["ortho"]) => void;
  /** Opens the ortho chart: on the hardware, or on a tab of the practice. */
  onOpen: (tab: number | null) => void;
}) {
  const days = examDays(chart);
  const day = ortho.of === chart.PatNum && ortho.day && days.includes(ortho.day) ? ortho.day : (days[0] ?? null);
  const kinds = new Map<string, number>();
  for (const one of chart.OrthoHardwares ?? []) {
    if (one.DateExam?.slice(0, 10) !== day || (one.IsHidden && !ortho.showsHidden)) continue;
    const name = [one.OrthoHardwareType, lists.hardware(one.OrthoHardwareSpecNum)?.Description]
      .filter(Boolean)
      .join(", ");
    kinds.set(name, (kinds.get(name) ?? 0) + 1);
  }
  return (
    <div className={styles.ortho}>
      <div className={styles.orthoLine}>
        <Button onPress={() => onOpen(0)}>Hardware</Button>
        {lists.orthoTabs.map(({ OrthoChartTabNum, TabName }) => (
          <Button key={OrthoChartTabNum} onPress={() => onOpen(OrthoChartTabNum)}>
            {TabName}
          </Button>
        ))}
      </div>
      <div className={styles.orthoLine}>
        <CheckField
          label="Show Graphics"
          checked={ortho.showsGraphics}
          onChange={(showsGraphics) => onOrtho({ ...ortho, showsGraphics })}
        />
        <CheckField
          label="Show Hidden"
          checked={ortho.showsHidden}
          onChange={(showsHidden) => onOrtho({ ...ortho, showsHidden })}
        />
        {days.length > 1 && (
          <ChoiceField
            label="Exam Date"
            labelHidden
            value={day as Day}
            onChange={(next) => onOrtho({ ...ortho, of: chart.PatNum, day: next })}
            choices={days.map((one) => ({ value: one, text: shortDate(one) }))}
          />
        )}
      </div>
      {day ? (
        <ul className={styles.orthoList} aria-label={`Hardware on ${shortDate(day)}`}>
          {[...kinds].map(([name, count]) => (
            <li key={name}>{count > 1 ? `${name} (${count})` : name}</li>
          ))}
        </ul>
      ) : (
        <p className={styles.quiet}>No hardware yet. It is entered in the ortho chart.</p>
      )}
    </div>
  );
}
