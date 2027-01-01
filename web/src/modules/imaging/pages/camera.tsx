// SPDX-License-Identifier: AGPL-3.0-or-later
// Taking photos with the camera of this tablet, phone or computer (docs/pages/camera.md): the same views as last time, or a first set.
import { useMemo, useState } from "react";
import type { Schemas } from "../../../api/types";
import { useAddress } from "../../../app/address";
import type { PageProps } from "../../../app/built";
import { useLists } from "../../../app/lists";
import { NotRead } from "../../../app/NotRead";
import { usePatient, usePatients } from "../../../app/patient";
import { useRights } from "../../../app/rights";
import { PageHead } from "../../../ui/Card";
import { Empty, Loading, Locked } from "../../../ui/States";
import styles from "../camera/Camera.module.css";
import { Series } from "../camera/Series";
import { viewsIn } from "../camera/server";
import { type Plan, plansOf } from "../camera/views";
import { listsOf } from "../categories";
import { Query } from "../Query";

export default function CameraPage({ number: patNum }: PageProps) {
  const { PatNum: selected } = usePatient();
  const { missing, isKnown } = useRights();
  // The patient's bar and the address change one after the other. In between, nobody's photos are taken below another name.
  if (!patNum || selected !== patNum || !isKnown) return <Loading />;
  const blocked = missing("ImageCreate");
  return (
    <div className={styles.page}>
      <PageHead title="Take Pictures" />
      {blocked.needs || blocked.why ? (
        <Locked {...blocked} />
      ) : (
        <Query
          key={patNum}
          name="getImagesModule"
          inputs={{ Path: { PatNum: patNum }, Query: { Parts: ["Capture"] } }}
          patNum={patNum}
          isOpening
        >
          {(module) => <OnePatient patNum={patNum} module={module} />}
        </Query>
      )}
    </div>
  );
}

function OnePatient({ patNum, module }: { patNum: number; module: Schemas["ImagesModule"] }) {
  const [{ views }] = useAddress();
  const answer = useLists("Defs", "Prefs", "UserOdPrefs", "MountDefs", "MountItemDefs", "MountItemDefGuides");
  const { lists } = answer;
  const found = useMemo(() => lists && plansOf(viewsIn(module), lists, listsOf(lists)), [lists, module]);
  const patient = usePatients([patNum]).rows?.find((one) => one.PatNum === patNum);
  /** As they were when the page opened: each photo that is filed would change what the last ones are. */
  const [plans, setPlans] = useState<readonly Plan[] | undefined>();
  if (found && !plans) setPlans(found);

  if (module.PatNum !== patNum) return <Empty title="This isn't the patient that was asked for" />;
  if (module.Family.Members.find((one) => one.PatNum === patNum)?.PatStatus === "Deleted")
    return <Empty title="This patient was deleted" />;
  if (!plans) return answer.error ? <NotRead error={answer.error} onRetry={answer.refetch} /> : <Loading />;
  const [first, ...others] = plans;
  if (!first)
    return (
      <Empty title="There is no category for images">
        <p>Add one under Setup, Definitions, Image Categories. Then photos can be taken.</p>
      </Empty>
    );
  const begun = views === "usual" ? (plans.find(({ key }) => key !== "last") ?? first) : first;
  return <Series patNum={patNum} patient={patient} plans={[first, ...others]} first={begun} />;
}
