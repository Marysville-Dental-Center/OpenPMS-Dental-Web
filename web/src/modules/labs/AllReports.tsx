// SPDX-License-Identifier: AGPL-3.0-or-later
// The reports of all patients, as the window Medical Labs lists them: by the days on which they were reported, by clinic, and with those that
// belong to nobody yet.
import { useMemo, useState } from "react";
import { useAddress } from "../../app/address";
import { useClinics } from "../../app/clinics";
import { useApi } from "../../app/data";
import { prefOf, useLists } from "../../app/lists";
import { troubleOf } from "../../app/problems";
import { useSave } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { DateField } from "../../ui/DateField";
import { useAsk } from "../../ui/Dialog";
import { addMonths, useToday } from "../../ui/dates";
import { ChoiceField } from "../../ui/Field";
import type { Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import { PickField } from "../../ui/PickField";
import { Failed, Loading } from "../../ui/States";
import styles from "./Labs.module.css";
import { keyOfReport, useReportColumns } from "./reportColumns";
import type { ReportRow } from "./results";
import { wordsFor } from "./words";

const limit = 1000;
const whose = { attached: undefined, also: "Also", only: "Only" } as const;
type Whose = keyof typeof whose;
const whoseIn = (text: string | undefined): Whose => (text === "also" || text === "only" ? text : "attached");

export function AllReports({ onOpen }: { onOpen: (MedLabNum: number) => void }) {
  const today = useToday();
  const [address, setAddress] = useAddress();
  // The last three months, until somebody says otherwise; empty is any day.
  const from = address.from ?? addMonths(today, -3);
  const to = address.to ?? "";
  const shown = whoseIn(address.nobody);
  const clinic = address.clinic === undefined ? null : Number(address.clinic);
  const { lists } = useLists("Providers", "Clinics", "Prefs");
  const own = useClinics(lists);
  const clinics = useMemo(
    () =>
      own?.isOn
        ? [
            ...(own.isRestricted ? [] : [{ value: 0, text: "Unassigned" }]),
            ...own.shown.map((one) => ({ value: one.ClinicNum, text: one.Abbr })),
          ]
        : [],
    [own],
  );
  const Unmatched = whose[shown];
  const Query = {
    ...(from && { DateFrom: from }),
    ...(to && { DateTo: to }),
    ...(Unmatched && { Unmatched }),
    ...(clinic !== null && { ClinicNums: [clinic] }),
    Limit: limit,
  };
  const answer = useApi("listMedLabOrders", { Query }, { keepsLast: true });
  const columns: readonly Column<ReportRow>[] = useReportColumns(lists?.Providers, true);
  const data = answer.data?.data;
  const trouble = answer.error ? troubleOf(answer.error) : null;
  const retry = () => void answer.refetch();
  return (
    <>
      <div className={styles.filters}>
        <DateField
          label="From"
          value={from || null}
          onChange={() => {}}
          onDone={(day) => setAddress({ from: day ?? "" })}
        />
        <DateField
          label="To"
          value={to || null}
          onChange={() => {}}
          onDone={(day) => setAddress({ to: day || undefined })}
        />
        <ChoiceField
          label="Reports"
          value={shown}
          choices={[
            { value: "attached", text: "With a patient" },
            { value: "also", text: "Include unattached labs" },
            { value: "only", text: "Only unattached labs" },
          ]}
          onChange={(next) => setAddress({ nobody: next === "attached" ? undefined : next })}
        />
        {clinics.length > 0 && (
          <PickField
            label="Clinic"
            none="All"
            canBeNone
            value={clinic}
            choices={clinics}
            onChange={(value) => setAddress({ clinic: value === null ? undefined : String(value) })}
          />
        )}
        <Button onPress={retry}>Refresh</Button>
      </div>
      {trouble && data && (
        <Bar kind="danger" actions={<Button onPress={retry}>Retry</Button>}>
          {`${trouble.title}. What you see may have changed since.`}
        </Bar>
      )}
      <OldMessages isDue={lists !== undefined && prefOf(lists.Prefs, "MedLabReconcileDone") === "0"} />
      {data ? (
        <>
          <div className={styles.grid}>
            <Grid
              label="Lab reports of all patients"
              rows={data.Items}
              columns={columns}
              rowKey={keyOfReport}
              onOpen={(row) => onOpen(row.MedLabNum)}
              menu={([row]) => (row ? [{ text: "Open", icon: "open", onSelect: () => onOpen(row.MedLabNum) }] : [])}
              empty="No laboratory has sent a report in these days."
            />
          </div>
          {data.Count > data.Items.length && (
            <p>{`These are the latest ${data.Items.length} of ${data.Count}. Choose fewer days to see the others.`}</p>
          )}
        </>
      ) : trouble ? (
        <Failed title={trouble.title} request={trouble.request} onRetry={retry}>
          <p>{trouble.text}</p>
        </Failed>
      ) : (
        <Loading>Reading the lab reports</Loading>
      )}
    </>
  );
}

/** Once in a practice: reports that came before their patient was there are read again, so that their files are kept and they find the patient. */
function OldMessages({ isDue }: { isDue: boolean }) {
  const count =
    useApi("listMedLabOrders", { Query: { Unmatched: "Only", Limit: 0 } }, { isOn: isDue }).data?.data.Count ?? 0;
  const { save, isSaving } = useSave("reconcileMedLabs");
  const ask = useAsk();
  const [said, setSaid] = useState<readonly string[]>([]);
  const readAgain = async () => {
    const isYes = await ask({
      title: "Read the messages of these reports again?",
      text: "The laboratory's messages of all reports without a patient are processed once more. This can take some time.",
      yes: "Read them again",
    });
    if (!isYes) return;
    const saved = await save({});
    if (!saved.ok) return setSaid([wordsFor(saved.error)]);
    const { OrdersRead, MessagesFailed, MessagesDiffering, FilesNotStored, FilesNotDeleted } = saved.data;
    setSaid([
      `${OrdersRead === 1 ? "1 lab was" : `${OrdersRead} labs were`} read again.`,
      ...(MessagesFailed > 0 ? [`Number failed: ${MessagesFailed}. Their labs are as they were.`] : []),
      ...(MessagesDiffering > 0
        ? [
            `Messages with another name or birth date than the chart: ${MessagesDiffering}. Each of these labs says so; check that it belongs in the chart.`,
          ]
        : []),
      ...(FilesNotStored > 0 ? [`Files that could not be stored: ${FilesNotStored}.`] : []),
      ...(FilesNotDeleted > 0 ? [`Old files that could not be deleted: ${FilesNotDeleted}.`] : []),
    ]);
  };
  // What came of it stays when the setting says that it is done.
  if (said.length > 0) return <Bar kind="info">{said.join(" ")}</Bar>;
  if (!isDue || count === 0) return null;
  return (
    <Bar
      kind="info"
      actions={
        <Button busy={isSaving} onPress={() => void readAgain()}>
          Read them again
        </Button>
      }
    >
      {count === 1
        ? "1 lab has no patient. Its message has to be read again once."
        : `${count} labs have no patient. Their messages have to be read again once.`}
    </Bar>
  );
}
