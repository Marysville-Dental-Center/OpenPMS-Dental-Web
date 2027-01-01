// SPDX-License-Identifier: AGPL-3.0-or-later
// Laser Labels: sheets of addresses of patients, insurance companies, those with a birthday, or what one types. docs/pages/laser-labels.md.
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { useAddress } from "../../../app/address";
import { useTell } from "../../../app/notice";
import { troubleOf } from "../../../app/problems";
import { useSave } from "../../../app/saving";
import { NotPrinted, usePrintSheets } from "../../../app/sheets/usePrintSheets";
import { Button } from "../../../ui/Button";
import { Card, PageHead } from "../../../ui/Card";
import { Tabs } from "../../../ui/Tabs";
import { BirthdayLabels, CarrierLabels, CustomLabels, PatientLabels, type Result } from "../LabelChoices";
import { LabelSheet } from "../LabelSheet";
import styles from "../LaserLabels.module.css";
import { papersOf, sheetsOf } from "../labels";

const kinds = {
  patients: { text: "Patient Labels", Choices: PatientLabels },
  insurance: { text: "Insurance Company Labels", Choices: CarrierLabels },
  birthdays: { text: "Birthday Labels", Choices: BirthdayLabels },
  custom: { text: "Custom Labels", Choices: CustomLabels },
} as const;
type Kind = keyof typeof kinds;

export default function LaserLabels() {
  const [{ tab }] = useAddress();
  const router = useRouter();
  const kind: Kind = tab && Object.hasOwn(kinds, tab) ? (tab as Kind) : "patients";
  const { Choices } = kinds[kind];
  const [{ labels, says }, setResult] = useState<Result>({ labels: [] });
  // The sheet in the printer is the same one, whatever is printed on it.
  const [start, setStart] = useState(0);
  const { put, paper } = usePrintSheets();
  const { save } = useSave("logPrinting");
  const tell = useTell();
  const [isBusy, setBusy] = useState(false);
  const print = async () => {
    setBusy(true);
    try {
      const noted = await save({ Body: { Kind: "LaserLabels", Action: "Previewed" } });
      if (!noted.ok) throw noted.error;
      await put(papersOf(sheetsOf(labels, start)));
    } catch (error) {
      const words = error instanceof NotPrinted ? error.message : troubleOf(error).title;
      tell({ kind: "danger", text: `Not printed. ${words}` });
    } finally {
      setBusy(false);
    }
  };
  const addressOf = (one: string) => (one === "patients" ? "/reports/labels" : `/reports/labels?tab=${one}`);
  return (
    <div className={styles.page}>
      <PageHead
        title="Laser Labels"
        actions={
          <Button
            kind="primary"
            icon="print"
            busy={isBusy}
            why={labels.length > 0 ? undefined : (says ?? "No labels to print for these choices.")}
            onPress={() => void print()}
          >
            Print
          </Button>
        }
      />
      <Tabs
        label="Laser Labels"
        now={addressOf(kind)}
        onGo={(address) => router.history.push(address)}
        tabs={Object.entries(kinds).map(([name, { text }]) => ({ text, address: addressOf(name) }))}
      />
      <div className={styles.both}>
        <Card title="Choices">
          <div className={styles.choices}>
            <Choices key={kind} onResult={setResult} />
            <p className={styles.quiet} role="status">
              {labels.length === 0 && (says ?? "No labels to print for these choices.")}
            </p>
          </div>
        </Card>
        <LabelSheet labels={labels} start={start} onStart={setStart} />
      </div>
      {paper}
    </div>
  );
}
