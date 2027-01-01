// SPDX-License-Identifier: AGPL-3.0-or-later
// The two lists on top: the patient's plans, and the preauthorizations.
import { useMemo } from "react";
import { nameOf } from "../../app/patient";
import { shortDate } from "../../ui/dates";
import type { Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import type { Key } from "../../ui/grid/select";
import { isSaved, type Plan, type PreAuth } from "./answers";
import { Later, laterEntry } from "./Later";
import type { Lists } from "./lists";
import { chosenInstead, dayOf, planColumns } from "./plans";
import styles from "./TreatmentPlan.module.css";

const planKey = (plan: Plan) => plan.TreatPlanNum;

export function Plans({
  plans,
  chosen,
  onChoose,
  onOpen,
}: {
  plans: readonly Plan[];
  chosen: number | undefined;
  onChoose: (TreatPlanNum: number) => void;
  onOpen: (plan: Plan) => void;
}) {
  const columns = useMemo((): readonly Column<Plan>[] => {
    const { hasDeclined, hasResponsible } = planColumns(plans);
    const date = (plan: Plan) => (isSaved(plan) ? plan.DateTP : null);
    const declined = (plan: Plan) => dayOf(plan.DateTDeclined);
    return [
      { id: "date", head: "Date", width: 82, text: (plan) => shortDate(date(plan)), sortBy: date },
      { id: "status", head: "Status", width: 62, text: (plan) => plan.TPStatus },
      { id: "heading", head: "Heading", width: 165, grow: 1, text: (plan) => plan.Heading },
      { id: "signed", head: "Signed", width: 60, align: "center", text: (plan) => (plan.IsSignedByPatient ? "X" : "") },
      ...(hasDeclined
        ? ([
            {
              id: "declined",
              head: "Declined",
              width: 82,
              text: (plan) => shortDate(declined(plan)),
              sortBy: declined,
            },
            { id: "chose", head: "Chose", width: 150, text: (plan) => chosenInstead(plan, plans) },
          ] satisfies Column<Plan>[])
        : []),
      ...(hasResponsible
        ? ([
            {
              id: "responsible",
              head: "Resp Party",
              width: 120,
              text: (plan) => (plan.ResponsPartyName ? nameOf(plan.ResponsPartyName) : ""),
            },
          ] satisfies Column<Plan>[])
        : []),
    ];
  }, [plans]);
  const selected = useMemo(() => new Set<Key>(chosen === undefined ? [] : [chosen]), [chosen]);
  return (
    <section className={styles.plans} aria-labelledby="treatment-plans">
      <div className={styles.line}>
        <h2 id="treatment-plans">Treatment Plans</h2>
        <span className={styles.space} />
        <Later icon="add">New TP</Later>
      </div>
      <Grid
        label="Treatment Plans"
        rows={plans}
        columns={columns}
        rowKey={planKey}
        selected={selected}
        onSelect={([key]) => key !== undefined && onChoose(Number(key))}
        onOpen={onOpen}
        menu={([plan]) => (plan ? [{ text: "Open", icon: "open", keys: "Enter", onSelect: () => onOpen(plan) }] : [])}
        empty="No treatment plans."
      />
    </section>
  );
}

const preAuthKey = (one: PreAuth) => one.ClaimNum;
/** They go with a clearing house that isn't there in Canada. */
const attachments = ["Snip Attachment", "Select Attachment", "Paste Attachment(s)", "View Sent Attachments"];

export function PreAuths({
  preAuths,
  lists,
  selected,
  onSelect,
  onOpen,
}: {
  preAuths: readonly PreAuth[];
  lists: Lists;
  selected: ReadonlySet<Key>;
  onSelect: (one: PreAuth) => void;
  onOpen: (one: PreAuth) => void;
}) {
  const columns = useMemo(
    (): readonly Column<PreAuth>[] => [
      {
        id: "sent",
        head: "Date Sent",
        width: 82,
        text: (one) => shortDate(one.DateSent),
        sortBy: (one) => one.DateSent,
      },
      { id: "carrier", head: "Carrier", width: 90, grow: 1, text: (one) => lists.carrier(one.CarrierNum) ?? "Unknown" },
      { id: "status", head: "Status", width: 56, align: "center", text: (one) => one.ClaimStatus },
    ],
    [lists],
  );
  return (
    <Grid
      label="Pre Authorizations"
      rows={preAuths}
      columns={columns}
      rowKey={preAuthKey}
      selected={selected}
      onSelect={([key]) => {
        const one = preAuths.find((preAuth) => preAuth.ClaimNum === key);
        if (one) onSelect(one);
      }}
      onOpen={onOpen}
      menu={([one]) =>
        one
          ? [
              { text: "Open the claim", icon: "open", keys: "Enter", onSelect: () => onOpen(one) },
              ...(lists.isCanada ? [] : (["line"] as const)),
              ...(lists.isCanada ? [] : attachments.map((name) => laterEntry(name))),
            ]
          : []
      }
      empty="None."
    />
  );
}
