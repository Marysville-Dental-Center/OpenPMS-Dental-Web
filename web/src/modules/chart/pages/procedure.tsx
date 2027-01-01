// SPDX-License-Identifier: AGPL-3.0-or-later
// One procedure at an address of its own. The alert of the work list leads here: whoever follows it finds what the claim waits for, and beside it
// Edit Procedure and the patient's Chart.
import { useRouter } from "@tanstack/react-router";
import type { PageProps } from "../../../app/built";
import { useApi } from "../../../app/data";
import { NotRead } from "../../../app/NotRead";
import { PatientAlerts } from "../../../app/PatientAlerts";
import { useOpenPanel } from "../../../app/panels";
import { nameOf, usePatient, usePatients } from "../../../app/patient";
import { useWhose } from "../../../app/whose";
import { Button } from "../../../ui/Button";
import { PageHead } from "../../../ui/Card";
import { Loading, Nothing } from "../../../ui/States";
import { ForClaim, title, useEntries } from "../attachments/ForClaim";
import styles from "../attachments/ForClaim.module.css";
import { useChartLists } from "../lists";

export default function ProcedurePage({ number = 0 }: PageProps) {
  return <Procedure key={number} ProcNum={number} />;
}

function Procedure({ ProcNum }: { ProcNum: number }) {
  const router = useRouter();
  const openPanel = useOpenPanel();
  const { select } = usePatient();
  const { data, error, refetch } = useEntries([ProcNum]);
  const { entries, PatNum = 0, ProcCode } = data ?? {};
  useWhose(PatNum, null);
  const { lists, error: listsError, refetch: readLists } = useChartLists();
  const server = useApi("getCapabilities", {});
  const patient = usePatients(PatNum ? [PatNum] : []).rows?.[0];
  const fault = error ?? listsError ?? server.error;
  const toChart = () => void select(PatNum).then(() => router.history.push(`/patients/${PatNum}/chart`));
  return (
    <div className={styles.page}>
      <PageHead
        title={patient ? `Procedure of ${nameOf(patient)}` : "Procedure"}
        about={[ProcCode, PatNum > 0 && `#${PatNum}`].filter(Boolean).join(" · ")}
        actions={
          PatNum > 0 && (
            <>
              <Button onPress={() => void openPanel("procedure", { ProcNum }, { keepsPage: true })}>
                Edit Procedure
              </Button>
              <Button onPress={toChart}>Chart</Button>
            </>
          )
        }
      >
        {PatNum > 0 && <PatientAlerts PatNum={PatNum} isSmall={false} />}
      </PageHead>
      <section className={styles.card} aria-label={title}>
        <h2>{title}</h2>
        {entries && entries.length > 0 && lists && server.data ? (
          <ForClaim
            entries={entries}
            lists={lists}
            parts={server.data.data.Parts}
            onDone={() => {}}
            frame={({ children, message, buttons }) => (
              <>
                {message}
                {children}
                <div className={styles.foot}>{buttons}</div>
              </>
            )}
          />
        ) : entries?.length === 0 ? (
          <Nothing>The payers need no pictures or narrative for this procedure.</Nothing>
        ) : fault ? (
          <NotRead
            error={fault}
            onRetry={() => {
              void refetch();
              readLists();
              void server.refetch();
            }}
          />
        ) : (
          <Loading />
        )}
      </section>
    </div>
  );
}
