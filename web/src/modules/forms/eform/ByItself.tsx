// SPDX-License-Identifier: AGPL-3.0-or-later
// Asks the API to take over what goes into the chart by itself, once, in the name of who is signed in, and says what came of it. Nothing of it is
// worked out here (docs/pages/eform-fill.md).
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ApiError, currentSession, onSession } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { troubleOf } from "../../../app/problems";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { wentWrong } from "../fill/saves";
import { listOf } from "../reading";
import styles from "./EForm.module.css";
import { nameOf } from "./rules";
import { type ByItself as Done, fieldName, waitWords, wentIn } from "./waits";

type State =
  | { is: "asking" }
  /** Somebody else has asked meanwhile, or the form isn't finished after all. */
  | { is: "nothing" }
  | { is: "done"; done: Done }
  /** Nobody knows whether it was done. The same once more finds out, and it is done only once. */
  | { is: "open" }
  | { is: "refused"; text: string };

const body = (EFormNum: number) => ({ Source: "EFormAuto", EFormNum, FromForm: true }) as Schemas["PatientFormImport"];
/** What an answer lacks is empty. */
const doneOf = (answer: object): Done => ({
  ...{ Filled: [], Added: [], Waits: [], IsImported: false, IsRepeated: false },
  ...answer,
});

export function ByItself({
  PatNum,
  EFormNum,
  Description,
  onImport,
  onClose,
}: {
  PatNum: number;
  EFormNum: number;
  Description: string;
  /** To the import window of this form. */
  onImport: () => void;
  onClose: () => void;
}) {
  const { save, isSaving } = useSave("importPatientForm", { hasOwnRule: true });
  const [state, setState] = useState<State>({ is: "asking" });
  const wasLost = useRef(false);
  const ask = useCallback(async () => {
    const answer = await save({ Path: { PatNum }, Body: body(EFormNum) }, { screens: [listOf(PatNum)] });
    if (answer.ok) return setState({ is: "done", done: doneOf(answer.data) });
    const { error } = answer;
    if (error instanceof ApiError && ["import_not_due", "form_unfinished"].includes(error.code))
      return setState({ is: "nothing" });
    // It is done only once, whoever asks: so also what nobody can answer any more is simply asked again.
    const isOpen = wentWrong(error, wasLost.current) !== "refused";
    wasLost.current = isOpen;
    if (isOpen) return setState({ is: "open" });
    const { title, text } = troubleOf(error);
    return setState({ is: "refused", text: [title, text].filter(Boolean).join(". ") });
  }, [save, PatNum, EFormNum]);
  // After a patient has given a form in, the page is there before anybody has signed in again: then it waits for who does.
  const now = useSyncExternalStore(onSession, currentSession);
  const isOfStaff = now !== null && !now.InHand;
  const hasBegun = useRef(false);
  useEffect(() => {
    if (hasBegun.current || !isOfStaff) return;
    hasBegun.current = true;
    void ask();
  }, [ask, isOfStaff]);

  const waits = state.is === "done" ? state.done.Waits : [];
  // What the form calls a question, where the answer names none.
  const isAsked = waits.some(
    ({ Name, EFormFieldNum, Reason }) => !Name?.trim() && EFormFieldNum && Reason !== "by_hand",
  );
  const form = useApi("getEFormWhole", { Path: { EFormNum } }, { isOn: isAsked });
  const fields = form.data?.data.Fields ?? [];
  const words = waitWords(waits, (number) => {
    const field = fields.find((one) => one.EFormFieldNum === number);
    return field
      ? fieldName(
          field.DbLink,
          nameOf({ FieldType: field.FieldType ?? "TextField", ValueLabel: field.ValueLabel ?? "" }),
        )
      : "An answer";
  });

  if (state.is === "asking" || state.is === "nothing") return null;
  const about = Description || "eForm";
  if (state.is === "open")
    return (
      <Bar
        kind="warning"
        actions={
          <Button busy={isSaving} onPress={() => void ask()}>
            Retry
          </Button>
        }
      >
        {`${about}: the server hasn't answered whether its answers went into the chart. Retry finds out: it is done only once.`}
      </Bar>
    );
  if (state.is === "refused")
    return (
      <Bar kind="warning" actions={<Button onPress={onImport}>Import</Button>} onClose={onClose}>
        {`${about}: nothing went into the chart by itself. ${state.text}`}
      </Bar>
    );
  const { toCompare, lacking, others, byHand } = words;
  return (
    <Bar
      kind={waits.length > 0 ? "warning" : "done"}
      onClose={onClose}
      {...(waits.length > 0 && { actions: <Button onPress={onImport}>Import</Button> })}
    >
      <div className={styles.stack}>
        <span>{`${about}. ${wentIn(state.done)}`}</span>
        {lacking.length > 0 && (
          <strong>
            {`The chart has ${lacking.join(", ")}, and the patient's list on the form doesn't. Ask the patient. Nothing of it was changed.`}
          </strong>
        )}
        {toCompare && <span>{toCompare}</span>}
        {others.length > 0 && (
          <div>
            These answers wait for you:
            <ul className={styles.faults}>
              {others.map((one) => (
                <li key={one}>{one}</li>
              ))}
            </ul>
          </div>
        )}
        {byHand && <span>{byHand}</span>}
      </div>
    </Bar>
  );
}
