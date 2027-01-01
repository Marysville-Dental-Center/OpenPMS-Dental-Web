// SPDX-License-Identifier: AGPL-3.0-or-later
// Everything that Workflow did for one patient, and what is still due: "why did, or didn't, this patient get a reminder?"
import { useState } from "react";
import { useAddress } from "../../app/address";
import { useApi } from "../../app/data";
import { useSidePanel } from "../../app/panel";
import { usePatient } from "../../app/patient";
import { SelectPatient } from "../../app/SelectPatient";
import { Button } from "../../ui/Button";
import { Empty, Loading } from "../../ui/States";
import { Limit } from "./data";
import { Items } from "./Items";
import { Trouble } from "./parts";
import { More } from "./Runs";
import styles from "./Workflow.module.css";

export function History() {
  const [{ patient }, setAddress] = useAddress();
  const { PatNum: selected } = usePatient();
  const { open } = useSidePanel();
  const PatNum = /^\d+$/.test(patient ?? "") ? Number(patient) : selected;
  const show = (number: number) => setAddress({ patient: String(number) }, { replace: true });
  const choose = () => void open(<SelectPatient onSelect={show} />);
  if (!PatNum)
    return (
      <Empty title="Select a patient to see what workflow did for them">
        <Button kind="primary" onPress={choose}>
          Select patient...
        </Button>
      </Empty>
    );
  return (
    <>
      <div className={styles.line}>
        <PatientName key={PatNum} PatNum={PatNum} />
        <Button onPress={choose}>Select patient...</Button>
        {selected && selected !== PatNum && <Button onPress={() => show(selected)}>Current patient</Button>}
      </div>
      <OfPatient key={PatNum} PatNum={PatNum} />
    </>
  );
}

function PatientName({ PatNum }: { PatNum: number }) {
  const name = useApi(
    "getRecordNames",
    { Body: { Records: [{ Kind: "Patient", Num: PatNum }] } },
    { old: { types: ["patient.*"] } },
  ).data?.data.References[0]?.Name;
  return <strong>{name ?? `#${PatNum}`}</strong>;
}

function OfPatient({ PatNum }: { PatNum: number }) {
  const [count, setCount] = useState(Limit);
  const answer = useApi(
    "listWorkflowHistory",
    { Query: { PatNum, Limit: count } },
    { old: { types: ["workflow.run.*"] }, keepsLast: true },
  );
  const data = answer.data?.data;
  if (!data)
    return answer.error ? (
      <Trouble error={answer.error} onRetry={() => void answer.refetch()} />
    ) : (
      <Loading>Loading the history</Loading>
    );
  return (
    <>
      <Items label="History" items={data.Items} isOfPatient empty="Workflow did nothing for this patient." />
      {data.Next && (
        <More count={data.Items.length} isBusy={answer.isPlaceholderData} onMore={() => setCount(count + Limit)} />
      )}
    </>
  );
}
