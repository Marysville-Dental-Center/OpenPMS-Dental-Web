// SPDX-License-Identifier: AGPL-3.0-or-later
// Batch Insurance: the list, or the payment that the address names (docs/pages/insurance-payments.md).
import { useAddress } from "../../../app/address";
import { Loading } from "../../../ui/States";
import { useWords } from "../lists";
import { Trouble } from "../parts";
import { OnePayment } from "../payments/OnePayment";
import { PaymentList } from "../payments/PaymentList";

export default function InsurancePayments() {
  const [{ payment, new: isNew }] = useAddress();
  const { words, error, refetch } = useWords();
  const number = Number(payment);
  if (error) return <Trouble error={error} onRetry={refetch} />;
  if (!words) return <Loading />;
  return number > 0 ? (
    <OnePayment key={number} ClaimPaymentNum={number} isNew={isNew === "1"} words={words} />
  ) : (
    <PaymentList words={words} />
  );
}
