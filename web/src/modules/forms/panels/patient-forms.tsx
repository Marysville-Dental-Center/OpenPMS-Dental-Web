// SPDX-License-Identifier: AGPL-3.0-or-later
// Leads other pages to a new consent form: as FormSheetProcSelect and SheetUtilL of the Windows app it asks for the procedures or the
// appointment that the form wants, and goes on at once when nothing lacks.
import { useRouter } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLists } from "../../../app/lists";
import type { PanelProps } from "../../../app/panels";
import { troubleOf } from "../../../app/problems";
import { Panel } from "../../../ui/Panel";
import { Failed, Loading, Nothing } from "../../../ui/States";
import { Asked, type Choices, choiceOf, missingIn, noRecords, type Records, readRecords } from "../Asked";
import { type Choice, consentLayout, layoutLists, newSheetAddress } from "../layouts";

export default function NewConsent({ inputs, onClose }: PanelProps<"patient-forms">) {
  const { PatNum, SheetDefNum } = inputs;
  const { history } = useRouter();
  const { lists, error, refetch } = useLists(...layoutLists, "ProcedureCodes");
  const layout = useMemo(() => lists && consentLayout(lists, SheetDefNum), [lists, SheetDefNum]);
  const [choice, setChoice] = useState<Choice>({
    ...(inputs.ProcNums?.length && { ProcNums: inputs.ProcNums }),
    ...(inputs.TreatmentPlanProcNums?.length && { TreatmentPlanProcNums: inputs.TreatmentPlanProcNums }),
  });
  const [read, setRead] = useState<{ records?: Records; error?: unknown }>({});
  const [attempt, setAttempt] = useState(0);
  // Most forms ask for nothing, and then nothing is read either.
  const asks = layout !== undefined && ((layout.asksProcedures && !choice.ProcNums) || layout.namesAppointment);
  const records = asks ? read.records : noRecords;
  // biome-ignore lint/correctness/useExhaustiveDependencies: another attempt reads again
  useEffect(() => {
    if (!asks || read.records) return;
    let isStill = true;
    readRecords(PatNum).then(
      (records) => isStill && setRead({ records }),
      (error: unknown) => isStill && setRead({ error }),
    );
    return () => {
      isStill = false;
    };
  }, [asks, read.records, PatNum, attempt]);

  const choices: Choices = new Map(layout ? [[layout.key, choice]] : []);
  const missing = layout && records && missingIn([layout], choices, records);
  const address =
    layout && records && !missing ? newSheetAddress(layout, PatNum, choiceOf(layout, choices, records)) : null;
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!address) return;
    history.push(address);
    close.current();
  }, [address, history]);

  if (missing && lists)
    return (
      <Asked
        key={missing.what}
        {...missing}
        {...{ records, lists, onClose }}
        onTake={(next) => setChoice({ ...choice, ...next })}
      />
    );
  const trouble = error ?? read.error;
  const { title, text, request } = trouble ? troubleOf(trouble) : {};
  const again = () => {
    if (error) refetch();
    setRead({});
    setAttempt(attempt + 1);
  };
  return (
    <Panel title="Consent" about={layout?.name} onClose={onClose}>
      {trouble ? (
        <Failed title={title ?? ""} request={request} onRetry={again}>
          <p>{text}</p>
        </Failed>
      ) : lists && !layout ? (
        <Nothing>The practice doesn't have this form any more.</Nothing>
      ) : (
        <Loading />
      )}
    </Panel>
  );
}
