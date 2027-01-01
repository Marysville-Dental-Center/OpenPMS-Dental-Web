// SPDX-License-Identifier: AGPL-3.0-or-later
// Medical Labs of a patient (docs/pages/labs.md): the orders with the results of the chosen one below them, and the reports that came from a
// laboratory.
import { useMemo, useState } from "react";
import { useAddress } from "../../app/address";
import type { PageProps } from "../../app/built";
import { useInPractice } from "../../app/clock";
import { useApi } from "../../app/data";
import { useLists } from "../../app/lists";
import { useOpening } from "../../app/opening";
import { useSidePanel } from "../../app/panel";
import { troubleOf } from "../../app/problems";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { PageHead } from "../../ui/Card";
import { shortDate, timeText } from "../../ui/dates";
import type { Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import { Status } from "../../ui/Mark";
import { MenuButton } from "../../ui/Menu";
import { Segments } from "../../ui/Segments";
import { Empty, Failed, Loading } from "../../ui/States";
import styles from "./Labs.module.css";
import { OrderCard, PanelCard } from "./OrderCard";
import { OrderPanel } from "./OrderPanel";
import { ReportPanel } from "./ReportPanel";
import { type OrderRow, orderRows, type ReportRow, reportState } from "./results";
import { Unattached } from "./Unattached";

export function Labs({ number }: PageProps) {
  // Nothing of one patient is left for the next.
  if (number && Number.isSafeInteger(number)) return <OfPatient key={number} PatNum={number} />;
  return (
    <>
      <h1 className="only-read">Medical Labs</h1>
      <Empty title="No patient is selected">
        <p>Choose one with Select Patient.</p>
      </Empty>
    </>
  );
}

const inWindowsApp = "In the Windows app.";
const none: readonly never[] = [];
const keyOfOrder = (row: OrderRow) => row.key;
const keyOfReport = (row: ReportRow) => row.MedLabNum;

const orderColumns: readonly Column<OrderRow>[] = [
  { id: "time", head: "Date Time", width: 160, text: (row) => row.time, sortBy: (row) => row.sort },
  { id: "test", head: "Test Performed", width: 190, grow: 2, text: (row) => row.test },
  { id: "number", head: "Order Number", width: 110, grow: 1, text: (row) => row.number },
  {
    id: "results",
    head: "Results In",
    width: 170,
    text: (row) => row.state.text,
    show: (row) => <Status kind={row.state.kind}>{row.state.text}</Status>,
  },
  { id: "provider", head: "Provider", width: 110, grow: 1, text: (row) => row.provider },
];

function OfPatient({ PatNum }: { PatNum: number }) {
  const opening = useOpening(PatNum);
  const isOn = opening.isOpen;
  const inPractice = useInPractice();
  const { open, close } = useSidePanel();
  const [address, setAddress] = useAddress();
  const view = address.view === "reports" ? "reports" : "orders";
  const { lists, error: listError, refetch } = useLists("Providers");
  const Query = { PatNum, Limit: 1000 };
  const orders = useApi("listEhrLabs", { Query }, { isOn, old: { types: ["ehrlab.*"], PatNum } });
  const panels = useApi("listLabPanels", { Query }, { isOn, old: { types: ["labpanel.*"], PatNum } });
  const results = useApi("listLabResults", { Query }, { isOn, old: { types: ["labresult.*", "labpanel.*"] } });
  const reports = useApi("listMedLabOrders", { Query }, { isOn });
  const unmatched = useApi("listMedLabOrders", { Query: { Unmatched: "Only", Limit: 50 } }, { isOn });

  const rows = useMemo(() => {
    const timeOf = (time: string) => {
      const { day, minutes } = inPractice(time);
      return `${shortDate(day)} ${timeText(minutes)}`;
    };
    return orderRows(
      orders.data?.data.Items ?? none,
      panels.data?.data.Items ?? none,
      results.data?.data.Items ?? none,
      timeOf,
    );
  }, [orders.data, panels.data, results.data, inPractice]);
  const [chosen, setChosen] = useState<string | null>(null);
  const shown = rows.find((row) => row.key === chosen) ?? rows[0];

  const openOrder = (EhrLabNum: number | null) =>
    void open(<OrderPanel PatNum={PatNum} EhrLabNum={EhrLabNum} onClose={close} />, {
      name: `lab order ${EhrLabNum ?? "new"}`,
    });
  const openReport = (MedLabNum: number) =>
    void open(<ReportPanel MedLabNum={MedLabNum} onClose={close} />, { name: `lab report ${MedLabNum}` });
  const attach = () => {
    const waiting = unmatched.data?.data.Items ?? none;
    const [first] = waiting;
    if (first && waiting.length === 1) openReport(first.MedLabNum);
    else void open(<Unattached onOpen={openReport} onClose={close} />, { name: "lab reports of nobody" });
  };

  const reportColumns = useMemo<readonly Column<ReportRow>[]>(() => {
    const when = (time: string | null) => {
      if (!time) return "";
      const { day, minutes } = inPractice(time);
      return `${shortDate(day)} ${timeText(minutes)}`;
    };
    return [
      {
        id: "reported",
        head: "Date & Time Reported",
        width: 168,
        text: (row) => when(row.DateTimeReported),
        sortBy: (row) => row.DateTimeReported ?? "",
      },
      {
        id: "entered",
        head: "Date & Time Entered",
        width: 168,
        text: (row) => when(row.DateTimeEntered),
        sortBy: (row) => row.DateTimeEntered ?? "",
      },
      {
        id: "status",
        head: "Status",
        width: 120,
        text: (row) => reportState(row)?.text ?? "",
        show: (row) => {
          const state = reportState(row);
          return state && <Status kind={state.kind}>{state.text}</Status>;
        },
      },
      {
        id: "provider",
        head: "Provider",
        width: 90,
        text: (row) => lists?.Providers.find((one) => one.ProvNum === row.ProvNum)?.Abbr ?? "",
      },
      { id: "specimen", head: "Specimen ID", width: 110, text: (row) => row.SpecimenID },
      {
        id: "tests",
        head: "Test(s) Description",
        width: 200,
        grow: 1,
        text: (row) => row.ObsTestDescripts.join(", "),
        hint: (row) => row.ObsTestDescripts.join(", "),
      },
    ];
  }, [inPractice, lists]);

  const answers = [orders, panels, results, reports] as const;
  const failed = answers.filter((one) => one.error);
  const error = opening.error ?? failed[0]?.error ?? listError;
  const trouble = error ? troubleOf(error) : null;
  const isThere =
    answers.every((one) => one.data) && lists !== undefined && (error as { status?: number } | null)?.status !== 403;
  const retry = () => {
    if (opening.error) opening.retry();
    for (const one of failed) void one.refetch();
    if (listError) refetch();
  };
  const reportRows = reports.data?.data.Items ?? none;
  const waiting = unmatched.data?.data.Count ?? 0;
  const [latest] = unmatched.data?.data.Items ?? none;
  return (
    <div className={styles.page}>
      <PageHead
        title="Medical Labs"
        actions={
          isThere && (
            <>
              <MenuButton
                icon="more"
                iconOnly
                iconAfter={undefined}
                entries={[
                  { text: "Import", why: inWindowsApp, onSelect: () => {} },
                  {
                    text: "Refresh",
                    onSelect: () => {
                      for (const one of [...answers, unmatched]) void one.refetch();
                    },
                  },
                ]}
              >
                More for labs
              </MenuButton>
              <Button kind="primary" icon="add" onPress={() => openOrder(null)}>
                Add
              </Button>
            </>
          )
        }
      >
        {isThere && (
          <Segments
            label="Which labs"
            value={view}
            segments={[
              { value: "orders", text: `Lab Orders ${rows.length}` },
              { value: "reports", text: `Lab Reports ${reports.data?.data.Count ?? 0}` },
            ]}
            onChange={(next) => setAddress({ view: next === "reports" ? next : undefined })}
          />
        )}
      </PageHead>
      {trouble && isThere && (
        <Bar kind="danger" actions={<Button onPress={retry}>Retry</Button>}>
          {`${trouble.title}. What you see may have changed since.`}
        </Bar>
      )}
      {!isThere ? (
        trouble ? (
          <Failed title={trouble.title} request={trouble.request} onRetry={retry}>
            <p>{trouble.text}</p>
          </Failed>
        ) : (
          <Loading>Reading the labs</Loading>
        )
      ) : view === "reports" ? (
        <div className={styles.grid}>
          <Grid
            label="Lab reports"
            rows={reportRows}
            columns={reportColumns}
            rowKey={keyOfReport}
            onOpen={(row) => openReport(row.MedLabNum)}
            menu={([row]) => (row ? [{ text: "Open", icon: "open", onSelect: () => openReport(row.MedLabNum) }] : [])}
            empty="No laboratory has sent a report for this patient."
          />
        </div>
      ) : (
        <>
          <div className={styles.grid}>
            <Grid
              label="Lab orders"
              rows={rows}
              columns={orderColumns}
              rowKey={keyOfOrder}
              selected={new Set(shown ? [shown.key] : [])}
              onSelect={(next) => setChosen(([...next][0] as string | undefined) ?? null)}
              onOpen={(row) => row.order && openOrder(row.order.EhrLabNum ?? 0)}
              menu={([row]) =>
                row?.order ? [{ text: "Edit", icon: "edit", onSelect: () => openOrder(row.order?.EhrLabNum ?? 0) }] : []
              }
              empty="No lab orders yet."
            />
          </div>
          {shown?.order && (
            <OrderCard
              key={shown.key}
              PatNum={PatNum}
              EhrLabNum={shown.order.EhrLabNum ?? 0}
              title={shown.test || "Lab order"}
              onEdit={() => openOrder(shown.order?.EhrLabNum ?? 0)}
            />
          )}
          {shown?.panel && (
            <PanelCard
              panel={shown.panel}
              time={shown.time}
              results={(results.data?.data.Items ?? none).filter((one) => one.LabPanelNum === shown.panel?.LabPanelNum)}
            />
          )}
        </>
      )}
      {isThere && waiting > 0 && (
        <Bar kind="warning" actions={<Button onPress={attach}>Attach</Button>}>
          <strong>
            {waiting === 1
              ? "1 lab report is not attached to a patient yet."
              : `${waiting} lab reports are not attached to a patient yet.`}
          </strong>
          {latest?.DateTimeReported &&
            ` ${waiting === 1 ? "Reported" : "The latest was reported"} ${shortDate(inPractice(latest.DateTimeReported).day)}.`}
        </Bar>
      )}
    </div>
  );
}
