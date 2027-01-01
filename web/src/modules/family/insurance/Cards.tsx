// SPDX-License-Identifier: AGPL-3.0-or-later
// The cards of the patient's insurance: a coverage with its benefits, what belongs to it, pending insurance, a discount plan.
import { type ReactNode, useState } from "react";
import { useApi } from "../../../app/data";
import { useTell } from "../../../app/notice";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { type Blocked, Button } from "../../../ui/Button";
import { Card, Facts } from "../../../ui/Card";
import { useToday } from "../../../ui/dates";
import { Mark, type MarkKind, Meter } from "../../../ui/Mark";
import { MenuButton } from "../../../ui/Menu";
import { Nothing } from "../../../ui/States";
import type { PlanCard } from "../coverage";
import { unfinishedText } from "../plan/endings";
import { Value } from "../Value";
import { type Coverage, dayOrNever, type Line } from "./coverages";
import { faultSentence, faultText } from "./FamilyPanel";
import styles from "./Insurance.module.css";

const kinds: Readonly<Record<string, MarkKind>> = { Pending: "attention", Ended: "danger" };

const factsOf = (lines: readonly Line[]) =>
  lines.map(({ label, value, isAlert }) => ({
    name: label,
    value: value && <Value value={value} look={{ isAlert: isAlert ?? false }} />,
  }));

interface Shown {
  /** Why it is only shown, and not changed. */
  off?: Blocked | undefined;
}

const Marks = ({ marks }: { marks: readonly string[] }) =>
  marks.map((mark) => (
    <Mark key={mark} kind={kinds[mark] ?? "accent"}>
      {mark}
    </Mark>
  ));

const Tiles = ({ lines }: { lines: readonly Line[] }) => (
  <dl className={styles.tiles}>
    {lines.map(({ label, value }) => (
      <div key={label}>
        <dt>{label}</dt>
        <dd>{value}</dd>
      </div>
    ))}
  </dl>
);

const Lines = ({ lines }: { lines: readonly (Omit<Line, "value"> & { value: ReactNode })[] }) => (
  <dl className={styles.lines}>
    {lines.map(({ label, value, isAlert }) => (
      <div key={label}>
        <dt>{label}</dt>
        <dd className={isAlert ? styles.alert : ""}>{value}</dd>
      </div>
    ))}
  </dl>
);

function Benefits({ coverage: { period, figures, limits } }: { coverage: Coverage }) {
  const [isAll, setAll] = useState(false);
  return (
    <div className={styles.benefits}>
      <h3>{["Benefits", period].filter(Boolean).join(" · ")}</h3>
      {figures.length > 0 && <Tiles lines={figures} />}
      {figures.length + limits.length === 0 && <p className={styles.quiet}>No benefits entered.</p>}
      {isAll && <Lines lines={limits} />}
      {limits.length > 0 && (
        <div>
          <Button kind="link" onPress={() => setAll(!isAll)}>
            {isAll ? "Fewer benefits" : `All benefits (${figures.length + limits.length})`}
          </Button>
        </div>
      )}
    </div>
  );
}

const History = ({ coverage: { history } }: { coverage: Coverage }) =>
  history.length > 0 ? (
    <Lines lines={history.map((one) => ({ ...one, value: one.value || "No History" }))} />
  ) : (
    <p className={styles.quiet}>No code group is marked Show In History.</p>
  );

const Left = ({ left }: { left: PlanCard["left"] }) =>
  left ? (
    <Meter label="Annual maximum" text={left.text} value={left.used} max={1} />
  ) : (
    <p className={styles.quiet}>The plan has no annual maximum.</p>
  );

export interface CoverageDoing {
  history: (coverage: Coverage) => void;
  changes: (coverage: Coverage) => void;
  remaining: () => void;
  plan: (coverage: Coverage) => void;
  drop: (coverage: Coverage) => void;
  /** What was begun and never saved. */
  remove: (coverage: Coverage) => void;
}

