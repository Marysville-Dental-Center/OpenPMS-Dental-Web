// SPDX-License-Identifier: AGPL-3.0-or-later
// Insurance remaining: what each coverage has paid this year, what is pending and what is left, and how many services are still paid for.
import { useApi } from "../../../app/data";
import { Link } from "../../../app/Link";
import { elsewhere } from "../../../app/otherProgram";
import { addressFor } from "../../../app/places";
import { Facts } from "../../../ui/Card";
import { useToday } from "../../../ui/dates";
import { Panel, Section } from "../../../ui/Panel";
import { Loading, Nothing } from "../../../ui/States";
import { Adjustments } from "./Adjustments";
import { coveragesOf, serviceLimits } from "./coverages";
import { FamilyPanel, type Given, NotNow, type OfPatient, useLeave } from "./FamilyPanel";
import styles from "./Insurance.module.css";

const title = "Insurance remaining";

/** `isAway`: it stands beside a page that isn't the patient's insurance, so it leads there. */
export const RemainingPanel = ({ PatNum, onClose, isAway = false }: OfPatient & { isAway?: boolean }) => (
  <FamilyPanel PatNum={PatNum} title={title} onClose={onClose}>
    {(given) => <Shown {...given} isAway={isAway} />}
  </FamilyPanel>
);

export const useSummary = ({ PatNum, Covers }: Given["answer"]) =>
  useApi(
    "getPatientInsuranceSummary",
    { Query: { PatNum } },
    { old: { as: "getFamilyModule" }, shown: { PatNums: Covers } },
  );

function Shown({ answer, lists, onClose, isAway }: Given & { isAway: boolean }) {
  const { PatNum } = answer;
  const today = useToday();
  const off = lists.isFamilyElsewhere ? { why: elsewhere } : undefined;
  const summary = useSummary(answer);
  const items = summary.data?.data.Items;
  const coverages = coveragesOf(answer, items, lists, today);
  const page = isAway ? addressFor("patient-insurance", "", PatNum) : null;
  return (
    <Panel title={title} about={page && <Link to={page}>All of insurance</Link>} onClose={useLeave(onClose)}>
      {summary.isPending && <Loading />}
      {summary.isError && <NotNow error={summary.error} onRetry={() => void summary.refetch()} />}
      {items && coverages.length === 0 && <Nothing>No insurance.</Nothing>}
      {items &&
        coverages.map((one) => {
          const item = items.find(({ PatPlan }) => PatPlan.PatPlanNum === one.PatPlanNum);
          // Each plan has these parts: their names say of which one.
          const whose = one.marks[0] || one.title;
          const limits = item ? serviceLimits(item, lists) : [];
          return (
            <Section key={one.PatPlanNum} title={[one.marks[0], one.title].filter(Boolean).join(": ")}>
              <Facts facts={one.amounts.map(({ label, value }) => ({ name: label, value }))} />
              {limits.length > 0 && (
                <Section title={`Services, ${whose}`} level={4}>
                  <ul className={styles.lines}>
                    {limits.map(({ key, category, quantity, used, left }) => (
                      <li key={key}>
                        <span>{category}</span>
                        <span>{`${left} of ${quantity} left, ${used} used`}</span>
                      </li>
                    ))}
                  </ul>
                </Section>
              )}
              <Adjustments PatNum={PatNum} coverage={one} whose={whose} off={off} />
            </Section>
          );
        })}
    </Panel>
  );
}
