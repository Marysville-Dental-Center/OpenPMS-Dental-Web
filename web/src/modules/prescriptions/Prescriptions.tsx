// SPDX-License-Identifier: AGPL-3.0-or-later
// Rx Manage: a patient's prescriptions, to print several of them, and the way to the services about them (docs/pages/prescriptions.md).
import { useMemo } from "react";
import type { PageProps } from "../../app/built";
import { useApi } from "../../app/data";
import { useLists } from "../../app/lists";
import { useOpening } from "../../app/opening";
import { useOpenPanel } from "../../app/panels";
import { usePatients } from "../../app/patient";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { useMedia } from "../../app/useMedia";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { PageHead } from "../../ui/Card";
import { shortDate } from "../../ui/dates";
import type { Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import { Mark } from "../../ui/Mark";
import { MenuButton, type MenuEntry } from "../../ui/Menu";
import { Empty, Failed, Loading } from "../../ui/States";
import { Monitoring, services } from "./Monitoring";
import styles from "./Prescriptions.module.css";
import { asksForProcedure, missingIn, parted, type RxPat } from "./rx";
import { useAllergies } from "./useAllergies";
import { usePrinting } from "./usePrinting";

export function Prescriptions({ number }: PageProps) {
  // Nothing of one patient is left for the next.
  if (number && Number.isSafeInteger(number)) return <OfPatient key={number} PatNum={number} />;
  return (
    <>
      <h1 className="only-read">Rx Manage</h1>
      <Empty title="No patient is selected">
        <p>Choose one with Select Patient.</p>
      </Empty>
    </>
  );
}

const keyOf = (rx: RxPat) => rx.RxNum ?? 0;
const nothing: readonly RxPat[] = [];
const phone = "(max-width: 36rem)";

function OfPatient({ PatNum }: { PatNum: number }) {
  const opening = useOpening(PatNum);
  const openPanel = useOpenPanel();
  const rights = useRights();
  const { lists, error: listError, refetch } = useLists("Providers", "Prefs", "Clinics", "Programs", "Userods");
  const answer = useApi(
    "listRxPats",
    { Query: { PatNum, Limit: 1000 } },
    { isOn: opening.isOpen, old: { types: ["rxpat.*"], PatNum } },
  );
  const items = answer.data?.data.Items ?? nothing;
  const { prescriptions, looks } = useMemo(() => parted(items), [items]);
  const ClinicNum = usePatients([PatNum]).rows?.[0]?.ClinicNum || null;
  const { mayPrint } = useAllergies(PatNum, opening.isOpen);
  const printing = usePrinting(PatNum, ClinicNum, mayPrint);
  const isAsked = lists !== undefined && asksForProcedure(lists, ClinicNum);

  const openOne = ({ RxNum }: RxPat) => void openPanel("prescriptions", { PatNum, RxNum: RxNum ?? 0 });
  const entriesFor = (rows: readonly RxPat[]): readonly MenuEntry[] => {
    const [row] = rows;
    if (!row) return [];
    return [
      ...(rows.length === 1 ? [{ text: "Open", icon: "edit", onSelect: () => openOne(row) } as const] : []),
      {
        text: rows.length === 1 ? "Print" : "Print Selected",
        icon: "print",
        onSelect: () => void printing.print(rows),
      },
      ...(rows.length === 1
        ? [{ text: "Pat Instr.", icon: "print", onSelect: () => void printing.printInstructions(row) } as const]
        : []),
    ];
  };
  const providerOf = ({ ProvNum }: RxPat) => lists?.Providers.find((one) => one.ProvNum === ProvNum)?.Abbr ?? "";
  const missingOf = (rx: RxPat) => missingIn(rx, isAsked).join(", ");
  const isNarrow = useMedia(phone);
  const all: readonly Column<RxPat>[] = [
    { id: "date", head: "Date", width: 92, text: (rx) => shortDate(rx.RxDate), sortBy: (rx) => rx.RxDate ?? "" },
    {
      id: "drug",
      head: "Drug",
      width: isNarrow ? 94 : 220,
      grow: 2,
      text: (rx) => [rx.Drug, rx.IsControlled && "Controlled"].filter(Boolean).join(" "),
      isWrapped: true,
      show: (rx) => (
        <span className={styles.pair}>
          <strong>{rx.Drug}</strong>
          {rx.IsControlled && <Mark kind="attention">Controlled</Mark>}
        </span>
      ),
    },
    // What one takes, and how much of it, is never cut off: the row grows.
    { id: "sig", head: "Sig", width: isNarrow ? 118 : 200, grow: 2, text: (rx) => rx.Sig ?? "", isWrapped: true },
    { id: "disp", head: "Disp", width: 72, text: (rx) => rx.Disp ?? "", isWrapped: true },
    { id: "refills", head: "Refills", width: 62, text: (rx) => rx.Refills ?? "", isWrapped: true },
    { id: "provider", head: "Provider", width: 76, text: providerOf },
    { id: "notes", head: "Notes", width: 90, grow: 1, text: (rx) => rx.Notes ?? "", hint: (rx) => rx.Notes },
    {
      id: "missing",
      head: "Missing Info",
      width: 110,
      grow: 1,
      text: missingOf,
      show: (rx) => <span className={styles.missing}>{missingOf(rx)}</span>,
    },
  ];

  // On a phone the drug and its directions are what one sees without scrolling.
  const first = all.filter(({ id }) => id === "drug" || id === "sig");
  const columns = isNarrow ? [...first, ...all.filter((one) => !first.includes(one))] : all;

  const isOnAs = (name: string) => lists?.Programs.some((one) => one.ProgName === name && one.Enabled) ?? false;
  const active = services.filter(isOnAs);
  const hasErx = isOnAs("eRx");
  const mayWrite = rights.missing("RxCreate");
  const why = mayWrite.needs || mayWrite.why ? mayWrite : {};
  const newRx = () => void openPanel("prescriptions", { PatNum });

  const isGone = (answer.error as { status?: number } | null)?.status === 403;
  const error = opening.error ?? answer.error ?? listError;
  const trouble = error ? troubleOf(error) : null;
  const retry = () => {
    if (opening.error) opening.retry();
    if (answer.error) void answer.refetch();
    if (listError) refetch();
  };
  const isThere = answer.data !== undefined && lists !== undefined && !isGone;
  const count = prescriptions.length;
  return (
    <div className={styles.page}>
      <PageHead
        title="Rx Manage"
        about={isThere && `${count} ${count === 1 ? "prescription" : "prescriptions"}`}
        actions={
          isThere && (
            <>
              {hasErx && (
                <Button {...why} onPress={() => void openPanel("erx", { PatNum })}>
                  Electronic Rx
                </Button>
              )}
              <MenuButton
                icon="more"
                iconOnly
                iconAfter={undefined}
                entries={[
                  ...(hasErx
                    ? [
                        {
                          text: "Refill Requests and Transaction Errors",
                          ...why,
                          onSelect: () => void openPanel("erx", { PatNum, Page: "RefillsErrors" }),
                        } as const,
                      ]
                    : []),
                  { text: "Refresh", onSelect: () => void answer.refetch() },
                ]}
              >
                More for prescriptions
              </MenuButton>
              <Button kind="primary" icon="add" {...why} onPress={newRx}>
                New Rx
              </Button>
            </>
          )
        }
      />
      {trouble && isThere && (
        <Bar kind="danger" actions={<Button onPress={retry}>Retry</Button>}>
          {`${trouble.title}. What you see may have changed since.`}
        </Bar>
      )}
      {isThere ? (
        <>
          <div className={styles.grid}>
            <Grid
              label="Prescriptions"
              rows={prescriptions}
              columns={columns}
              rowKey={keyOf}
              selection="many"
              hasChecks
              onOpen={openOne}
              menu={entriesFor}
              actions={(rows) => (
                <Button icon="print" busy={printing.isPrinting} onPress={() => void printing.print(rows)}>
                  Print Selected
                </Button>
              )}
              empty="No prescriptions yet."
            />
          </div>
          {active.length > 0 && (
            <Monitoring
              PatNum={PatNum}
              ClinicNum={ClinicNum ?? 0}
              active={active}
              looks={looks}
              nameOfUser={(number) => lists.Userods.find((one) => one.UserNum === number)?.UserName}
              blocked={rights.missing("ChartModule")}
            />
          )}
        </>
      ) : trouble ? (
        <Failed title={trouble.title} request={trouble.request} onRetry={retry}>
          <p>{trouble.text}</p>
        </Failed>
      ) : (
        <Loading>Reading the prescriptions</Loading>
      )}
      {printing.paper}
    </div>
  );
}
