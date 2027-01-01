// SPDX-License-Identifier: AGPL-3.0-or-later
// A whole family at once. Nothing of what is typed stands in the address; after the save it shows the family.
import { useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useClinicHere } from "../../../app/clinicHere";
import { useLists } from "../../../app/lists";
import { useOpenPanel } from "../../../app/panels";
import { usePatient } from "../../../app/patient";
import { addressFor } from "../../../app/places";
import { troubleOf } from "../../../app/problems";
import { PageHead } from "../../../ui/Card";
import { Failed, Loading } from "../../../ui/States";
import { AddFamily } from "../edit/AddFamily";
import { definitions, noBillingTypes } from "../edit/choices";
import styles from "../edit/Edit.module.css";
import { editListNames } from "../edit/lists";
import { NotAuthorized, useLock } from "../lock";

export default function AddFamilyPage() {
  const router = useRouter();
  const { PatNum } = usePatient();
  const { lists, error, refetch } = useLists(...editListNames, "Carriers");
  const lock = useLock("PatientEdit");
  const [saved, setSaved] = useState<{ guarantor: number; wantsComm: boolean }>();
  const openPanel = useOpenPanel();
  const worksIn = useClinicHere();
  // Not before the form is gone, or it would ask whether to leave it.
  useEffect(() => {
    if (!saved) return;
    const { guarantor: PatNum, wantsComm } = saved;
    const family = addressFor("family", "", PatNum) ?? "/";
    // A panel belongs to the page on which it opens, and the way there takes a moment.
    const stop = router.history.subscribe(({ location }) => {
      if (location.pathname !== family) return;
      stop();
      if (wantsComm) void openPanel("commlog", { PatNum });
    });
    router.history.push(family);
  }, [saved, router, openPanel]);
  // The frame asks about what isn't saved, as for every way out of a page.
  const cancel = () => router.history.push((PatNum && addressFor("family", "", PatNum)) || "/");
  const hasBillingTypes = lists && definitions(lists, "BillingTypes", 0).length > 0;
  if (lists && hasBillingTypes && worksIn !== undefined && !saved && lock === "")
    return (
      <AddFamily
        lists={lists}
        worksIn={worksIn}
        carriers={lists.Carriers}
        onCancel={cancel}
        onSaved={(guarantor, wantsComm) => setSaved({ guarantor, wantsComm })}
      />
    );
  return (
    <div className={styles.page}>
      <PageHead title="Add family" />
      {lock ? (
        <NotAuthorized lock={lock} />
      ) : lists && !hasBillingTypes ? (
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
