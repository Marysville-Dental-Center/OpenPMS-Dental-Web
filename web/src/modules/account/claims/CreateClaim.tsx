// SPDX-License-Identifier: AGPL-3.0-or-later
// Create New Claim: the plan and the relationship, for a claim that is neither primary, secondary nor medical.
import { useState } from "react";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { troubleOf } from "../../../app/problems";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { CheckField, RadioField } from "../../../ui/Field";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import { Panel } from "../../../ui/Panel";
import { Failed, Loading } from "../../../ui/States";
import styles from "./Claim.module.css";
import { relationChoices } from "./claim-facts";
import type { OtherPlan } from "./new-claim";
import { choosePlan, type PlanRow, planRows } from "./other-plan";

const columns: readonly Column<PlanRow>[] = [
  { id: "Plan", head: "Plan", width: 70, text: (row) => row.use },
  { id: "Subscriber", head: "Subscriber", width: 100, grow: 1, text: (row) => row.subscriber },
  { id: "Ins Carrier", head: "Ins Carrier", width: 110, grow: 1, text: (row) => row.carrier },
  { id: "Date Effect.", head: "Date Effect.", width: 84, text: (row) => row.effective },
  { id: "Date Term.", head: "Date Term.", width: 84, text: (row) => row.term },
];
const keyOf = (row: PlanRow) => row.key;

export function CreateClaim({
  PatNum,
  onChoose,
  onClose,
}: {
  PatNum: number;
  /** Makes the claim. The answer says why there is none. */
  onChoose: (other: OtherPlan) => Promise<string | null>;
  onClose: () => void;
}) {
  const { data, error, refetch } = useApi("getInsPlansToChoose", { Path: { PatNum } });
  const [hasUnused, setUnused] = useState(false);
  const [plan, setPlan] = useState<number | null>(null);
  const [typed, setTyped] = useState<Schemas["Relat"] | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [isBusy, setBusy] = useState(false);
  const rows = data ? planRows(data.data, { hasUnused }) : [];
  const chosen = rows.find((row) => row.key === plan);
  // For one of the patient's own plans it is known.
  const known = data?.data.PatPlans.find((one) => one.InsSubNum === plan)?.Relationship;
  const relation = typed ?? known ?? null;

  const make = async (row = chosen) => {
    if (isBusy) return;
    const answer = choosePlan(row?.plan, relation ?? undefined);
    if ("refusal" in answer) return setMessage(answer.refusal);
    setMessage(null);
    setBusy(true);
    setMessage(await onChoose(answer.other));
    setBusy(false);
  };
  const trouble = error && !data ? troubleOf(error) : null;
  return (
    <Panel
      title="Create New Claim"
      onClose={onClose}
      message={
        message && (
          <Bar kind="danger" onClose={() => setMessage(null)}>
            {message}
          </Bar>
        )
      }
      buttons={
        <>
          <Button kind="primary" busy={isBusy} onPress={() => void make()}>
            OK
          </Button>
          <Button onPress={onClose}>Cancel</Button>
        </>
      }
    >
      {trouble ? (
        <Failed title={trouble.title} request={trouble.request} onRetry={() => void refetch()}>
          <p>{trouble.text}</p>
        </Failed>
      ) : !data ? (
        <Loading />
      ) : (
        <div className={styles.panel}>
          <Grid
            label="Insurance Plans"
            rows={rows}
            columns={columns}
            rowKey={keyOf}
            selected={new Set(plan === null ? [] : [plan])}
            onSelect={(keys) => {
              const [key] = keys;
              setPlan(typeof key === "number" ? key : null);
            }}
            onOpen={(row) => setPlan(row.key)}
            empty={<p className={styles.quiet}>The patient has no insurance plan.</p>}
          />
          <CheckField
            label="Show plans for family which are not in use by the current patient."
            checked={hasUnused}
            onChange={setUnused}
          />
          <RadioField
            label="Relationship to Subscriber"
            value={relation}
            choices={relationChoices}
            onChange={setTyped}
          />
        </div>
      )}
    </Panel>
  );
}
