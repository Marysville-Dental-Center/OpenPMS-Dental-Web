// SPDX-License-Identifier: AGPL-3.0-or-later
// Billing: the statements that wait or were sent, and the choices with which new ones are made (docs/pages/billing.md).
import { useAddress } from "../../../app/address";
import { useRights } from "../../../app/rights";
import { Loading } from "../../../ui/States";
import { useWords } from "../lists";
import { Needs, Trouble } from "../parts";
import { BillingList } from "../statements/BillingList";
import { BillingOptions } from "../statements/BillingOptions";

export default function Billing() {
  const { missing } = useRights();
  const { needs } = missing("Billing");
  const [{ view }] = useAddress();
  const { words, error, refetch } = useWords();
  if (needs) return <Needs title="Billing" permission={String(needs)} />;
  if (error) return <Trouble error={error} onRetry={refetch} />;
  if (!words) return <Loading />;
  return view === "options" ? <BillingOptions words={words} /> : <BillingList words={words} />;
}
