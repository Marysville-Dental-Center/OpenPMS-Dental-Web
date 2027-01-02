// SPDX-License-Identifier: AGPL-3.0-or-later
// Taking X-rays (docs/pages/capture.md): what is taken, for whom and with which sensor; then the series itself.
import { useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { order, type SeriesOf } from "../../../api/helper";
import type { Schemas } from "../../../api/types";
import type { PageProps } from "../../../app/built";
import { Link } from "../../../app/Link";
import { useLists } from "../../../app/lists";
import { NotRead } from "../../../app/NotRead";
import { usePatient, usePatients } from "../../../app/patient";
import { useRights } from "../../../app/rights";
import { Button } from "../../../ui/Button";
import { PageHead } from "../../../ui/Card";
import { Empty, Loading, Locked } from "../../../ui/States";
import { listsOf } from "../categories";
import { Query } from "../Query";
import { Before } from "../taking/Before";
import { Running } from "../taking/Running";
import { notToldOf } from "../taking/refusals";
import styles from "../taking/Taking.module.css";
import { isOfAnother, useBeside } from "../taking/useBeside";
import type { Begun } from "../taking/useStart";

export default function Capture({ number: patNum }: PageProps) {
  const { PatNum: selected } = usePatient();
  const { missing, isKnown } = useRights();
  // The patient's bar and the address change one after the other. In between, nobody's X-rays are taken below another name.
  if (!patNum || selected !== patNum || !isKnown) return <Loading />;
  const blocked = missing("ImageCreate");
  if (blocked.needs || blocked.why)
    return (
      <div className={styles.page}>
        <PageHead title="Mount / Acquire" />
        <Locked {...blocked} />
      </div>
    );
  return (
    <Query
      key={patNum}
      name="getImagesModule"
      inputs={{ Path: { PatNum: patNum }, Query: { Parts: ["List", "Capture"] } }}
      patNum={patNum}
      isOpening
    >
      {(module) => <OnePatient patNum={patNum} module={module} />}
    </Query>
  );
}

function OnePatient({ patNum, module }: { patNum: number; module: Schemas["ImagesModule"] }) {
  const memory = useQueryClient();
  /** The series that this page shows, until somebody goes back to the start. */
  const [running, setRunning] = useState<Begun | null>(null);
  const { beside, isNone, error, refetch } = useBeside(patNum, running === null);
  const answer = useLists(
    "Defs",
    "Prefs",
    "UserOdPrefs",
    "Providers",
    "MountDefs",
    "MountItemDefs",
    "MountItemDefGuides",
    "ImagingDevices",
  );
  const { lists } = answer;
  const own = useMemo(() => lists && listsOf(lists), [lists]);
  const patient = usePatients([patNum]).rows?.find((one) => one.PatNum === patNum);

  const found = beside?.Series && beside.Of?.PatNum === patNum && !beside.Of.IsOver ? beside : null;
  const over = useOver();
  if (!running && found?.Series && found.Of && !over.has(found.Series))
    setRunning({ series: found.Series, of: found.Of });

  if (module.PatNum !== patNum) return <Empty title="This isn't the patient that was asked for" />;
  if (module.Family.Members.find((one) => one.PatNum === patNum)?.PatStatus === "Deleted")
    return <Empty title="This patient was deleted" />;
  if (!lists || !own) return answer.error ? <NotRead error={answer.error} onRetry={answer.refetch} /> : <Loading />;
  const madeOf = lists.MountDefs.find((one) => one.MountDefNum === running?.layout);
  if (running)
    return (
      <Running
        key={running.series}
        series={running.series}
        of={running.of}
        madeOf={madeOf && { number: madeOf.MountDefNum, name: madeOf.Description }}
        patient={patient}
        lists={own}
        about={aboutOf(running.of, lists)}
        onOver={() => {
          over.add(running.series);
          // What the web server said before the series isn't so any more.
          memory.removeQueries({ queryKey: ["helper beside this browser"] });
          setRunning(null);
        }}
      />
    );
  if (!beside && !isNone) return error ? <NotRead error={error} onRetry={() => void refetch()} /> : <Loading />;
  if (beside?.Series && beside.Of && isOfAnother(beside, patNum))
    return <OfAnother series={beside.Series} patNum={beside.Of.PatNum} />;
  return (
    <Before
      patNum={patNum}
      patient={patient}
      module={module}
      lists={lists}
      beside={isNone ? undefined : beside}
      onBegun={setRunning}
    />
  );
}

/** Series from which somebody has gone back to the start: the web server may still name them for a moment. */
function useOver(): Set<string> {
  return useState(() => new Set<string>())[0];
}

function aboutOf(
  of: SeriesOf,
  lists: {
    Providers: readonly { ProvNum: number; Abbr: string; FName: string; LName: string }[];
    ImagingDevices: readonly { ImagingDeviceNum: number; Description: string }[];
  },
): string[] {
  const provider = lists.Providers.find(({ ProvNum }) => ProvNum === of.ProvNum);
  const device = lists.ImagingDevices.find((one) => one.ImagingDeviceNum === of.ImagingDeviceNum);
  return [
    of.MountNum === null ? "Single images" : "",
    provider ? [provider.FName, provider.LName].filter(Boolean).join(" ") || provider.Abbr : "",
    device?.Description ?? "",
  ].filter(Boolean);
}

/** Nothing of that patient shows here, and its stream isn't opened: that alone would keep the series alive. */
function OfAnother({ series, patNum }: { series: string; patNum: number }) {
  const [isBusy, setBusy] = useState(false);
  const [words, setWords] = useState<string | null>(null);
  const end = async () => {
    setBusy(true);
    try {
      await order(series, { does: "stop" });
      setWords("The helper was told. If this stays, open that patient's page and look what is missing.");
    } catch (error) {
      setWords(notToldOf(error));
    }
    // Two presses mean more than one, so a double click must not be two.
    setTimeout(() => setBusy(false), 1_500);
  };
  return (
    <div className={styles.page}>
      <PageHead title="Mount / Acquire" />
      <Empty title="A series of another patient isn't ended yet on this computer">
        <p>Do not expose for this patient before it is ended.</p>
        <p>
          <Link to={`/patients/${patNum}/capture`}>Go to that patient's series</Link>
        </p>
        <Button busy={isBusy} onPress={() => void end()}>
          End that series
        </Button>
        <p role="status">{words}</p>
      </Empty>
    </div>
  );
}
