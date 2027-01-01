// SPDX-License-Identifier: AGPL-3.0-or-later
// The screening groups of some days (FormScreenGroups).

import { useState } from "react";
import { useAddress } from "../../app/address";
import { useApi } from "../../app/data";
import { NotRead } from "../../app/NotRead";
import { Button } from "../../ui/Button";
import { PageHead } from "../../ui/Card";
import { DateField } from "../../ui/DateField";
import { addDays, shortDate, useToday } from "../../ui/dates";
import type { Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import { Loading } from "../../ui/States";
import { ifRead } from "../../ui/wrong";
import styles from "./Screenings.module.css";
import type { Group } from "./screening";

const columns: readonly Column<Group>[] = [
  {
    id: "date",
    head: "Date",
    width: 84,
    text: ({ SGDate }) => shortDate(SGDate),
    sortBy: ({ SGDate }) => SGDate ?? "",
  },
  { id: "description", head: "Description", width: 180, grow: 2, text: ({ Description }) => Description ?? "" },
  { id: "screener", head: "Screener", width: 120, grow: 1, text: ({ ProvName }) => ProvName ?? "" },
  { id: "school", head: "School", width: 120, grow: 1, text: ({ GradeSchool }) => GradeSchool ?? "" },
];

export function GroupsPage() {
  const today = useToday();
  const [{ from: wantedFrom, to: wantedTo }, setAddress] = useAddress();
  const from = wantedFrom ?? today;
  const to = wantedTo ?? today;
  const [fault, setFault] = useState<string | null>(null);
  const show = (DateFrom: string, DateTo: string) =>
    setAddress(
      { from: DateFrom === today ? undefined : DateFrom, to: DateTo === today ? undefined : DateTo },
      { replace: true },
    );
  const answer = useApi(
    "listScreenGroups",
    { Query: { DateFrom: from, DateTo: to, Limit: 1_000 } },
    { isOn: from <= to, keepsLast: true, old: { types: ["screengroup.*"] } },
  );
  const rows = answer.data?.data.Items ?? [];
  const open = (group: string) => setAddress({ group });
  return (
    <div className={styles.page}>
      <PageHead
        title="Public Health Screening"
        actions={
          <Button kind="primary" icon="add" onPress={() => open("new")}>
            Add
          </Button>
        }
      />
      <div className={styles.filters}>
        <DateField
          label="From"
          value={from}
          fault={fault ?? (from > to ? "After the last day" : null)}
          onChange={(day, wrong) => {
            setFault(wrong);
            if (day) show(day, to);
          }}
        />
        <DateField label="To" value={to} onChange={ifRead((day) => day && show(from, day))} />
        {/* Both move from the first day, as one looks at single days. */}
        <Button icon="left" iconOnly onPress={() => show(addDays(from, -1), addDays(from, -1))}>
          Day before
        </Button>
        <Button onPress={() => show(today, today)}>Today</Button>
        <Button icon="right" iconOnly onPress={() => show(addDays(from, 1), addDays(from, 1))}>
          Next day
        </Button>
      </div>
      {answer.data ? (
        <div className={styles.list} aria-busy={answer.isPlaceholderData}>
          <Grid
            label="Screening Groups"
            rows={rows}
            columns={columns}
            rowKey={({ ScreenGroupNum }) => ScreenGroupNum ?? 0}
            onOpen={({ ScreenGroupNum }) => open(String(ScreenGroupNum))}
            menu={([one]) =>
              one ? [{ text: "Open", keys: "Enter", onSelect: () => open(String(one.ScreenGroupNum)) }] : []
            }
            empty="No screening in these days."
          />
        </div>
      ) : answer.error ? (
        <NotRead error={answer.error} onRetry={() => void answer.refetch()} />
      ) : (
        <Loading />
      )}
    </div>
  );
}
