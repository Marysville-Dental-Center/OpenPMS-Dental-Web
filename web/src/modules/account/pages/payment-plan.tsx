// SPDX-License-Identifier: AGPL-3.0-or-later
// A payment plan (docs/pages/payment-plan.md): /payment-plans/{PayPlanNum}, and /payment-plans/new?patient={PatNum} for one that isn't there yet.
import { type ReactNode, useEffect, useState } from "react";
import { ApiError } from "../../../api/client";
import { useAddress } from "../../../app/address";
import type { PageProps } from "../../../app/built";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { isSameVersion } from "../../../app/version";
import { useWhose } from "../../../app/whose";
import { PageHead } from "../../../ui/Card";
import { Empty, Failed, Loading, Locked } from "../../../ui/States";
import type { Lists } from "../lists";
import styles from "../payments/Payment.module.css";
import { PlanForm } from "../plans/PlanForm";
import { type PlanWindow, usePlanWindow, type Which } from "../plans/usePlanWindow";

export default function PaymentPlan({ number, page }: PageProps) {
  const [{ patient }] = useAddress();
  const PatNum = Number(patient) || 0;
  if (number) return <One key={number} which={{ PayPlanNum: number }} />;
  if (page === "new" && PatNum) return <One key={`new ${PatNum}`} which={{ PatNum }} />;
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

function One({ which }: { which: Which }) {
  const { missing, isKnown } = useRights();
  const isNew = "PatNum" in which;
  const blocked = isNew ? missing("PayPlanEdit") : {};
  const isBlocked = Boolean(blocked.needs || blocked.why);
  const { lists, window, error, again } = usePlanWindow(which, isKnown && !isBlocked);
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
  if (window && lists) return <Kept window={window} lists={lists} />;
  const trouble = error ? troubleOf(error) : null;
  return (
    <Plain>
      {trouble ? (
        <Failed title="The payment plan cannot be shown now." request={trouble.request} onRetry={again}>
          <p>{[trouble.title, trouble.text].filter(Boolean).join(". ")}</p>
        </Failed>
      ) : (
        <Loading />
      )}
    </Plain>
  );
}

/** What is typed stays while the plan is read again. A newer one takes its place only where nothing was typed, or when somebody wants it. */
function Kept({ window, lists }: { window: PlanWindow; lists: Lists }) {
  const [begun, setBegun] = useState(window);
  const [isChanged, setChanged] = useState(false);
  const isNewer = Boolean(window.WholeETag) && !isSameVersion(window.WholeETag, begun.WholeETag);
  useEffect(() => {
    if (isNewer && !isChanged) setBegun(window);
  }, [isNewer, isChanged, window]);
  return (
    <PlanForm
      key={begun.WholeETag ?? "new"}
      begun={begun}
      window={window}
      lists={lists}
      isNewer={isNewer && isChanged}
      onShowNewer={() => setBegun(window)}
      onChanged={setChanged}
    />
  );
}
