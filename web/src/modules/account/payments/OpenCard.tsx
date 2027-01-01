// SPDX-License-Identifier: AGPL-3.0-or-later
// A card transaction of this payment that isn't settled. An approval that still comes is entered by the server, so until its end is known the
// payment isn't saved by hand; and until it is settled no card is charged again.
import { useState } from "react";
import { ask } from "../../../api/client";
import { Link } from "../../../app/Link";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { isOpen, type Transaction, waitsForPerson } from "../cards/charge";
import { wordsOf } from "../claims/FinalizePayment";

export function OpenCard({ one, onSettled }: { one: Transaction; onSettled: (one: Transaction) => void }) {
  const [isAsking, setAsking] = useState(false);
  const [note, setNote] = useState("");
  const look = async () => {
    if (isAsking) return;
    setAsking(true);
    setNote("");
    try {
      const { data } = await ask("getCardTransaction", { Path: { CardTransactionNum: one.CardTransactionNum } });
      if (isOpen(data)) setNote(data.State === "Approved" ? "It isn't settled yet." : "It isn't known yet.");
      else onSettled(data);
    } catch (error) {
      setNote(wordsOf(error));
    } finally {
      setAsking(false);
    }
  };
  return (
    <Bar
      kind="warning"
      actions={
        <Button busy={isAsking} onPress={() => void look()}>
          Look again
        </Button>
      }
    >
      <strong>
        {one.State === "Approved"
          ? "A card was charged for this payment."
          : "A card was used for this payment, and nobody knows yet whether it was charged."}
      </strong>{" "}
      {waitsForPerson(one) ? "Somebody has to settle it." : "If it is approved, the payment is entered by itself."}{" "}
      <Link to="/billing/card-transactions">Card Transactions</Link>
      {note && <div role="status">{note}</div>}
    </Bar>
  );
}
