// SPDX-License-Identifier: AGPL-3.0-or-later
// What is added to a stored procedure from its window, each at once and by itself: an estimate for another plan of the family (butAddEstimate_Click), and an
// adjustment that stands on the account without a procedure (butAddExistAdj_Click, FormAdjustmentPicker). Neither waits for Save, as in the Windows app, and so
// closing the window without saving takes nothing back: only an estimate that was made here can be taken back here.
import { type ReactNode, useState } from "react";
import { ask as read } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { troubleOf } from "../../../app/problems";
import { useSaveAsking } from "../../../app/questions";
import { useRights } from "../../../app/rights";
import { type Screen, useSave } from "../../../app/saving";
import { useSure } from "../../../app/sure";
import { Button, blockedText } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { shortDate } from "../../../ui/dates";
import { CheckField } from "../../../ui/Field";
import { showMoney, toCents } from "../../../ui/money";
import { Failed, Loading } from "../../../ui/States";
import type { Lists } from "../lists";
import { dayOf } from "../rows";
import { useChartSaves } from "../saves";
import type { Values } from "./editing";
import styles from "./Procedure.module.css";

type Data = Schemas["ProcedureEditData"];
type Plan = Schemas["InsPlanToChoose"];
type Adjustment = Schemas["Adjustment"];

/** The chart, and this window, which both show what was added. */
const withWindow = (screens: readonly Screen[], ProcNum: number): Screen[] => [
  ...screens,
  { name: "getProcedureEditData", inputs: { Path: { ProcNum } } },
];

/** A list that is read for one choice, in the place of the button that opened it. */
function Choosing({
  what,
  answer: { data, error, refetch },
  children,
  onClose,
}: {
  what: string;
  answer: { data: unknown; error: unknown; refetch: () => unknown };
  children: ReactNode;
  onClose: () => void;
}) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: it belongs to the window, and is no form of its own
    <div role="group" aria-label={what} className={styles.choosing}>
      <div className={styles.head}>
        <strong>{what}</strong>
        <Button kind="subtle" onPress={onClose}>
          Cancel
        </Button>
      </div>
      {data ? children : error ? <Failed {...troubleOf(error)} onRetry={() => void refetch()} /> : <Loading />}
    </div>
  );
}

// ---- An estimate -------------------------------------------------------------------------------------------------------------------------

const estimateText = ({ SubscriberName, DateEffective, DateTerm, PatPlanCount }: Plan): string => {
  const days = [DateEffective, DateTerm].map((day) => shortDate(dayOf(day)));
  return [
    [SubscriberName?.FName, SubscriberName?.LName].filter(Boolean).join(" "),
    days.some(Boolean) && `${days[0] || "..."} to ${days[1] || "..."}`,
    `used by ${PatPlanCount}`,
  ]
    .filter(Boolean)
    .join(" · ");
};

/** What one sees of an estimate. When somebody has changed it since, it isn't taken back unseen. */
const shown = ["Status", "PlanNum", "InsSubNum", "InsEstTotal", "InsPayEst", "WriteOffEst"] as const;

export function AddEstimate({
  data: { ProcNum, PatNum, ClaimProcs },
  changes,
  why,
}: {
  data: Data;
  /** What is typed in the window and not saved: the estimate goes by it. */
  changes: Values;
  why: string | undefined;
}) {
  const [isOpen, setOpen] = useState(false);
  const [hasUnused, setUnused] = useState(false);
  /** Those that were made here, as long as the window is open. */
  const [made, setMade] = useState<readonly number[]>([]);
  const { screens, refused, done } = useChartSaves();
  const adding = useSave("createClaimProcEstimate");
  const removing = useSave("deleteClaimProc");
  const sure = useSure();
  const answer = useApi("getInsPlansToChoose", { Path: { PatNum } }, { isOn: isOpen });
  const plans = (answer.data?.data.InsSubs ?? []).filter(({ IsOfPatient }) => hasUnused || IsOfPatient);
  const mine = ClaimProcs.filter(
    ({ ClaimProcNum, Status }) => made.includes(ClaimProcNum ?? 0) && Status !== "Preauth",
  );

  const add = async ({ PlanNum, InsSubNum }: Plan) => {
    const isChanged = Object.keys(changes).length > 0;
    const saved = await adding.save(
      { Body: { ProcNum, PlanNum, InsSubNum, History: true, ...(isChanged && { Procedure: changes }) } },
      { screens: withWindow(screens(), ProcNum) },
    );
    if (!saved.ok) return refused("Add Estimate", saved.error);
    const { Created, ClaimProc } = saved.data;
    setOpen(false);
    if (Created) setMade((before) => [...before, ClaimProc.ClaimProcNum ?? 0]);
    if (Created) done("Estimate added.");
    else done("The procedure has an estimate of this plan already, and it stays as it is.", [], true);
  };
  const takeBack = async (row: (typeof ClaimProcs)[number]) => {
    const ClaimProcNum = row.ClaimProcNum ?? 0;
    const Path = { ClaimProcNum };
    try {
      const now = await sure(
        { title: "Take the new estimate back?", text: "It is deleted.", yes: "Take it back", isDanger: true },
        () => read("getClaimProc", { Path }),
        (one) => shown.every((name) => (one[name] ?? null) === (row[name] ?? null)),
      );
      if (!now) return;
      const saved = await removing.save(
        { Path, Query: { Context: "AddEstimateCancel" } },
        { etag: now.etag, screens: withWindow(screens(), ProcNum) },
      );
      if (!saved.ok) throw saved.error;
      setMade((before) => before.filter((one) => one !== ClaimProcNum));
      done("The estimate is gone again.");
    } catch (error) {
      refused("Estimate", error);
    }
  };
  return (
    <>
      {!isOpen && (
        <span className={styles.marks}>
          <Button kind="subtle" icon="add" onPress={() => setOpen(true)} {...(why && { why })}>
            Add Estimate
          </Button>
          {mine.map((row) => (
            <Button key={row.ClaimProcNum} kind="subtle" busy={removing.isSaving} onPress={() => void takeBack(row)}>
              Take the new estimate back
            </Button>
          ))}
        </span>
      )}
      {isOpen && (
        <Choosing what="Estimate for which plan" answer={answer} onClose={() => setOpen(false)}>
          {plans.length === 0 && <p className={styles.quiet}>The patient has no insurance plan.</p>}
          <ul className={styles.lines}>
            {plans.map((plan) => (
              <li key={plan.InsSubNum}>
                <div className={styles.head}>
                  <strong>{plan.CarrierName || "Insurance plan"}</strong>
                  <Button
                    busy={adding.isSaving}
                    onPress={() => void add(plan)}
                    aria={{ "aria-label": `Add an estimate of ${plan.CarrierName}` }}
                    {...(plan.IsPlanGone && { why: "The plan of this subscriber no longer exists." })}
                  >
                    Add
                  </Button>
                </div>
                <span className={styles.quiet}>{estimateText(plan)}</span>
              </li>
            ))}
          </ul>
          <CheckField
            label="Show plans of the family that the patient doesn't use"
            checked={hasUnused}
            onChange={setUnused}
          />
        </Choosing>
      )}
    </>
  );
}

