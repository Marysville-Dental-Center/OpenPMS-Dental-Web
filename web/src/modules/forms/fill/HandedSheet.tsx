// SPDX-License-Identifier: AGPL-3.0-or-later
// What the patient holds: the sheet on its paper, and Done. Nobody of the staff reads what it says, so it says only what the patient can do.
import type { ReactNode } from "react";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import type { Opened } from "./draft";
import styles from "./Fill.module.css";
import type { Field, Paper } from "./paper";
import { SheetPaper } from "./SheetPaper";
import type { Message } from "./saves";

/** Before the names of its fields, as the staff's page below has the same ones. */
export const handedPrefix = "handed";

const giveBack = "Please give this back to our staff.";
const wordsFor = (message: Message): string => {
  if (message.is === "said") return message.text;
  if (message.is === "open") return "We don't know yet whether your answers were saved. Press Done once more.";
  return `Your answers could not be saved. ${giveBack}`;
};

export function HandedSheet({
  opened,
  fields,
  paper,
  isLocked,
  isBusy,
  message,
  box,
  onChange,
  onDone,
}: {
  opened: Opened;
  fields: readonly Field[];
  paper: Paper;
  isLocked: boolean;
  isBusy: boolean;
  message: Message | null;
  box: (field: Field) => ReactNode;
  onChange: (fields: readonly Field[]) => void;
  onDone: () => void;
}) {
  const isOver = message?.is === "refused" || message?.is === "look";
  return (
    <div className={styles.handed}>
      <p className={styles.words}>Please fill in what is missing, and press Done at the end.</p>
      <SheetPaper
        opened={opened}
        fields={fields}
        paper={paper}
        isLocked={isLocked || isOver}
        areTextsOpen={false}
        tool="type"
        prefix={handedPrefix}
        box={box}
        onChange={onChange}
        onText={() => {}}
        onPrompt={() => {}}
      />
      <div className={styles.foot} data-foot="">
        <div role="status">
          {message && (
            <Bar kind={message.is === "said" && message.kind === "info" ? "info" : "danger"}>{wordsFor(message)}</Bar>
          )}
        </div>
        <Button kind="primary" busy={isBusy} why={isOver ? giveBack : undefined} onPress={onDone}>
          Done
        </Button>
      </div>
    </div>
  );
}
