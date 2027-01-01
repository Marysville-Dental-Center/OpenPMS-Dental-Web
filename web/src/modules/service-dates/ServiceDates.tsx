// SPDX-License-Identifier: AGPL-3.0-or-later
// Service Date View Window (docs/pages/service-dates.md): the account of a patient or the whole family by date of service, on a page of its own
// beside the account. After FormRpServiceDateView.cs. All rows show, also those of days that are settled.
import { useRouter } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useAddress } from "../../app/address";
import type { PageProps } from "../../app/built";
import { useApi } from "../../app/data";
import { isPrefOn, prefOf, useLists } from "../../app/lists";
import { NotRead } from "../../app/NotRead";
import { useTell } from "../../app/notice";
import { useOpenPaper } from "../../app/paper";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { useSave } from "../../app/saving";
import {
  isBelowProcedure,
  isNoTransaction,
  type ServiceLists,
  type ServiceRow,
  serviceColumns,
  serviceLook,
  serviceRows,
  usualServiceFields,
} from "../../app/service-dates";
import { numberingOf } from "../../app/teeth";
import { upright, useMedia } from "../../app/useMedia";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { PageHead } from "../../ui/Card";
import { CheckField } from "../../ui/Field";
import type { Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import { MenuButton } from "../../ui/Menu";
import { Segments } from "../../ui/Segments";
import { Empty, Loading } from "../../ui/States";
import styles from "./ServiceDates.module.css";
import { useSavePdf } from "./useSavePdf";

const title = "Service Date View";
const keyOf = ({ key }: ServiceRow) => key;
/** Where the Windows app keeps "Show detailed view" of each person. */
const detailsKey = { FkeyType: "AcctProcBreakdown", Fkey: 1 } as const;

export function ServiceDates({ number }: PageProps) {
  // Nothing of one patient is left for the next.
  if (number && Number.isSafeInteger(number)) return <OfPatient key={number} PatNum={number} />;
  return (
    <div className={styles.page}>
      <PageHead title={title} />
      <Empty title="No patient is selected">
        <p>Choose one with Select Patient, above.</p>
      </Empty>
    </div>
  );
}

function OfPatient({ PatNum }: { PatNum: number }) {
  const { history } = useRouter();
  const { missing } = useRights();
  const tell = useTell();
  const openPaper = useOpenPaper();
  const isNarrow = useMedia(upright);
  const [address, setAddress] = useAddress();
  const isFamily = address.family === "1";
  const answer = useApi(
    "getAccountModule",
    { Path: { PatNum }, Query: { IsFamily: isFamily, Entries: false, Parts: ["ServiceDateView"] } },
    { opens: PatNum },
  );
  const all = useLists("Prefs", "UserOdPrefs", "Defs", "DisplayFields", "Providers", "Clinics");
  const { lists } = all;
  const { savePdf, isSaving } = useSavePdf(PatNum, lists?.Defs ?? []);
  const { save: keep } = useSave("setUserOdPrefs");

  // On until somebody turns it off. A change holds here at once, whether or not it could be kept.
  const [chosen, setChosen] = useState<boolean | null>(null);
  const kept = lists?.UserOdPrefs.find(
    (one) => one.FkeyType === detailsKey.FkeyType && (one.Fkey ?? 0) === detailsKey.Fkey,
  );
  const hasDetails = chosen ?? (kept ? /^(1|true)$/i.test(kept.ValueString ?? "") : true);
  const showDetails = (is: boolean) => {
    setChosen(is);
    void keep({ Body: { Items: [{ ...detailsKey, ValueString: is ? "1" : "0" }] } }).then((saved) => {
      if (!saved.ok) tell({ kind: "danger", text: `Your choice could not be kept. ${troubleOf(saved.error).title}.` });
    });
  };

  const account = answer.data?.data;
  const items = account?.ServiceDateView?.Items;
  const rows = useMemo(() => serviceRows(items ?? []), [items]);
  const columns = useMemo((): readonly Column<ServiceRow>[] => {
    if (!lists) return [];
    const people = [...(account?.OtherPatients ?? []), ...(account?.Family?.Members ?? [])];
    const own = lists.DisplayFields.filter((one) => one.Category === "AccountModuleServiceDateView");
    const told: ServiceLists = {
      numbering: numberingOf(prefOf(lists.Prefs, "UseInternationalToothNumbers")),
      hasClinics: !isPrefOn(lists.Prefs, "EasyNoClinics"),
      fields: () =>
        own.length > 0 ? own.toSorted((one, other) => one.ItemOrder - other.ItemOrder) : usualServiceFields,
      provider: (ProvNum) => lists.Providers.find((one) => one.ProvNum === ProvNum)?.Abbr ?? "",
      clinic: (ClinicNum) => lists.Clinics.find((one) => one.ClinicNum === ClinicNum),
    };
    const known = serviceColumns({
      lists: told,
      people: new Map(people.map((one) => [one.PatNum ?? 0, one])),
      isFamily,
      hasDetails,
    });
    const who = isFamily && isNarrow ? known.find(({ id }) => id === "Patient") : undefined;
    return known.map((column) => {
      // On an upright tablet they give way to the amounts. In a family the name stands below the words then.
      if (column.id === "Prov" || column.id === "Patient") return { ...column, isExtra: isNarrow };
      if (column.id !== "Reference") return column;
      const show = (row: ServiceRow) => (
        <span className={isBelowProcedure(row) ? styles.below : undefined}>
          {column.text(row)}
          {who?.text(row) && <span className={styles.who}>{who.text(row)}</span>}
        </span>
      );
      return { ...column, show };
    });
  }, [lists, account, isFamily, hasDetails, isNarrow]);

  const error = answer.error ?? all.error;
  const readAgain = () => {
    all.refetch();
    void answer.refetch();
  };
  const isRead = Boolean(items && lists);
  const why = !isRead
    ? "The service dates are still being read."
    : rows.length === 0
      ? "There are no entries."
      : undefined;
  const choices = { Family: isFamily, Details: hasDetails };
  const print = () =>
    openPaper({
      paper: { ServiceDates: PatNum, ...choices },
      title,
      log: [{ Kind: "ServiceDateView" }],
    });
  return (
    <div className={styles.page}>
      <PageHead
        title={title}
        actions={
          <>
            <Button icon="print" why={why} onPress={print}>
              Print
            </Button>
            <Button why={why} busy={isSaving} onPress={() => void savePdf(choices)}>
              Save PDF to Images
            </Button>
            <MenuButton
              icon="more"
              iconOnly
              iconAfter={undefined}
              entries={[
                { text: "Refresh", onSelect: readAgain },
                {
                  text: "Setup Columns",
                  ...missing("Setup"),
                  onSelect: () => history.push("/setup/display-fields?view=AccountModuleServiceDateView"),
                },
              ]}
            >
              More
            </MenuButton>
          </>
        }
      >
        <Segments
          label="Whose entries"
          value={isFamily ? "family" : "patient"}
          segments={[
            { value: "patient", text: "Patient" },
            { value: "family", text: "Family" },
          ]}
          onChange={(next) => setAddress({ family: next === "family" ? "1" : undefined }, { replace: true })}
        />
        <CheckField label="Show detailed view" checked={hasDetails} onChange={showDetails} />
      </PageHead>
      {isRead && Boolean(error) && (
        <Bar kind="warning" actions={<Button onPress={readAgain}>Retry</Button>}>
          {`${troubleOf(error).title}. What you see may have changed since.`}
        </Bar>
      )}
      {isRead ? (
        <div className={styles.list}>
          <Grid
            key={isFamily ? "family" : "patient"}
            label={title}
            rows={rows}
            columns={columns}
            rowKey={keyOf}
            rowLook={serviceLook}
            isSum={isNoTransaction}
            keepsOrder
            startsAtEnd
            startsCompact
            empty="No entries."
          />
        </div>
      ) : error ? (
        <NotRead error={error} onRetry={readAgain} />
      ) : (
        <Loading>Reading the service dates</Loading>
      )}
    </div>
  );
}
