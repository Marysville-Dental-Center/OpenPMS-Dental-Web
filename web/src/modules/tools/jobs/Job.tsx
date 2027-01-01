// SPDX-License-Identifier: AGPL-3.0-or-later
// What the small jobs have in common: one card that says what it does, and a line that says how it ended.
import { type ReactNode, useCallback, useState } from "react";
import { troubleOf } from "../../../app/problems";
import { isInDoubt } from "../../../app/saving";
import { Bar, type BarKind } from "../../../ui/Bar";
import type { Blocked } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import styles from "../Tools.module.css";
import { ToolsFrame } from "../ToolsFrame";

export interface Ending {
  kind: BarKind;
  text: string;
}

/** `lost`: what somebody should do when nobody knows whether it was done. It is never done again by itself. */
export function endingOf(error: unknown, lost: string): Ending {
  if (isInDoubt(error)) return { kind: "warning", text: `The answer was lost, so it may have been done. ${lost}` };
  const { title, text, request } = troubleOf(error);
  return {
    kind: "danger",
    text: [`${title.replace(/\.$/, "")}.`, text, request && `Request ${request}.`].filter(Boolean).join(" "),
  };
}

export function useEnding() {
  const [ending, setEnding] = useState<Ending | null>(null);
  const clear = useCallback(() => setEnding(null), []);
  return { ending, setEnding, clear };
}

export const Ended = ({ ending, onClose }: { ending: Ending | null; onClose: () => void }) =>
  ending && (
    <Bar kind={ending.kind} onClose={onClose}>
      {ending.text}
    </Bar>
  );

/** A job that is one card. */
export function Job({
  title,
  does,
  blocked,
  ending,
  onClose,
  actions,
  children,
}: {
  title: string;
  /** In a sentence or two. */
  does: string;
  blocked: Blocked;
  ending: Ending | null;
  onClose: () => void;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <ToolsFrame title={title} blocked={blocked}>
      <Ended ending={ending} onClose={onClose} />
      <Card title="What it does">
        <div className={styles.stack}>
          <p>{does}</p>
          {children}
          {actions && <div className={styles.filters}>{actions}</div>}
        </div>
      </Card>
    </ToolsFrame>
  );
}

export const counted = (count: number, one: string, many = `${one}s`): string =>
  count === 1 ? `1 ${one}` : `${new Intl.NumberFormat("en-US").format(count)} ${many}`;
