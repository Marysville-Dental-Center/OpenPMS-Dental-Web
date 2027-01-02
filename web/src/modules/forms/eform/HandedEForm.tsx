// SPDX-License-Identifier: AGPL-3.0-or-later
// What the patient holds: the questions page by page, and Done at the end. Nothing of the practice shows, and nothing is read from here: all of it was
// given when the form was handed over.
import { type ReactNode, useState } from "react";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import type { Message } from "../fill/saves";
import { notForPatient } from "../fill/seen";
import { AskToSign } from "../fill/Unsigned";
import styles from "./EForm.module.css";
import { Faults } from "./Faults";
import { FormFields } from "./FormFields";
import type { Family } from "./family";
import { usePaging } from "./paging";
import type { Answers, Fault, Field, Page, Width } from "./rules";

const prefix = "handed-eform";
const giveBack = "Please give this back to our staff.";
const wordsFor = (message: Message): string => {
  if (message.is === "said") return message.text;
  if (message.is === "open") return "We don't know yet whether your answers were saved. Press Done once more.";
  return `Your answers could not be saved. ${giveBack}`;
};

export function HandedEForm({
  pages,
  widths,
  answers,
  faults,
  family,
  isLocked,
  isBusy,
  message,
  hasNoMedication,
  isUnseen,
  box,
  onNoMedication,
  onAnswer,
  onDone,
  unsigned,
}: {
  pages: readonly Page[];
  widths: ReadonlyMap<string, Width>;
  answers: Answers;
  /** What is missing now. It is said once somebody presses Done. */
  faults: readonly Fault[];
  family: Family | null;
  isLocked: boolean;
  isBusy: boolean;
  message: Message | null;
  hasNoMedication: boolean;
  /** Something of it isn't shown: by an answer that was given here, as it isn't handed over otherwise. */
  isUnseen: boolean;
  box: (field: Field) => ReactNode;
  onNoMedication: (isNone: boolean) => void;
  onAnswer: (key: string, answer: string) => void;
  onDone: () => void;
  /** Where the patient may sign, when nobody has signed in any of the boxes. */
  unsigned: Fault | null;
}) {
  const paging = usePaging(pages, prefix);
  const [isTold, setTold] = useState(false);
  const [isAsked, setAsked] = useState(false);
  const [wrong, setWrong] = useState<ReadonlySet<string>>(new Set());
  const isOver = message?.is === "refused" || message?.is === "look";
  const told = isTold ? faults : [];
  const done = () => {
    const [first] = faults;
    setTold(faults.length > 0);
    if (first) paging.lead(first);
    else if (wrong.size > 0) return;
    // While nobody knows whether it was saved, the very same goes again, and nothing is asked.
    else if (unsigned && message?.is !== "open") setAsked(true);
    else onDone();
  };
  if (isUnseen)
    return (
      <div role="alert">
        <Bar kind="danger">{notForPatient}</Bar>
      </div>
    );
  return (
    <div className={styles.handed}>
      <div ref={paging.place} tabIndex={-1} className={styles.about}>
        {paging.words || "Please fill in what is missing, and press Done at the end."}
      </div>
      {/* While nobody knows whether it was saved, only Done can be pressed: it sends the very same. */}
      {message?.is !== "open" && <Faults faults={told} onGo={paging.lead} />}
      {paging.page && (
        <FormFields
          page={paging.page}
          widths={widths}
          answers={answers}
          faults={new Map(told.map(({ key, text }) => [key, text]))}
          family={family}
          isLocked={isLocked || isOver || message?.is === "open"}
          isInHand
          prefix={prefix}
          box={box}
          hasNoMedication={hasNoMedication}
          onNoMedication={onNoMedication}
          onAnswer={onAnswer}
          onWrong={(key, isWrong) =>
            setWrong((before) => {
              const next = new Set(before);
              if (isWrong) next.add(key);
              else next.delete(key);
              return next;
            })
          }
        />
      )}
      <div role="status">{message && <Bar kind="danger">{wordsFor(message)}</Bar>}</div>
      <div className={styles.foot}>
        {paging.isFirst ? <span /> : <Button onPress={paging.back}>Previous page</Button>}
        {paging.isLast ? (
          <Button
            kind="primary"
            busy={isBusy}
            why={isOver ? giveBack : wrong.size > 0 ? "A date isn't right yet." : undefined}
            onPress={done}
          >
            Done
          </Button>
        ) : (
          <Button kind="primary" onPress={paging.next}>
            Next page
          </Button>
        )}
      </div>
      {isAsked && unsigned && (
        <AskToSign
          onSign={() => {
            setAsked(false);
            paging.lead(unsigned);
          }}
          onGiveBack={() => {
            setAsked(false);
            onDone();
          }}
        />
      )}
    </div>
  );
}
