// SPDX-License-Identifier: AGPL-3.0-or-later
// Beside the large teeth, where the list of notes isn't in view: what was planned and done on the chosen ones.
import { useMemo } from "react";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { shortDate } from "../../ui/dates";
import { Nothing } from "../../ui/States";
import styles from "./Chart.module.css";
import type { Line } from "./rows";
import { type Numbering, showRange, type ToothId, teethOf } from "./teeth";

/** The newest first. What was deleted isn't there, nor what is for no tooth. */
export function linesOnTeeth(lines: readonly Line[], teeth: readonly ToothId[]): readonly Line[] {
  const chosen = new Set<string>(teeth);
  return lines
    .filter(({ row: { Procedure: procedure }, isGroupNote }) => {
      if (!procedure || isGroupNote || procedure.ProcStatus === "D") return false;
      return [procedure.ToothNum ?? "", ...teethOf(procedure.ToothRange ?? "")].some((tooth) => chosen.has(tooth));
    })
    .toReversed();
}

export function OnTeeth({
  lines: all,
  teeth,
  numbering,
  onOpen,
}: {
  lines: readonly Line[];
  teeth: readonly ToothId[];
  numbering: Numbering;
  onOpen: (line: Line) => void;
}) {
  const lines = useMemo(() => linesOnTeeth(all, teeth), [all, teeth]);
  const words = `${teeth.length > 1 ? "teeth" : "tooth"} ${showRange(teeth.join(","), numbering)}`;
  return (
    <Card title={teeth.length > 0 ? `On ${words}` : "On the teeth"}>
      {teeth.length === 0 ? (
        <Nothing>Select a tooth: here stands what was planned and done on it.</Nothing>
      ) : lines.length === 0 ? (
        <Nothing>{`Nothing on ${words}.`}</Nothing>
      ) : (
        <ul className={styles.onTeeth}>
          {lines.map((line) => (
            <li key={line.key} style={{ color: line.ink }}>
              <Button kind="subtle" onPress={() => onOpen(line)}>
                {[teeth.length > 1 && line.tooth, line.surfaces, line.description].filter(Boolean).join(" ")}
              </Button>
              <span>{line.status}</span>
              <span>{shortDate(line.day)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
