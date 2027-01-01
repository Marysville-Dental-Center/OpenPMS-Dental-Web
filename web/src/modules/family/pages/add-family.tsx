// SPDX-License-Identifier: AGPL-3.0-or-later
// A whole family at once. Nothing of what is typed stands in the address; after the save it shows the family.
import { useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useLists } from "../../../app/lists";
import { usePatient } from "../../../app/patient";
import { addressFor } from "../../../app/places";
import { troubleOf } from "../../../app/problems";
import { PageHead } from "../../../ui/Card";
import { Failed, Loading } from "../../../ui/States";
import { AddFamily } from "../edit/AddFamily";
import { definitions, noBillingTypes } from "../edit/choices";
import styles from "../edit/Edit.module.css";
import { editListNames } from "../edit/lists";

export default function AddFamilyPage() {
  const router = useRouter();
  const { PatNum } = usePatient();
  const { lists, error, refetch } = useLists(...editListNames, "Carriers");
  const [guarantor, setGuarantor] = useState<number>();
  // Not before the form is gone, or it would ask whether to leave it.
  useEffect(() => {
    if (guarantor) router.history.push(addressFor("family", "", guarantor) ?? "/");
  }, [guarantor, router]);
  // The frame asks about what isn't saved, as for every way out of a page.
  const cancel = () => router.history.push((PatNum && addressFor("family", "", PatNum)) || "/");
  const hasBillingTypes = lists && definitions(lists, "BillingTypes", 0).length > 0;
  if (lists && hasBillingTypes && !guarantor)
    return <AddFamily lists={lists} carriers={lists.Carriers} onCancel={cancel} onSaved={setGuarantor} />;
  return (
    <div className={styles.page}>
      <PageHead title="Add family" />
      {lists && !hasBillingTypes ? (
        <Failed title="No family can be added now.">
          <p>{noBillingTypes}</p>
        </Failed>
      ) : error ? (
        <Failed title="No family can be added now." onRetry={refetch}>
          <p>{troubleOf(error).title}</p>
        </Failed>
      ) : (
        <Loading />
      )}
    </div>
  );
}
