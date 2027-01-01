// SPDX-License-Identifier: AGPL-3.0-or-later
// What the bar at the foot of the list and the menu of a row do with the marked messages.
import { useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useRef, useState } from "react";
import { useInPractice } from "../../../app/clock";
import { readAgain } from "../../../app/data";
import { useTell } from "../../../app/notice";
import { useRights } from "../../../app/rights";
import { type Screen, useSave } from "../../../app/saving";
import { type Blocked, Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import type { MenuEntry } from "../../../ui/Menu";
import { ChangePatient } from "../email/ChangePatient";
import { asksToDelete } from "../email/message";
import { hideInOfDeleted, isOnlyHidden } from "../email/places";
import { wordsOf } from "../email/words";
import type { Box, Row } from "./question";
import { ShowInMany } from "./ShowInMany";
import { deletionOf, hideInAfter, type Outcome, oneByOne, toMark } from "./several";

interface Does extends Blocked {
  text: string;
  run: (rows: readonly Row[]) => void;
  isDanger?: boolean;
}

export function useSeveral({
  box,
  screens,
  onDone,
  onGone,
}: {
  box: Box;
  /** The list, where the answer of a save can bring it along. */
  screens: readonly Screen[];
  /** These went, and others didn't: only the others stay marked. */
  onDone: (rows: readonly Row[]) => void;
  /** These are deleted. */
  onGone: (rows: readonly Row[]) => void;
}): {
  entries: (rows: readonly Row[]) => MenuEntry[];
  buttons: (rows: readonly Row[]) => ReactNode;
  dialog: ReactNode;
} {
  const memory = useQueryClient();
  const ask = useAsk();
  const tell = useTell();
  const inPractice = useInPractice();
  const { missing, missingAny } = useRights();
  const { save: mark } = useSave("setEmailMessageRead", { record: "the mark of the e-mail" });
  const { save: move } = useSave("setEmailMessagePatient", { record: "the patient of the e-mail" });
  const { save: hide } = useSave("updateEmailMessage");
  const { save: remove } = useSave("deleteEmailMessage");
  const [step, setStep] = useState<{ at: number; of: number } | null>(null);
  const isGoing = useRef(false);
  const [asked, setAsked] = useState<{ what: "patient" | "places"; rows: readonly Row[] } | null>(null);

  /** Gives back those that went. */
  const go = async (rows: readonly Row[], one: Parameters<typeof oneByOne>[1]): Promise<Outcome | null> => {
    if (isGoing.current) return null;
    isGoing.current = true;
    const outcome = await oneByOne(rows, one, (at) => setStep({ at, of: rows.length }));
    isGoing.current = false;
    setStep(null);
    const { done, stopped } = outcome;
    if (stopped) {
      // What came with the last save didn't come.
      readAgain(memory, ...screens.map(({ name, inputs }) => [name, inputs]));
      onDone(done);
      const name = stopped.row.Subject ? `"${stopped.row.Subject}"` : "An e-mail without a subject";
      const before =
        rows.length > 1 ? `${done.length} of ${rows.length} are done. ${name} was refused: ` : "Not done. ";
      const after = rows.length > 1 ? " The others are still selected." : "";
      tell({ kind: "danger", text: `${before}${wordsOf(stopped.error)}${after}` });
    }
    return outcome;
  };
  /** Only the last one brings the list: the others would bring it as often as there are messages. */
  const withList = (isLast: boolean) => (isLast ? { screens } : {});

  const markAs = (isRead: boolean) => (rows: readonly Row[]) =>
    void go(toMark(rows, isRead), ({ EmailMessageNum }, isLast) =>
      mark({ Path: { EmailMessageNum }, Body: { Read: isRead } }, withList(isLast)),
    );
  const moveTo = async (rows: readonly Row[], PatNum: number) => {
    setAsked(null);
    const outcome = await go(rows, ({ EmailMessageNum }, isLast) =>
      move({ Path: { EmailMessageNum }, Body: { PatNum } }, withList(isLast)),
    );
    if (outcome && !outcome.stopped)
      tell({ kind: "done", text: `Email messages moved successfully: ${outcome.done.length}` });
  };
  const hideAs = (HideIn: NonNullable<ReturnType<typeof hideInAfter>> | null, row: Row, isLast: boolean) =>
    HideIn === null
      ? Promise.resolve(null)
      : hide(
          { Path: { EmailMessageNum: row.EmailMessageNum }, Body: { HideIn } },
          { etag: row.ETag, ...withList(isLast) },
        );
  const showIn = async (rows: readonly Row[], changed: Parameters<typeof hideInAfter>[1]) => {
    setAsked(null);
    const all = rows.filter((row) => hideInAfter(row, changed) !== null);
    await go(all, (row, isLast) => hideAs(hideInAfter(row, changed), row, isLast));
  };
  const drop = async (rows: readonly Row[]) => {
    if (isGoing.current || !(await ask({ ...deletionOf(rows), isDanger: rows.some((row) => !isOnlyHidden(row)) })))
      return;
    const outcome = await go(rows, (row, isLast) =>
      isOnlyHidden(row)
        ? hideAs(hideInOfDeleted(row), row, isLast)
        : remove({ Path: { EmailMessageNum: row.EmailMessageNum } }, { etag: row.ETag, ...withList(isLast) }),
    );
    if (outcome) onGone(outcome.done.filter((row) => !isOnlyHidden(row)));
  };

  const mayMark = missingAny(["EmailSend", "ChartModule"]);
  const maySend = missing("EmailSend");
  const mayDelete = (rows: readonly Row[]): Blocked => {
    if (maySend.needs || maySend.why) return maySend;
    const asking = rows.filter((row) => !isOnlyHidden(row) && asksToDelete(row));
    const all = asking.map(({ MsgDateTime }) =>
      missing("EmailMessageDelete", { day: MsgDateTime ? inPractice(MsgDateTime).day : undefined }),
    );
    return all.find(({ needs, why }) => needs || why) ?? {};
  };
  const does = (rows: readonly Row[]): readonly Does[] => [
    ...(box === "Inbox"
      ? [
          { text: "Mark Read", run: markAs(true), ...mayMark },
          { text: "Mark Unread", run: markAs(false), ...mayMark },
        ]
      : []),
    { text: "Change Patient", run: () => setAsked({ what: "patient", rows }), ...maySend },
    { text: "Show in", run: () => setAsked({ what: "places", rows }), ...maySend },
    { text: "Delete", run: (all) => void drop(all), isDanger: true, ...mayDelete(rows) },
  ];

  const first = asked?.rows[0]?.PatNum ?? null;
  return {
    entries: (rows) =>
      does(rows).map(({ run, ...entry }) => ({
        ...entry,
        ...(step && { why: "Others are still on their way." }),
        onSelect: () => run(rows),
      })),
    buttons: (rows) => (
      <>
        {does(rows).map(({ text, run, isDanger, ...blocked }) => (
          <Button
            key={text}
            kind={isDanger ? "danger" : "plain"}
            {...blocked}
            busy={step !== null}
            onPress={() => run(rows)}
          >
            {text}
          </Button>
        ))}
        {step && <span role="status">{`${step.at} of ${step.of}`}</span>}
      </>
    ),
    dialog:
      asked?.what === "patient" ? (
        <ChangePatient
          count={asked.rows.length}
          value={asked.rows.every((row) => (row.PatNum || null) === first) ? first || null : null}
          onDone={(PatNum) => void moveTo(asked.rows, PatNum)}
          onClose={() => setAsked(null)}
        />
      ) : asked ? (
        <ShowInMany
          rows={asked.rows}
          onDone={(changed) => void showIn(asked.rows, changed)}
          onClose={() => setAsked(null)}
        />
      ) : null,
  };
}
