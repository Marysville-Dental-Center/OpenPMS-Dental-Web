// SPDX-License-Identifier: AGPL-3.0-or-later
// A payment with its splits (docs/pages/payment.md): /payments/{PayNum}, and /payments/new?patient={PatNum} for one that isn't there yet.
import { useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useEffect, useState } from "react";
import { ApiError } from "../../../api/client";
import { useAddress } from "../../../app/address";
import type { PageProps } from "../../../app/built";
import { useClinicHere } from "../../../app/clinicHere";
import { paymentClinicOf } from "../../../app/paymentClinic";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { isSameVersion } from "../../../app/version";
import { useWhose } from "../../../app/whose";
import { PageHead } from "../../../ui/Card";
import { useToday } from "../../../ui/dates";
import { Empty, Failed, Loading, Locked } from "../../../ui/States";
import type { Lists } from "../lists";
import styles from "../payments/Payment.module.css";
import { PaymentForm } from "../payments/PaymentForm";
import { chosenFor } from "../payments/saves";
import { type PaymentWindow, usePaymentWindow, type Which } from "../payments/usePaymentWindow";

export default function Payment({ number, page }: PageProps) {
  const [{ patient, allocate }] = useAddress();
  const PatNum = Number(patient) || 0;
  if (number) return <One key={number} which={{ PayNum: number }} />;
  if (page === "new" && PatNum) {
    const isTransfer = allocate !== undefined;
    return <One key={`${PatNum} ${isTransfer}`} which={{ PatNum, isTransfer }} />;
  }
  return (
    <Plain>
      <Empty title="No payment">A payment opens from the account of a patient.</Empty>
    </Plain>
  );
}

const Plain = ({ children }: { children: ReactNode }) => (
  <div className={styles.page}>
    <PageHead title="Payment" />
    {children}
  </div>
);

function One({ which }: { which: Which }) {
  const { missing, isKnown } = useRights();
  const today = useToday();
  const isNew = "PatNum" in which;
  const blocked = isNew ? missing("PaymentCreate", { day: today }) : {};
  const isBlocked = Boolean(blocked.needs || blocked.why);
  const { lists, window, error, again, isSuper, setSuper } = usePaymentWindow(which, isKnown && !isBlocked);
  const here = useClinicHere();
  const clinicOf = (patient: { ClinicNum?: number | null }) =>
    lists && paymentClinicOf({ Prefs: lists.all("Prefs") }, here, patient);
  // To which clinic a new payment goes isn't guessed: it waits until it is known where one works. A form that is there stays, whatever is read anew.
  const [isPlaced, setPlaced] = useState(!isNew);
  if (!isPlaced && clinicOf({}) !== undefined) setPlaced(true);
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
        <Empty title={isNew ? "No such patient" : "The payment has been deleted."} />
      </Plain>
    );
  if (window && lists && isPlaced)
    return (
      <Kept
        window={window}
        lists={lists}
        clinicOf={clinicOf}
        isAllocating={isNew && which.isTransfer}
        isSuper={isSuper}
        onSuper={setSuper}
      />
    );
  const trouble = error ? troubleOf(error) : null;
  return (
    <Plain>
      {trouble ? (
        <Failed title="The payment cannot be shown now." request={trouble.request} onRetry={again}>
          <p>{[trouble.title, trouble.text].filter(Boolean).join(". ")}</p>
        </Failed>
      ) : window && lists ? (
        <Empty title="Your clinic isn't known yet">
          The clinic that you work in isn't known yet, and a new payment goes by it. It is chosen in the header.
        </Empty>
      ) : (
        <Loading />
      )}
    </Plain>
  );
}

/** What is typed stays while the payment is read again. A newer one takes its place only where nothing was typed, or when somebody wants it. */
function Kept({
  window,
  lists,
  ...rest
}: {
  window: PaymentWindow;
  lists: Lists;
  clinicOf: (patient: { ClinicNum?: number | null }) => number | undefined;
  isAllocating: boolean;
  isSuper: boolean;
  onSuper: (is: boolean) => void;
}) {
  const memory = useQueryClient();
  const [{ refund }] = useAddress();
  const [begun, setBegun] = useState(window);
  const [isChanged, setChanged] = useState(false);
  const isNewer = Boolean(window.WholeETag) && !isSameVersion(window.WholeETag, begun.WholeETag);
  useEffect(() => {
    if (isNewer && !isChanged) setBegun(window);
  }, [isNewer, isChanged, window]);
  return (
    <PaymentForm
      key={begun.WholeETag ?? "new"}
      begun={begun}
      window={window}
      lists={lists}
      first={chosenFor(memory, window.PatNum)}
      isNewer={isNewer && isChanged}
      onShowNewer={() => setBegun(window)}
      onChanged={setChanged}
      wantsRefund={refund !== undefined}
      {...rest}
    />
  );
}
