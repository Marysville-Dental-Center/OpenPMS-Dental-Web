// SPDX-License-Identifier: AGPL-3.0-or-later
// A payer's card is charged for an insurance payment, in the panel in which that payment is entered (FormClaimPayEdit:340 to :460):
//
//     <Inside id="insurer-card" amount={5000} carrier="Example Dental" day="2027-01-12" ClinicNum={0} onApproved={(note) => ...} onLeftOpen={...} onClose={...} />
//
// Nothing of the insurance payment is saved by it: what the card company answered goes into its note.

import { Bar } from "../../../ui/Bar";
import type { Day } from "../../../ui/dates";
import type { Cents } from "../../../ui/money";
import { Panel } from "../../../ui/Panel";
import { Loading } from "../../../ui/States";
import { CardEntry } from "../cards/CardEntry";
import { wordsOf } from "../claims/FinalizePayment";
import { useAccountLists } from "../lists";

interface Props {
  amount: Cents;
  carrier: string;
  day: Day;
  ClinicNum: number;
  /** In the words of the card company's answer, for the note. */
  onApproved: (note: string) => void;
  /** Nobody waits for it here any more, and nobody knows yet whether the card was charged. */
  onLeftOpen: () => void;
  onClose: () => void;
}
declare module "../../../app/Inside" {
  interface InsideInputs {
    "insurer-card": Props;
  }
}

export default function InsurerCard({ amount, carrier, day, ClinicNum, onApproved, onLeftOpen, onClose }: Props) {
  const { lists, error } = useAccountLists();
  if (!lists)
    return (
      <Panel title="Card" onClose={onClose}>
        {error ? <Bar kind="danger">{wordsOf(error)}</Bar> : <Loading />}
      </Panel>
    );
  return (
    <CardEntry
      task={{ is: "insurer", amount, carrier, day }}
      PatNum={0}
      ClinicNum={ClinicNum}
      who={carrier}
      cards={[]}
      lists={lists}
      onApproved={({ NoteText = "" }) => onApproved(NoteText)}
      onLeftOpen={onLeftOpen}
      onClose={onClose}
    />
  );
}
