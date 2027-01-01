// SPDX-License-Identifier: AGPL-3.0-or-later
// What the payers have said about one appointment: its predeterminations, and their history of the patient with what is over a limit
// (FormApptEdit.Predet.cs, FormApptEdit.PayerHistory.cs). Where nothing is known nothing stands there.
import { useQueryClient } from "@tanstack/react-query";
import { useInPractice } from "../../../app/clock";
import { useApi } from "../../../app/data";
import { Link } from "../../../app/Link";
import { useTell } from "../../../app/notice";
import { addressFor } from "../../../app/places";
import { wordsFor } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { shortDate, timeText } from "../../../ui/dates";
import styles from "./PayerLines.module.css";
import { ofDecisions, ofHistory, useHasHistory } from "./useMarked";
import { historyLine, historyMark, historyState, predeterminationNote } from "./words";

export interface PayerLinesProps {
  PatNum: number;
  AptNum: number;
  /** Its day; null for one that has none yet. */
  day: string | null;
  isScheduled: boolean;
  /** Its procedures that are treatment planned. */
  procedures: readonly { ProcNum: number; code: string }[];
  /** With the button Read Payer History. */
  canAsk?: boolean;
}

export function PayerLines({ PatNum, AptNum, day, isScheduled, procedures, canAsk = false }: PayerLinesProps) {
  const memory = useQueryClient();
  const tell = useTell();
  const { missing, missingAny } = useRights();
  const inPractice = useInPractice();
  const hasHistory = useHasHistory();
  const mayRead = !missingAny(["TPModule", "AppointmentsModule"]).needs;
  const decided = useApi(
    "listWorkflowPredeterminations",
    { Query: { PatNum } },
    { isOn: mayRead && procedures.length > 0, isReread: true, old: { types: ofDecisions, PatNum } },
  ).data?.data?.Items;
  const checks = { Query: { AptNum } };
  const check = useApi("listWorkflowFrequencyChecks", checks, {
    isOn: hasHistory,
    isReread: true,
    old: { types: ofHistory, PatNum },
  }).data?.data?.Items.find((one) => one.AptNum === AptNum);
  const asking = useSave("readWorkflowFrequencyCheck", {
    record: "the question to the payer",
    words: { done: "sent", again: "Ask again" },
  });
  const note = decided
    ? predeterminationNote(
        day,
        procedures.map(({ ProcNum, code }) => ({ code, state: decided.find((one) => one.ProcNum === ProcNum) })),
      )
    : [];
  const state = historyState(check, (time) => {
    const at = inPractice(time);
    return `${shortDate(at.day)}, ${timeText(at.minutes)}`;
  });
  const mark = historyMark(check);
  if (note.length === 0 && !state && !(canAsk && hasHistory)) return null;
  const ask = async () => {
    const saved = await asking.save({ Path: { AptNum }, Body: {} });
    void memory.invalidateQueries({ queryKey: ["listWorkflowFrequencyChecks", checks] });
    if (!saved.ok) tell({ kind: "danger", text: wordsFor(saved.error) });
  };
  return (
    <div className={styles.lines}>
      {note.map(({ text, isWarning }) => (
        <p key={text} className={isWarning ? styles.warning : undefined}>
          {text}
        </p>
      ))}
      {state && <p>{state}</p>}
      {mark && (
        <p className={styles.warning}>
          {historyLine(check)}
          {mark === "$" && (
            <>
              {" "}
              <Link to={addressFor("treatment-plan", "", PatNum) ?? "/"}>Treatment Plan</Link>
            </>
          )}
        </p>
      )}
      {canAsk && hasHistory && (
        <Button
          busy={asking.isSaving}
          {...missing("InsuranceVerification")}
          {...(!isScheduled && { why: "The payer's history is read only for a scheduled appointment." })}
          onPress={() => void ask()}
        >
          Read Payer History
        </Button>
      )}
    </div>
  );
}
