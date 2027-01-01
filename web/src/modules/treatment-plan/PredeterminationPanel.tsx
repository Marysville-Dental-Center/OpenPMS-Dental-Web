// SPDX-License-Identifier: AGPL-3.0-or-later
// The predeterminations of a patient: which to send, what is sent, and what the payer answered and until when it holds.
import { useState } from "react";
import { useRights } from "../../app/rights";
import { Bar } from "../../ui/Bar";
import { Button, blockedText } from "../../ui/Button";
import { shortDate } from "../../ui/dates";
import { CheckField } from "../../ui/Field";
import { Mark } from "../../ui/Mark";
import { showMoney } from "../../ui/money";
import { Panel, Section } from "../../ui/Panel";
import { notHere } from "./actions";
import type { Predetermination, Screen } from "./answers";
import type { Lists } from "./lists";
import { usePreAuthorizing } from "./preAuthorizing";
import { decisionFor, type PredetRow, predetLists, useDecide } from "./predetermination";
import { Read, Trouble } from "./Read";
import { useLists, usePredeterminations, useScreen } from "./reading";
import type { NotDone } from "./sending";
import styles from "./TreatmentPlan.module.css";
import { WithdrawForm } from "./WithdrawForm";

const title = "Predeterminations";

export function PredeterminationPanel({
  PatNum,
  TreatPlanNum,
  onClose,
}: {
  PatNum: number;
  /** The plan that shows, whose procedures aren't said to be on another. */
  TreatPlanNum: number | null;
  onClose: () => void;
}) {
  const { lists, error, retry } = useLists();
  const reading = useScreen(PatNum, null, { isBeside: true });
  const read = usePredeterminations(PatNum);
  const { screen } = reading;
  return (
    <Panel title={title} onClose={onClose} buttons={<Button why={notHere}>Create Preauth Now</Button>}>
      <Read
        data={screen && lists && read.states ? { screen, lists, states: read.states } : undefined}
        error={reading.error ?? error ?? read.error}
        retry={() => {
          reading.retry();
          read.retry();
          if (error) retry();
        }}
        gone="There is no such patient."
      >
        {(all) => <Parts {...all} TreatPlanNum={TreatPlanNum} today={reading.today} />}
      </Read>
    </Panel>
  );
}

const nameOf = (row: PredetRow) => [row.tooth, row.name].filter(Boolean).join(" ");

function Parts({
  screen,
  lists,
  states,
  TreatPlanNum,
  today,
}: {
  screen: Screen;
  lists: Lists;
  states: ReadonlyMap<number, Predetermination>;
  TreatPlanNum: number | null;
  today: string;
}) {
  const rights = useRights();
  const { decide, isSaving } = useDecide(screen.PatNum);
  const [trouble, setTrouble] = useState<NotDone | null>(null);
  const { preAuthorize, isSaving: isAsking } = usePreAuthorizing(screen.PatNum, lists);
  const [withdrawn, setWithdrawn] = useState<PredetRow | null>(null);
  const withdrawnState = withdrawn && states.get(withdrawn.ProcNum);
  const [isAll, setAll] = useState(false);
  const shown = screen.TreatPlans.find((plan) => plan.TreatPlanNum === TreatPlanNum);
  const { toSend, sent, answered } = predetLists(screen.TreatPlans, shown, states, lists, today);
  const needs = blockedText(rights.missing("PredeterminationDecide"));
  const first = toSend.filter((row) => row.kind !== "none");
  const rest = toSend.length - first.length;
  const change = async (row: PredetRow) => {
    const Decision = decisionFor(row.kind);
    if (!Decision || isSaving) return;
    const done = await decide(Decision, [row.ProcNum]);
    setTrouble(done.is === "done" ? null : done);
  };
  return (
    <>
      <Trouble of={trouble} />
      {screen.PatPlans.length === 0 && (
        <Bar kind="info">The patient has no dental insurance, so there is no payer to ask.</Bar>
      )}
      <Section title="Which to send">
        {needs && <Bar kind="info">{needs}</Bar>}
        {toSend.length === 0 && <p className={styles.quiet}>No planned procedures.</p>}
        <ul className={styles.predets}>
          {(isAll ? toSend : first).map((row) => (
            <li key={row.ProcNum}>
              <CheckField
                label={nameOf(row)}
                checked={row.isOn}
                readOnly={Boolean(needs) || row.why !== null}
                onChange={() => void change(row)}
              />
              {row.badge && <Mark kind={row.kind === "inDoubt" ? "danger" : "accent"}>{row.badge}</Mark>}
              <Facts row={row} />
              {(row.kind === "inDoubt" || row.kind === "byHand" || row.why) && (
                <p className={styles.quiet}>{row.hint}</p>
              )}
            </li>
          ))}
        </ul>
        {rest > 0 && (
          <Button kind="subtle" aria={{ "aria-expanded": isAll }} onPress={() => setAll(!isAll)}>
            {isAll ? "Show only what somebody wants" : `Show all (${rest} more)`}
          </Button>
        )}
        <p className={styles.quiet}>
          What is switched on is sent by the Windows app, when somebody next signs in there.
        </p>
      </Section>
      {sent.length > 0 && (
        <Section title="Sent">
          <ul className={styles.predets}>
            {sent.map((row) => (
              <li key={row.ProcNum}>
                <strong>{nameOf(row)}</strong>
                <Mark>{row.badge}</Mark>
                <Button why={needs} onPress={() => setWithdrawn(row)}>
                  Withdraw
                </Button>
                <Facts row={row} />
                <p className={styles.quiet}>{row.hint}</p>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {answered.length > 0 && (
        <Section title="Answered">
          <ul className={styles.predets}>
            {answered.map((row) => (
              <li key={row.ProcNum}>
                <strong>{nameOf(row)}</strong>
                <Mark kind={row.kind === "lapsed" ? "attention" : "good"}>{row.badge}</Mark>
                {row.kind === "lapsed" && (
                  <Button
                    {...rights.missing("ClaimView")}
                    {...(!row.isPlanned && { why: "The procedure is on no current plan any more." })}
                    busy={isAsking}
                    onPress={() => void preAuthorize([{ ProcNum: row.ProcNum, ownerNum: null }])}
                  >
                    Ask again
                  </Button>
                )}
                <Facts row={row} />
                <p>
                  {row.planPays !== null && (
                    <>
                      Plan pays <strong>${showMoney(row.planPays)}</strong>{" "}
                    </>
                  )}
                  {row.patientPays !== null && (
                    <>
                      Patient pays <strong>${showMoney(row.patientPays)}</strong>{" "}
                    </>
                  )}
                  {row.kind === "answered" && row.lapses && (
                    <span className={styles.quiet}>Lapses on {shortDate(row.lapses)}</span>
                  )}
                </p>
                {row.payerNotes && <p className={styles.quiet}>Payer's notes: {row.payerNotes}</p>}
              </li>
            ))}
          </ul>
        </Section>
      )}
      {withdrawn && withdrawnState && (
        <WithdrawForm
          PatNum={screen.PatNum}
          row={withdrawn}
          state={withdrawnState}
          onClose={() => setWithdrawn(null)}
        />
      )}
    </>
  );
}

const Facts = ({ row }: { row: PredetRow }) => (
  <span className={styles.quiet}>{[row.code, ...row.about].filter(Boolean).join(" · ")}</span>
);
