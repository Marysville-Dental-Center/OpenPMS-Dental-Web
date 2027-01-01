// SPDX-License-Identifier: AGPL-3.0-or-later
// Billing: the statements that wait or were sent, and the choices with which new ones are made (docs/pages/billing.md).
import { useState } from "react";
import { useAddress } from "../../../app/address";
import { useRights } from "../../../app/rights";
import { Loading } from "../../../ui/States";
import { clinicAtFirst, useWords } from "../lists";
import { Needs, Trouble } from "../parts";
import { BillingList } from "../statements/BillingList";
import { BillingOptions } from "../statements/BillingOptions";

export default function Billing() {
  const { missing } = useRights();
  const { needs } = missing("Billing");
  const [{ view, run }] = useAddress();
  /** Of whom statements were made here last; the list shows those then (FormBillingOptions:696). */
  const [made, setMade] = useState<readonly number[] | null>(null);
  const { words, error, refetch } = useWords();
  if (needs) return <Needs title="Billing" permission={String(needs)} />;
  if (error) return <Trouble error={error} onRetry={refetch} />;
  if (!words) return <Loading />;
  if (view === "options")
    return <BillingOptions words={words} onCreated={(clinics) => setMade(clinics.length > 0 ? clinics : null)} />;
  // ControlManage:124: of the clinic one works in. At the headquarters the program looks whether any clinic has some, so all of them show.
  const own = clinicAtFirst(words, "All");
  return <BillingList words={words} clinics={run ? made : own === null ? null : [own]} />;
}
