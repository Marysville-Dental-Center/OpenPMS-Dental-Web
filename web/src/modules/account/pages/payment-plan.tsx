// SPDX-License-Identifier: AGPL-3.0-or-later
// A payment plan (docs/pages/payment-plan.md): /payment-plans/{PayPlanNum}, and /payment-plans/new?patient={PatNum} for one that isn't there yet; with
// &kind=insurance for what an insurance is expected to pay.
import { type ReactNode, useEffect, useState } from "react";
import { ApiError } from "../../../api/client";
import { useAddress } from "../../../app/address";
import type { PageProps } from "../../../app/built";
import { useApi } from "../../../app/data";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { isSameVersion } from "../../../app/version";
import { useWhose } from "../../../app/whose";
import { PageHead } from "../../../ui/Card";
import type { Cents } from "../../../ui/money";
import { Empty, Failed, Loading, Locked } from "../../../ui/States";
import type { Lists } from "../lists";
import styles from "../payments/Payment.module.css";
import { FixedPlanForm } from "../plans/FixedPlanForm";
import { PlanForm } from "../plans/PlanForm";
import { type PlanWindow, usePlanWindow, type Which } from "../plans/usePlanWindow";
import { cents } from "../words";

export default function PaymentPlan({ number, page }: PageProps) {
  const [{ patient, kind }] = useAddress();
  const PatNum = Number(patient) || 0;
  if (number) return <One key={number} which={{ PayPlanNum: number }} />;
  const isInsurance = kind === "insurance";
  if (page === "new" && PatNum)
    return <One key={`new ${kind} ${PatNum}`} which={{ PatNum }} isInsurance={isInsurance} />;
  return (
    <Plain>
      <Empty title="No payment plan">A payment plan opens from the account of a patient.</Empty>
    </Plain>
  );
}

const Plain = ({ children }: { children: ReactNode }) => (
  <div className={styles.page}>
    <PageHead title="Payment Plan" />
    {children}
  </div>
);

function One({ which, isInsurance = false }: { which: Which; isInsurance?: boolean }) {
  const { missing, isKnown } = useRights();
  const isNew = "PatNum" in which;
  const blocked = isNew ? missing("PayPlanEdit") : {};
  const isBlocked = Boolean(blocked.needs || blocked.why);
  const { lists, window, error: notRead, again } = usePlanWindow(which, isKnown && !isBlocked);
  // A new insurance plan begins with what the patient owes.
  const asksOwed = isNew && isInsurance;
  const patient = useApi(
    "getPatient",
    { Path: { PatNum: isNew ? which.PatNum : 0 } },
    { isOn: asksOwed && isKnown && !isBlocked },
  );
  const owed = asksOwed ? patient.data && cents(patient.data.data.EstBalance) : 0;
  const error = notRead ?? patient.error;
  useWhose(isNew ? which.PatNum : window?.PatNum, "account");
  if (isBlocked)
    return (
      <Plain>
        <Locked {...blocked} />
      </Plain>
    );
  if (error instanceof ApiError && error.status === 404 && error.code !== "operation_not_allowed")
    return (
      <Plain>
        <Empty title={isNew ? "No such patient" : "This payment plan has been deleted by another user."} />
      </Plain>
    );
  if (window && lists && owed !== undefined)
    return <Kept window={isInsurance ? { ...window, Type: "Insurance" } : window} owed={owed} lists={lists} />;
  const trouble = error ? troubleOf(error) : null;
  return (
    <Plain>
      {trouble ? (
        <Failed
          title="The payment plan cannot be shown now."
          request={trouble.request}
          onRetry={() => {
            again();
            if (patient.error) void patient.refetch();
          }}
        >
          <p>{[trouble.title, trouble.text].filter(Boolean).join(". ")}</p>
        </Failed>
      ) : (
        <Loading />
      )}
    </Plain>
  );
}

/** What is typed stays while the plan is read again. A newer one takes its place only where nothing was typed, or when somebody wants it. */
function Kept({ window, owed, lists }: { window: PlanWindow; owed: Cents; lists: Lists }) {
  const [begun, setBegun] = useState(window);
  const [isChanged, setChanged] = useState(false);
  const isNewer = Boolean(window.WholeETag) && !isSameVersion(window.WholeETag, begun.WholeETag);
  useEffect(() => {
    if (isNewer && !isChanged) setBegun(window);
  }, [isNewer, isChanged, window]);
  const key = begun.WholeETag ?? "new";
  const given = {
    begun,
    lists,
    isNewer: isNewer && isChanged,
    onShowNewer: () => setBegun(window),
    onChanged: setChanged,
  };
  return begun.Type === "Insurance" || begun.Type === "Patient" ? (
    <FixedPlanForm key={key} {...given} owed={owed} />
  ) : (
    <PlanForm key={key} {...given} window={window} />
  );
}