// ---- An adjustment that is there ---------------------------------------------------------------------------------------------------------

const newest = (one: Adjustment, other: Adjustment) => (other.AdjDate ?? "").localeCompare(one.AdjDate ?? "");
const changers = ["adjustment.*", "paysplit.*", "payplanlink.*"];
const same = (one: number | null | undefined, other: number | null | undefined) => (one || null) === (other || null);

export function LinkAdjustment({
  data: { ProcNum, PatNum, Procedure: procedure },
  lists,
  why,
}: {
  data: Data;
  lists: Lists;
  why: string | undefined;
}) {
  const [isOpen, setOpen] = useState(false);
  const rights = useRights();
  const ask = useAsk();
  const saveAsking = useSaveAsking();
  const { screens, refused, done } = useChartSaves();
  const linking = useSave("updateAdjustment");
  // One that a payment or a payment plan holds can't be put on a procedure.
  const answer = useApi(
    "listAdjustments",
    { Query: { PatNum, Unattached: true, Limit: 1000 } },
    { isOn: isOpen, old: { types: changers, PatNum } },
  );
  const all = (answer.data?.data.Items ?? []).filter((one) => !one.ProcNum).toSorted(newest);
  const hasClinics = all.some(({ ClinicNum }) => ClinicNum);

  const link = async (one: Adjustment) => {
    const isOther = !same(one.ProvNum, procedure.ProvNum) || !same(one.ClinicNum, procedure.ClinicNum);
    const text =
      "The selected adjustment's provider and/or clinic do not match the procedure. Would you like to continue?";
    if (isOther && !(await ask({ title: "One question", text, yes: "Yes", no: "No" }))) return;
    const Path = { AdjNum: one.AdjNum ?? 0 };
    try {
      const { data: now, etag } = await read("getAdjustment", { Path });
      if (now.ProcNum || now.AdjAmt !== one.AdjAmt || !same(now.ProvNum, one.ProvNum) || now.AdjType !== one.AdjType) {
        void answer.refetch();
        done(
          "Somebody else has changed this adjustment meanwhile, so it was not linked. Please look at it again.",
          [],
          true,
        );
        return;
      }
      const { saved } = await saveAsking<"updateAdjustment">((Answers) =>
        linking.save({ Path, Body: { ProcNum, Answers } }, { etag, screens: withWindow(screens(), ProcNum) }),
      );
      if (!saved.ok) throw saved.error;
      setOpen(false);
      done("The adjustment is on this procedure now.");
    } catch (error) {
      refused("Link Existing", error);
    }
  };
  if (!isOpen)
    return (
      <Button kind="subtle" onPress={() => setOpen(true)} {...(why && { why })}>
        Link Existing
      </Button>
    );
  return (
    <Choosing what="Adjustments without a procedure" answer={answer} onClose={() => setOpen(false)}>
      {all.length === 0 && (
        <p className={styles.quiet}>None. One that belongs to a payment or a payment plan isn't among them.</p>
      )}
      <ul className={styles.lines}>
        {all.map((one) => {
          const day = dayOf(one.AdjDate) ?? undefined;
          const whyNot = blockedText(rights.missing("AdjustmentEdit", { ...(day && { day }) }));
          const name = [shortDate(dayOf(one.AdjDate)), lists.def(one.AdjType)?.ItemName].filter(Boolean).join(" ");
          return (
            <li key={one.AdjNum}>
              <div className={styles.head}>
                <span>{name}</span>
                <span className={styles.marks}>
                  <strong>{showMoney(toCents(one.AdjAmt ?? 0))}</strong>
                  <Button
                    busy={linking.isSaving}
                    onPress={() => void link(one)}
                    aria={{ "aria-label": `Link ${name}` }}
                    {...(whyNot && { why: whyNot })}
                  >
                    Link
                  </Button>
                </span>
              </div>
              <span className={styles.quiet}>
                {[
                  lists.provider(one.ProvNum)?.Abbr,
                  hasClinics && (lists.clinic(one.ClinicNum)?.Abbr ?? "no clinic"),
                  one.AdjNote,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </li>
          );
        })}
      </ul>
    </Choosing>
  );
}
