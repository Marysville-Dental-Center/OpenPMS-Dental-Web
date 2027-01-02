// SPDX-License-Identifier: AGPL-3.0-or-later
// What the pages of ERAs show of a payment that was on a claim before its ERA came (before.ts).
import { useState } from "react";
import { useInPractice } from "../../../app/clock";
import { useTell } from "../../../app/notice";
import { useRights } from "../../../app/rights";
import { type Question, useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { shortDate, useToday } from "../../../ui/dates";
import type { Column } from "../../../ui/grid/arrange";
import { showMoney } from "../../../ui/money";
import styles from "../Billing.module.css";
import type { Words } from "../lists";
import { wordsFor } from "../parts";
import { amountText } from "./amounts";
import { beforeOf, factsOf, finishedText, moreOf, openOf } from "./before";
import * as rules from "./era";
import { type EraRow, isFinalized } from "./list";

/** The amounts of the API's question, above its words. */
export function AskedBefore({ question }: { question: Question }) {
  const before = beforeOf(question);
  if (!before) return null;
  const more = moreOf(before);
  return (
    <div className={styles.stack}>
      <dl className={styles.amounts}>
        {factsOf(before).map(({ name, value }) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {more.length > 0 && (
        <ul className={styles.lines}>
          {more.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** `dayOf`: in the practice; the API gives the moment in UTC, whose day is the next one in the evening. */
const whoFinished = (
  finished: NonNullable<rules.Era["Finished"]>,
  words: Words,
  dayOf: (moment: string) => string,
): string => finishedText(finished, words.user(finished.UserNum), shortDate(dayOf(finished.DateTime)));

/** An ERA with money that is on no claim stays open until somebody says that nothing more comes. */
export function Finishing({
  era,
  claims,
  words,
  reread,
}: {
  era: rules.Era;
  claims: readonly rules.EraClaim[];
  words: Words;
  reread: () => Promise<unknown>;
}) {
  const ask = useAsk();
  const inPractice = useInPractice();
  const tell = useTell();
  const today = useToday();
  const { missing } = useRights();
  const { save, isSaving } = useSave("updateEtransNote");
  const [wrong, setWrong] = useState<string | null>(null);
  const { Finished, MayBeFinished, Etrans } = era;
  const send = async (EraFinished: boolean) => {
    const saved = await save(
      { Path: { EtransNum: Etrans.EtransNum ?? 0 }, Body: { EraFinished } },
      { etag: Etrans.ETag },
    );
    await reread();
    setWrong(saved.ok ? null : wordsFor(saved.error));
    if (saved.ok)
      tell({ kind: "done", text: EraFinished ? "The ERA is marked as finished." : "The ERA is open again." });
  };
  const finish = async () => {
    const isSure = await ask({
      title: "Mark this ERA as finished?",
      text: "Then nothing more of it is to be entered, and it leaves the open ones. No amount changes. Who marked it, and how much was missing, is kept.",
      yes: "Mark as finished",
      isCareful: true,
    });
    if (isSure) await send(true);
  };
  return (
    <>
      {wrong && (
        <Bar kind="danger" onClose={() => setWrong(null)}>
          {wrong}
        </Bar>
      )}
      {Finished && (
        <Bar kind="info">
          <div className={styles.row}>
            <span>{whoFinished(Finished, words, (moment) => inPractice(moment).day)}</span>
            <Button busy={isSaving} onPress={() => void send(false)} {...missing("InsPayCreate", { day: today })}>
              Open it again
            </Button>
          </div>
        </Bar>
      )}
      {!Finished && MayBeFinished && (
        <Bar kind="warning">
          <div className={styles.stack}>
            <span>Money of this ERA is on no claim yet. Enter it, or mark the ERA as finished.</span>
            <ul className={styles.lines}>
              {rules.withRest(claims).map((claim) => (
                <li key={claim.ClpSegmentIndex}>
                  {`${rules.nameText(claim.Patient)}: ${amountText(claim, "NotEnteredPaid") || "an amount that can't be read"}`}
                </li>
              ))}
            </ul>
            <div className={styles.row}>
              <Button busy={isSaving} onPress={() => void finish()} {...missing("InsPayCreate", { day: today })}>
                Mark as finished
              </Button>
            </div>
          </div>
        </Bar>
      )}
    </>
  );
}

/** Stands in the list only while one of its ERAs has something to say there. */
export function notEnteredColumn(
  rows: readonly EraRow[],
  words: Words,
  dayOf: (moment: string) => string,
): readonly Column<EraRow>[] {
  // It is worked out for the newest open ones only. Of the others nobody knows it before the ERA is opened, and no 0 is shown.
  const isNotKnown = (row: EraRow) => openOf(row) === null && !isFinalized(row.Status);
  if (!rows.some((row) => row.Finished || openOf(row))) return [];
  return [
    {
      id: "notEntered",
      head: "Not entered",
      width: 84,
      align: "right",
      text: (row) => {
        const open = openOf(row);
        return row.Finished ? "Finished" : isNotKnown(row) ? "?" : open ? showMoney(open) : "";
      },
      sortBy: (row) => openOf(row) ?? 0,
      hint: (row) => {
        if (row.Finished) return whoFinished(row.Finished, words, dayOf);
        if (isNotKnown(row)) return "Not worked out. Open the ERA to see it.";
        return openOf(row)
          ? "So much of this ERA is on no claim yet. Enter it, or mark the ERA as finished."
          : undefined;
      },
    },
  ];
}
