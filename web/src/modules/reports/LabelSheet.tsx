// SPDX-License-Identifier: AGPL-3.0-or-later
// The sheet as it will be printed. A click on a label says that it is the first one still there.
import { useState } from "react";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { Icon } from "../../ui/Icon";
import styles from "./LaserLabels.module.css";
import { type Label, onSheet, sheetsOf, shortLinesOf } from "./labels";

export function LabelSheet({
  labels,
  start,
  onStart,
}: {
  labels: readonly Label[];
  start: number;
  onStart: (start: number) => void;
}) {
  const [at, setAt] = useState(0);
  const sheets = sheetsOf(labels, start);
  // With fewer labels than before the one that was looked at may be gone.
  const now = Math.min(at, Math.max(0, sheets.length - 1));
  const shown = sheets[now] ?? [];
  const count = (number: number, one: string) => `${number.toLocaleString("en-US")} ${one}${number === 1 ? "" : "s"}`;
  return (
    <Card
      title="Choose Label Start position"
      actions={
        <span className={styles.quiet}>{`${count(labels.length, "label")}, ${count(sheets.length, "sheet")}`}</span>
      }
    >
      <p className={styles.quiet}>
        Click the first label that is still on the sheet. Those with a cross stay free, because they are used already.
      </p>
      {sheets.length > 1 && (
        <div className={styles.turn}>
          <Button
            icon="left"
            iconOnly
            why={now === 0 ? "This is the first sheet." : undefined}
            onPress={() => setAt(now - 1)}
          >
            Sheet before
          </Button>
          <span>{`Sheet ${now + 1} of ${sheets.length}`}</span>
          <Button
            icon="right"
            iconOnly
            why={now === sheets.length - 1 ? "This is the last sheet." : undefined}
            onPress={() => setAt(now + 1)}
          >
            Next sheet
          </Button>
        </div>
      )}
      <ol className={styles.sheet} aria-label="The sheet">
        {Array.from({ length: onSheet }, (_, place) => {
          const label = shown[place];
          const isFree = now === 0 && place < start;
          const [name, ...lines] = label ? shortLinesOf(label) : [];
          const words = (
            <>
              {isFree && <Icon name="close" />}
              {name && <strong>{name}</strong>}
              {lines.map((line) => (
                <span key={line}>{line}</span>
              ))}
            </>
          );
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: a label is its place
            <li key={place}>
              {now === 0 ? (
                <button
                  type="button"
                  className={`${styles.label} ${isFree ? styles.free : ""}`}
                  aria-label={`Label ${place + 1}${isFree ? ", stays free" : name ? `: ${name}` : ""}`}
                  aria-pressed={place === start}
                  onClick={() => onStart(place)}
                >
                  {words}
                </button>
              ) : (
                <div className={styles.label}>{words}</div>
              )}
            </li>
          );
        })}
      </ol>
    </Card>
  );
}
