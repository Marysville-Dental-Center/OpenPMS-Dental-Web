// SPDX-License-Identifier: AGPL-3.0-or-later
// Letters and labels of a patient, or the properties of one chart letter.
import { useState } from "react";
import type { PanelProps } from "../../../app/panels";
import { Panel } from "../../../ui/Panel";
import { Segments } from "../../../ui/Segments";
import { ChartPart } from "../ChartPart";
import { LabelsPart } from "../LabelsPart";
import { LetterPart } from "../LetterPart";
import styles from "../Letters.module.css";
import { MergePart } from "../MergePart";
import { Properties } from "../Properties";
import { usePatientName } from "../reading";

const tabs = [
  { value: "letter", text: "Letter" },
  { value: "merge", text: "Letter Merge" },
  { value: "chart", text: "Chart Letters" },
  { value: "labels", text: "Labels" },
] as const;
type Tab = (typeof tabs)[number]["value"];

export default function Letters({ inputs, onClose }: PanelProps<"letters">) {
  if ("DocNum" in inputs) return <Properties DocNum={inputs.DocNum} onClose={onClose} />;
  return <OfPatient key={inputs.PatNum} PatNum={inputs.PatNum} first={inputs.tab ?? "letter"} onClose={onClose} />;
}

function OfPatient({ PatNum, first, onClose }: { PatNum: number; first: Tab; onClose: () => void }) {
  const [tab, setTab] = useState<Tab>(first);
  const [DocNum, setDocNum] = useState<number | null>(null);
  const name = usePatientName(PatNum);
  const openOne = (number: number) => {
    setTab("chart");
    setDocNum(number);
  };
  if (DocNum !== null) return <Properties DocNum={DocNum} onBack={() => setDocNum(null)} onClose={onClose} />;
  return (
    <Panel title="Letters and labels" about={name} onClose={onClose}>
      <div className={styles.part}>
        <Segments label="Letters and labels" value={tab} segments={tabs} onChange={setTab} />
        {tab === "letter" && <LetterPart PatNum={PatNum} onClose={onClose} />}
        {tab === "merge" && <MergePart PatNum={PatNum} onMade={openOne} />}
        {tab === "chart" && <ChartPart PatNum={PatNum} onOpen={openOne} />}
        {tab === "labels" && <LabelsPart PatNum={PatNum} />}
      </div>
    </Panel>
  );
}