/** With `isWhole` everything of the coverage is in its card, because another one stands beside it. */
export function CoverageCard({
  coverage,
  doing,
  isWhole,
  hasAmounts,
  off,
}: {
  coverage: Coverage;
  doing: CoverageDoing;
  isWhole: boolean;
  hasAmounts: boolean;
} & Shown) {
  const { title, marks, facts, isUnfinished } = coverage;
  if (isUnfinished)
    return (
      <Card
        title={title}
        icon="insurance"
        actions={
          <>
            <Marks marks={marks} />
            <Button onPress={() => doing.plan(coverage)}>Go on</Button>
            <Button onPress={() => doing.remove(coverage)} {...off}>
              Remove
            </Button>
          </>
        }
      >
        <p>{unfinishedText} Go on with it, or remove it: as it stands, estimates count with an empty plan.</p>
      </Card>
    );
  return (
    <Card
      title={title}
      icon="insurance"
      actions={
        <>
          <Marks marks={marks} />
          <Button onPress={() => doing.plan(coverage)}>Open plan</Button>
          <MenuButton
            icon="more"
            iconOnly
            entries={[
              { text: "Insurance history", icon: "history", onSelect: () => doing.history(coverage), ...off },
              { text: "Changes of this coverage", onSelect: () => doing.changes(coverage) },
              { text: "Drop", isDanger: true, onSelect: () => doing.drop(coverage), ...off },
            ]}
          >
            {`More for ${title}`}
          </MenuButton>
        </>
      }
    >
      <div className={styles.plan}>
        {isWhole && hasAmounts && <Left left={coverage.left} />}
        <div className={isWhole ? "" : styles.facts}>
          <Facts facts={factsOf(facts)} />
        </div>
        <Benefits coverage={coverage} />
        {isWhole && (
          <div className={styles.benefits}>
            <h3>Insurance history</h3>
            <History coverage={coverage} />
            <div>
              <Button onPress={() => doing.history(coverage)} {...off}>
                Edit history
              </Button>
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}

export const RemainingCard = ({
  coverage,
  onOpen,
  children,
}: {
  coverage: Coverage;
  onOpen: () => void;
  /** Instead of the amounts, while there are none. */
  children?: ReactNode;
}) => (
  <Card title="Insurance remaining" actions={<Button onPress={onOpen}>Details</Button>}>
    {children ?? (
      <div className={styles.plan}>
        <Left left={coverage.left} />
        <Lines lines={coverage.amounts.filter((one) => one.value)} />
      </div>
    )}
  </Card>
);

export const HistoryCard = ({ coverage, onOpen, off }: { coverage: Coverage; onOpen: () => void } & Shown) => (
  <Card
    title="Insurance history"
    actions={
      <Button onPress={onOpen} {...off}>
        Edit
      </Button>
    }
  >
    <History coverage={coverage} />
  </Card>
);

/** When somebody last asked the carrier, for each coverage. */
export function VerifiedCard({ PatNum, coverages, off }: { PatNum: number; coverages: readonly Coverage[] } & Shown) {
  return (
    <Card title="Last verified">
      <div className={styles.plan}>
        {coverages.map((one) => (
          <Verified key={one.PatPlanNum} {...{ PatNum, off }} coverage={one} hasName={coverages.length > 1} />
        ))}
      </div>
    </Card>
  );
}

function Verified({
  PatNum,
  coverage,
  hasName,
  off,
}: { PatNum: number; coverage: Coverage; hasName: boolean } & Shown) {
  const { PlanNum, PatPlanNum, title } = coverage;
  const today = useToday();
  const tell = useTell();
  const needs = useRights().missing("InsuranceVerification");
  const read = useApi("getInsPlanEdit", { Path: { PlanNum }, Query: { PatPlanNum } }, { shown: { PatNums: [PatNum] } });
  const { save, isSaving } = useSave("saveInsPlanEdit", { record: "the insurance" });
  if (!read.data)
    return read.isError ? (
      <Nothing
        action={
          <Button kind="subtle" onPress={() => void read.refetch()}>
            Retry
          </Button>
        }
      >
        {`This cannot be shown now. ${faultSentence(read.error)}`}
      </Nothing>
    ) : (
      <p className={styles.quiet}>Loading...</p>
    );
  const { data, etag } = read.data;
  const now = async (name: "DateEligibilityVerified" | "DateBenefitsVerified") => {
    const saved = await save({ Body: { PlanNum, PatPlanNum, [name]: today } }, { etag });
    if (!saved.ok) tell({ kind: "danger", text: faultText(saved.error) });
    void read.refetch();
  };
  const row = (label: string, name: "DateEligibilityVerified" | "DateBenefitsVerified") => ({
    label,
    value: (
      <>
        {dayOrNever(data[name])}
        <Button
          busy={isSaving}
          {...needs}
          {...(data[name] === today && { why: "Verified today." })}
          {...off}
          onPress={() => void now(name)}
        >
          {`${label} now`}
        </Button>
      </>
    ),
  });
  return (
    <div className={styles.benefits}>
      {hasName && <h3>{title}</h3>}
      <Lines lines={[row("Eligibility", "DateEligibilityVerified"), row("Benefits", "DateBenefitsVerified")]} />
    </div>
  );
}

export const PendingCard = ({
  pending,
  onOpen,
  off,
}: {
  pending: readonly PlanCard[];
  onOpen: (InsPendingNum: number) => void;
} & Shown) => (
  <Card title="Pending Ins" icon="insurance">
    <div className={styles.plan}>
      <p className={styles.quiet}>Entered by the patient. It is not used for estimates or claims.</p>
      {pending.map(({ key, title, rows }) => (
        <div key={key} className={styles.benefits}>
          <h3>{title}</h3>
          <Facts facts={factsOf(rows)} />
          <div>
            <Button onPress={() => onOpen(Number(key.replace("pending ", "")))} {...off}>
              Review
            </Button>
          </div>
        </div>
      ))}
    </div>
  </Card>
);

export function DiscountCard({
  plan,
  onEdit,
  onDrop,
  off,
}: {
  plan: PlanCard;
  onEdit: () => void;
  onDrop: () => void;
} & Shown) {
  const isCount = ({ value }: Line) => /^\d+$/.test(value);
  return (
    <Card
      title={plan.title}
      icon="insurance"
      actions={
        <>
          <Marks marks={plan.marks} />
          <Button icon="edit" onPress={onEdit} {...off}>
            Edit
          </Button>
          <Button kind="danger" onPress={onDrop} {...off}>
            Drop
          </Button>
        </>
      }
    >
      <div className={styles.plan}>
        <div className={styles.facts}>
          <Facts facts={factsOf(plan.rows.filter((one) => !isCount(one)))} />
        </div>
        {plan.rows.some(isCount) && (
          <div className={styles.benefits}>
            <h3>Frequency limitations</h3>
            <Tiles lines={plan.rows.filter(isCount)} />
          </div>
        )}
      </div>
    </Card>
  );
}
