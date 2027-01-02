// SPDX-License-Identifier: AGPL-3.0-or-later
// Edit Claim Procedure on a row of a payment that is being entered: what it needs is read, and the form gives back what was changed.
import { type RefObject, useLayoutEffect, useState } from "react";
import { ApiError } from "../../../api/client";
import { useApi } from "../../../app/data";
import { useLists } from "../../../app/lists";
import { useRights } from "../../../app/rights";
import { useToday } from "../../../ui/dates";
import { Panel } from "../../../ui/Panel";
import { Failed, Loading } from "../../../ui/States";
import { useAccountLists } from "../lists";
import { Form, type PaymentRow, title } from "./ClaimProcedurePanel";
import { wordsOf } from "./FinalizePayment";
import { type Given, madeRow, madeWindow, storedWindow } from "./payment-row";

export interface PaymentProcedureProps extends PaymentRow {
  ClaimNum: number;
  /** As the payment has it now. */
  row: Given;
  /** Says whether it is open, also when another panel takes its place. */
  isOpen?: RefObject<boolean>;
  onClose: () => void;
}

export function PaymentProcedure({ ClaimNum, row, isOpen, onClose, ...ofPayment }: PaymentProcedureProps) {
  const today = useToday();
  // In the same step in which the panel goes: a press right after it would otherwise hear that it is still open.
  useLayoutEffect(() => {
    if (!isOpen) return undefined;
    isOpen.current = true;
    return () => {
      isOpen.current = false;
    };
  }, [isOpen]);
  // What it began with stays: it is looked at beside what is typed.
  const [given] = useState(row);
  const { ClaimProcNum, ProcNum } = given;
  const isMade = ClaimProcNum === 0;
  const own = useAccountLists();
  const more = useLists("Prefs", "FeeScheds", "ProviderClinicLinks", "UserClinics", "Userods");
  const { isKnown } = useRights();
  const stored = useApi("getClaimProcEditData", { Path: { ClaimProcNum } }, { isOn: !isMade, keepsLast: true });
  const claim = useApi("getClaimEdit", { Path: { ClaimNum } }, { isOn: isMade, keepsLast: true });
  const made = claim.data && madeRow(claim.data.data, given, today);
  const beside = useApi(
    "getNewClaimProcEditData",
    {
      Query: {
        PatNum: made?.PatNum ?? 0,
        InsSubNum: made?.InsSubNum ?? 0,
        PlanNum: made?.PlanNum ?? 0,
        ClaimNum,
        ...(ProcNum > 0 && { ProcNum }),
      },
    },
    { isOn: made !== undefined, keepsLast: true },
  );
  const window = stored.data
    ? storedWindow(stored.data.data, given)
    : beside.data && made && madeWindow(beside.data.data, made);
  if (window && own.lists && more.lists && isKnown)
    return (
      <Form
        window={window}
        from="claim"
        ofPayment={ofPayment}
        lists={own.lists}
        more={more.lists}
        readAgain={() => Promise.resolve(undefined)}
        onClose={onClose}
      />
    );
  const wrong = stored.error ?? claim.error ?? beside.error;
  const error = wrong ?? own.error ?? more.error;
  const isGone = wrong instanceof ApiError && wrong.status === 404;
  return (
    <Panel title={title} onClose={onClose}>
      {error ? (
        <Failed
          title={isGone ? "This claim procedure has been deleted." : "The claim procedure cannot be shown now."}
          {...(!isGone && {
            onRetry: () => {
              own.refetch();
              more.refetch();
              void (isMade ? (made ? beside : claim) : stored).refetch();
            },
          })}
        >
          <p>{isGone ? "Someone has deleted it meanwhile." : wordsOf(error)}</p>
        </Failed>
      ) : (
        <Loading />
      )}
    </Panel>
  );
}
