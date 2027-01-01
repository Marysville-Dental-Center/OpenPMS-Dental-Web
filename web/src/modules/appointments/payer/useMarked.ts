// SPDX-License-Identifier: AGPL-3.0-or-later
// The marks of preauthorizations and of the payers' history for the days of the book. They are read beside it, and the book doesn't wait for
// them: what can't be read has no mark, as in the Windows app.
import { useMemo } from "react";
import type { Schemas } from "../../../api/types";
import { useApi, useApis } from "../../../app/data";
import { useLists } from "../../../app/lists";
import { hasFeature } from "../../../app/picking/server";
import { useRights } from "../../../app/rights";
import type { Appointment, BookLists, Period } from "../book/answers";
import type { View } from "../book/view";
import { colorOf, historyLine, historyMark, type Need, preAuthOf } from "./words";

const none: readonly never[] = [];
const both = ["TPModule", "AppointmentsModule"] as const;
export const ofDecisions = ["workflow.predetermination.*", "claim.*", "claimproc.*", "procedure.*", "treatplan.*"];
export const ofHistory = ["workflow.frequencycheck.*", "appointment.*", "claimproc.*"];

/** Whether this server reads what the payers have on record, and this person may see it. */
export function useHasHistory(): boolean {
  const features = useApi("getCapabilities", {}).data?.data?.Parts ?? [];
  const { missing } = useRights();
  // The API is content with one of them. The program wants both, as the line leads to the Treatment Plan.
  return both.every((one) => !missing(one).needs) && hasFeature(features, "/workflow/jobs", "PayerHistory");
}

/** The same answer, with its marks on the appointments that have any. */
export function useMarked(
  period: Period | undefined,
  view: View | null,
  lists: BookLists | undefined,
): Period | undefined {
  const { missingAny } = useRights();
  const hasHistory = useHasHistory();
  const onCard = useLists("DisplayFields").lists?.DisplayFields.some(
    (one) => one.Category === "AppointmentBubble" && one.InternalName === "PreAuthFlag",
  );
  const showsPreAuth = Boolean(onCard || view?.facts.some((one) => one.name === "PreAuthFlag"));
  const appointments = (period?.Appointments ?? none) as readonly Appointment[];
  const wanted = useMemo(
    // A server of an earlier version doesn't have them.
    () => (showsPreAuth ? appointments.filter((one) => (one.PreAuths ?? none).length > 0) : none),
    [appointments, showsPreAuth],
  );
  const mayDecide = !missingAny(both).needs;
  const patients = useMemo(
    () => (mayDecide ? [...new Set(wanted.map((one) => one.PatNum ?? 0))].toSorted((one, other) => one - other) : none),
    [wanted, mayDecide],
  );
  const inputs = useMemo(() => patients.map((PatNum) => ({ Query: { PatNum } })), [patients]);
  const decisions = useApis("listWorkflowPredeterminations", inputs, { old: { types: ofDecisions } });
  const checks = useApi(
    "listWorkflowFrequencyChecks",
    { Query: { DateFrom: period?.DateFrom ?? "", DateTo: period?.DateTo ?? "", Limit: 1000 } },
    { isOn: hasHistory && period !== undefined, old: { types: ofHistory } },
  ).data?.data?.Items;
  return useMemo(() => {
    if (!period) return period;
    const states = new Map(
      patients.flatMap((PatNum, at) => {
        const own = decisions[at]?.Items;
        return own
          ? [[PatNum, new Map(own.map((one): [number, Schemas["WorkflowPredetermination"]] => [one.ProcNum, one]))]]
          : [];
      }) as [number, ReadonlyMap<number, Schemas["WorkflowPredetermination"]>][],
    );
    const checkOf = new Map((checks ?? none).map((one) => [one.AptNum, one]));
    const needing = new Set(wanted);
    const colors = (number: number) => lists?.Carriers.find((one) => one.CarrierNum === number)?.ApptTextBackColor ?? 0;
    const marked = appointments.map((one): Appointment => {
      const needs: readonly Need[] = needing.has(one) ? one.PreAuths : none;
      const check = checkOf.get(one.AptNum);
      const preAuth = preAuthOf(needs, states.get(one.PatNum ?? 0));
      const history = historyMark(check);
      if (!preAuth.preAuth && !history) return one;
      return { ...one, mark: { ...preAuth, color: colorOf(needs, colors), history, historyLine: historyLine(check) } };
    });
    return { ...period, Appointments: marked };
  }, [period, appointments, wanted, patients, decisions, checks, lists]);
}
