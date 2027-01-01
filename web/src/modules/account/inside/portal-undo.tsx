// SPDX-License-Identifier: AGPL-3.0-or-later
// A payment that a patient made in the patient portal with X-Web is voided or given back, as a panel that the list of card transactions opens
// (PortalPaymentL.cs):
//
//     open(<Inside id="portal-undo" Kind="Void" of={payment} who="Demo, Ines" onDone={...} onClose={close} />, { name: "portal 5" })
import type { Schemas } from "../../../api/types";
import { Bar } from "../../../ui/Bar";
import { toCents } from "../../../ui/money";
import { Panel } from "../../../ui/Panel";
import { Loading } from "../../../ui/States";
import { CardEntry } from "../cards/CardEntry";
import { wordsOf } from "../claims/FinalizePayment";
import { useAccountLists } from "../lists";

interface Props {
  Kind: "Refund" | "Void";
  of: Schemas["PortalPayment"];
  who: string;
  /** It is voided or given back, or nobody waits for it any more. */
  onDone: () => void;
  onClose: () => void;
}
declare module "../../../app/Inside" {
  interface InsideInputs {
    "portal-undo": Props;
  }
}

export default function PortalUndo({ Kind, of, who, onDone, onClose }: Props) {
  const { lists, error } = useAccountLists();
  if (!lists)
    return (
      <Panel title={Kind === "Void" ? "Void" : "Return"} onClose={onClose}>
        {error ? <Bar kind="danger">{wordsOf(error)}</Bar> : <Loading />}
      </Panel>
    );
  const { PatNum, ClinicNum, Amount, PayNum, PaymentExists, TransactionID } = of;
  const original = {
    PatNum,
    ClinicNum: ClinicNum ?? 0,
    Source: "XWeb" as const,
    amount: Math.abs(toCents(Amount)),
    ...(PayNum && PaymentExists && { OriginalPayNum: PayNum }),
    OriginalTransactionID: TransactionID,
  };
  return (
    <CardEntry
      task={{ is: "undo", Kind, original }}
      PatNum={PatNum}
      ClinicNum={ClinicNum ?? 0}
      who={who}
      cards={[]}
      lists={lists}
      onApproved={onDone}
      onLeftOpen={onDone}
      onClose={onClose}
    />
  );
}
