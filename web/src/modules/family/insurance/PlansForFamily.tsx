// SPDX-License-Identifier: AGPL-3.0-or-later
// Plans for family, and the history of what was changed on a coverage: two lists beside the page.
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { useLists } from "../../../app/lists";
import { Button } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { addMonths, type Day, useToday } from "../../../ui/dates";
import { Fields } from "../../../ui/Field";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import { Panel } from "../../../ui/Panel";
import { Loading } from "../../../ui/States";
import { planAddress } from "../plan/opened";
import { date, dateTime, nameLF, spaced } from "../words";
import type { Coverage } from "./coverages";
import { NotNow, type OfPatient } from "./FamilyPanel";

type Plan = Schemas["InsPlanToChoose"];

const plans: readonly Column<Plan>[] = [
  {
    id: "subscriber",
    head: "Subscriber",
    width: 130,
    grow: 2,
    text: (one) => (one.SubscriberName ? nameLF(one.SubscriberName) : ""),
  },
  { id: "carrier", head: "Ins Carrier", width: 110, grow: 2, text: (one) => one.CarrierName },
  {
    id: "effective",
    head: "Date Effect.",
    width: 92,
    text: (one) => date(one.DateEffective),
    sortBy: (one) => one.DateEffective ?? null,
  },
  {
    id: "term",
    head: "Date Term.",
    width: 92,
    text: (one) => date(one.DateTerm),
    sortBy: (one) => one.DateTerm ?? null,
  },
  {
    id: "used",
    head: "Used By",
    width: 72,
    align: "right",
    text: (one) => String(one.PatPlanCount),
    sortBy: (one) => one.PatPlanCount,
  },
];

export function PlansForFamily({ PatNum, onClose }: OfPatient) {
  const read = useApi("getInsPlansToChoose", { Path: { PatNum }, Query: {} });
  const rows = read.data?.data.InsSubs;
  const router = useRouter();
  const openPlan = ({ PlanNum, InsSubNum }: Plan) => router.history.push(planAddress(PlanNum, { InsSubNum }));
  return (
    <Panel title="Plans for family" isWide onClose={onClose}>
      {rows ? (
        <Grid
          label="Plans for family"
          rows={rows}
          columns={plans}
          rowKey={(one) => one.InsSubNum}
          onOpen={openPlan}
          menu={([one]) => (one ? [{ text: "Open plan", onSelect: () => openPlan(one) }] : [])}
          empty="No insurance plans in this family."
        />
      ) : read.isError ? (
        <NotNow error={read.error} onRetry={() => void read.refetch()} />
      ) : (
        <Loading />
      )}
    </Panel>
  );
}

type Change = Schemas["PatPlanChange"];

const atOnce = 200;

export function CoverageChanges({
  coverage,
  onClose,
}: {
  coverage: Pick<Coverage, "PatPlanNum" | "title">;
  onClose: () => void;
}) {
  const { PatPlanNum } = coverage;
  const today = useToday();
  const [from, setFrom] = useState<Day | null>(() => addMonths(today, -1));
  const [to, setTo] = useState<Day | null>(today);
  const [Limit, setLimit] = useState(atOnce);
  const { lists } = useLists("Userods");
  const read = useApi(
    "listPatPlanChanges",
    { Path: { PatPlanNum }, Query: { ...(from && { DateFrom: from }), ...(to && { DateTo: to }), Limit } },
    { keepsLast: true },
  );
  const answer = read.data?.data;
  const userOf = ({ UserNum }: Change) =>
    lists?.Userods.find((one) => one.UserNum === UserNum)?.UserName ?? (UserNum ? `Unknown(${UserNum})` : "");
  const columns: readonly Column<Change>[] = [
    {
      id: "date",
      head: "Log Date",
      width: 164,
      text: (one) => dateTime(one.DateTStamp),
      sortBy: (one) => one.DateTStamp ?? null,
    },
    { id: "user", head: "User", width: 90, text: userOf },
    { id: "type", head: "LogType", width: 84, text: (one) => spaced(one.LogType ?? "") },
    { id: "key", head: "Key", width: 84, align: "right", text: (one) => String(one.FKey ?? "") },
    {
      id: "description",
      head: "Description",
      width: 130,
      grow: 1,
      isWrapped: true,
      text: (one) => one.Description ?? "",
    },
    { id: "field", head: "Field", width: 110, text: (one) => spaced(one.FieldName ?? "") },
    { id: "before", head: "Before", width: 110, grow: 1, isWrapped: true, text: (one) => one.OldValue ?? "" },
    { id: "after", head: "After", width: 110, grow: 1, isWrapped: true, text: (one) => one.NewValue ?? "" },
  ];
  const count = answer?.Count ?? 0;
  return (
    <Panel title="Changes of this coverage" about={coverage.title} isWide onClose={onClose}>
      <Fields>
        <DateField label="From" value={from} onChange={(value, wrong) => wrong === null && setFrom(value)} />
        <DateField label="To" value={to} onChange={(value, wrong) => wrong === null && setTo(value)} />
      </Fields>
      {answer ? (
        <Grid
          label="Changes of this coverage"
          rows={answer.Items}
          columns={columns}
          rowKey={(one) => one.InsEditPatLogNum ?? 0}
          empty="Nothing was changed in this time."
        />
      ) : read.isError ? (
        <NotNow error={read.error} onRetry={() => void read.refetch()} />
      ) : (
        <Loading />
      )}
      {answer && count > answer.Items.length && (
        <div>
          <Button onPress={() => setLimit((now) => Math.min(1000, now + atOnce))}>
            {`Show more (${answer.Items.length} of ${count})`}
          </Button>
        </div>
      )}
    </Panel>
  );
}
