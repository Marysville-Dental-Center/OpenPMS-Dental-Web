// SPDX-License-Identifier: AGPL-3.0-or-later
// The practice's insurance plans, to take one of them instead of the plan that is open.
import { useState } from "react";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { useSettled } from "../../../app/usePatientSearch";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { CheckField, Fields, TextField } from "../../../ui/Field";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import { Loading } from "../../../ui/States";
import { NotNow } from "../insurance/FamilyPanel";
import styles from "./Plan.module.css";

type Plan = Schemas["InsPlanShown"];

const columns: readonly Column<Plan>[] = [
  { id: "employer", head: "Employer", width: 130, grow: 2, isWrapped: true, text: (one) => one.EmpName ?? "" },
  { id: "carrier", head: "Carrier", width: 140, grow: 2, isWrapped: true, text: (one) => one.CarrierName },
  { id: "phone", head: "Phone", width: 110, text: (one) => one.Phone },
  { id: "address", head: "Address", width: 130, grow: 1, text: (one) => one.Address },
  { id: "city", head: "City", width: 90, text: (one) => one.City },
  { id: "state", head: "ST", width: 44, text: (one) => one.State },
  { id: "zip", head: "Zip", width: 64, text: (one) => one.Zip },
  { id: "groupnum", head: "Group#", width: 110, isWrapped: true, text: (one) => one.GroupNum },
  { id: "groupname", head: "Group Name", width: 120, grow: 1, isWrapped: true, text: (one) => one.GroupName },
  { id: "elect", head: "ElectID", width: 72, text: (one) => one.ElectID },
  {
    id: "subscribers",
    head: "Subs",
    width: 56,
    align: "right",
    text: (one) => String(one.SubscriberCount),
    sortBy: (one) => one.SubscriberCount,
  },
];

const atOnce = 200;

export function PickPlan({
  begin,
  onPick,
  onBlank,
  onCancel,
}: {
  /** What the form has already: the list begins with the plans of this employer and carrier. */
  begin: { EmpName: string; CarrierName: string };
  onPick: (plan: Plan) => Promise<void> | void;
  /** Where there is a plan already, an empty one in its place. */
  onBlank?: () => void;
  onCancel: () => void;
}) {
  const [asked, setAsked] = useState({ ...begin, GroupName: "", GroupNum: "", WithHidden: false });
  const [Limit, setLimit] = useState(atOnce);
  const [chosen, setChosen] = useState<ReadonlySet<string | number>>(new Set());
  const [isReading, setReading] = useState(false);
  const settled = useSettled(asked);
  const Query = Object.fromEntries(Object.entries(settled).filter(([, value]) => value !== "" && value !== false));
  const read = useApi("listInsPlansShown", { Query: { ...Query, Limit } }, { keepsLast: true });
  const answer = read.data?.data;
  // Only what the list still shows.
  const plan = answer?.Items.find((one) => chosen.has(one.PlanNum));
  const pick = async (plan: Plan) => {
    setReading(true);
    await onPick(plan);
    setReading(false);
  };
  const text = (name: "EmpName" | "CarrierName" | "GroupName" | "GroupNum", label: string) => (
    <TextField
      label={label}
      value={asked[name]}
      onChange={(value) => {
        setLimit(atOnce);
        setAsked((now) => ({ ...now, [name]: value }));
      }}
    />
  );
  return (
    <Card
      title="Insurance Plans"
      icon="insurance"
      actions={
        <>
          <Button
            kind="primary"
            busy={isReading}
            {...(!plan && { why: "Please select a plan first." })}
            onPress={() => plan && void pick(plan)}
          >
            Use this plan
          </Button>
          {onBlank && <Button onPress={onBlank}>Blank Plan</Button>}
          <Button onPress={onCancel}>Cancel</Button>
        </>
      }
    >
      <div className={styles.list}>
        <div className={styles.stack}>
          <Fields columns={4}>
            {text("EmpName", "Employer")}
            {text("CarrierName", "Carrier")}
            {text("GroupName", "Group Name")}
            {text("GroupNum", "Group Num")}
          </Fields>
          <CheckField
            label="Show Hidden"
            checked={asked.WithHidden}
            onChange={(WithHidden) => setAsked((now) => ({ ...now, WithHidden }))}
          />
        </div>
        {answer ? (
          <Grid
            label="Insurance Plans"
            rows={answer.Items}
            columns={columns}
            rowKey={(one) => one.PlanNum}
            selection="one"
            selected={chosen}
            onSelect={setChosen}
            onOpen={(one) => void pick(one)}
            empty="No plan fits."
          />
        ) : read.isError ? (
          <NotNow error={read.error} onRetry={() => void read.refetch()} />
        ) : (
          <Loading />
        )}
      </div>
      {answer && answer.Count > answer.Items.length && (
        <p className={styles.quiet}>
          {`The first ${answer.Items.length} of ${answer.Count}. `}
          <Button kind="link" onPress={() => setLimit((now) => now + atOnce)}>
            Show more
          </Button>
        </p>
      )}
    </Card>
  );
}
