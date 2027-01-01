// SPDX-License-Identifier: AGPL-3.0-or-later
// Edit Claim Procedure on a row of an insurance payment that is being entered on another module's page, as a panel over it:
//
//     open((close) => <Inside id="claim-procedure-of-payment" ClaimNum={501} row={row} isNew onBack={...} onDelete={...} onClose={close} />)
//
// It stores nothing: it gives back what was changed, and the payment's own save has it.
import { PaymentProcedure, type PaymentProcedureProps } from "../claims/PaymentProcedure";

declare module "../../../app/Inside" {
  interface InsideInputs {
    "claim-procedure-of-payment": PaymentProcedureProps;
  }
}

export default function ClaimProcedureOfPayment(props: PaymentProcedureProps) {
  return <PaymentProcedure {...props} />;
}
