// SPDX-License-Identifier: AGPL-3.0-or-later
// A letter to the patient, or about them to a referral, on one of the practice's layouts. The page that fills a form writes, signs and keeps it.
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { useApi } from "../../app/data";
import { type Choice, type Layout, layoutLists, letterAddress, letterLayouts } from "../../app/letters/layouts";
import { useLists } from "../../app/lists";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { shortDate, timeText } from "../../ui/dates";
import { CheckField, ChoiceField } from "../../ui/Field";
import { dollars } from "../../ui/money";
import { Section } from "../../ui/Panel";
import { Failed, Loading, Nothing } from "../../ui/States";
import styles from "./Letters.module.css";
import { usePatientName, useReferrals } from "./reading";
import { wordsFor } from "./words";

const toPatient = "patient";

export function LetterPart({ PatNum, onClose }: { PatNum: number; onClose: () => void }) {
  const { history } = useRouter();
  const name = usePatientName(PatNum);
  const { lists, error, refetch } = useLists(...layoutLists);
  const { referrals, error: referralError, retry } = useReferrals(PatNum);
  const [to, setTo] = useState(toPatient);
  const [asked, setAsked] = useState<Layout | null>(null);
  if (!lists)
    return error ? <Failed title={wordsFor(error)} onRetry={refetch} /> : <Loading>Reading the letters</Loading>;
  const referral = referrals?.find((one) => one.key === to);
  const layouts = letterLayouts(referral ? "ReferralLetter" : "PatientLetter", lists);
  const go = (layout: Layout, choice: Choice) => {
    history.push(letterAddress(layout, PatNum, referral?.ReferralNum ?? null, choice));
    onClose();
  };
  if (asked)
    return (
      <Questions PatNum={PatNum} layout={asked} onGo={(choice) => go(asked, choice)} onBack={() => setAsked(null)} />
    );
  return (
    <div className={styles.part}>
      <ChoiceField
        label="Letter to"
        value={to}
        choices={[
          { value: toPatient, text: name ? `The patient, ${name}` : "The patient" },
          ...(referrals ?? []).map((one) => ({
            value: one.key,
            text: `${one.name} · ${one.how}`,
          })),
        ]}
        onChange={setTo}
      />
      {Boolean(referralError) && (
        <Bar kind="warning" actions={<Button onPress={retry}>Retry</Button>}>
          {`The patient's referrals couldn't be read, so they are missing here. ${wordsFor(referralError)}`}
        </Bar>
      )}
      <Section title="Letters">
        <ul className={styles.choices} aria-label="Letters">
          {layouts.map((layout) => (
            <li key={layout.key}>
              <button
                type="button"
                onClick={() => (layout.asksProcedures || layout.namesAppointment ? setAsked(layout) : go(layout, {}))}
              >
                {layout.name}
              </button>
            </li>
          ))}
        </ul>
        <p className={styles.quiet}>The letter opens filled. Nothing is kept before you save it there.</p>
      </Section>
    </div>
  );
}

/** "1/12/2027 9:00 AM": a moment of the API is in the practice's own time already. */
function momentText(moment: string | null): string {
  const [, day, hour, minute] = /^(\d{4}-\d\d-\d\d)T(\d\d):(\d\d)/.exec(moment ?? "") ?? [];
  return day ? `${shortDate(day)} ${timeText(Number(hour) * 60 + Number(minute))}` : "No date";
}

/** What the layout needs to know: which procedures stand in its table, and which appointment it names. */
function Questions({
  PatNum,
  layout,
  onGo,
  onBack,
}: {
  PatNum: number;
  layout: Layout;
  onGo: (choice: Choice) => void;
  onBack: () => void;
}) {
  const answer = useApi(
    "getRecordsForSheet",
    { Path: { PatNum } },
    { old: { types: ["procedure.*", "appointment.*"], PatNum } },
  );
  const [chosen, setChosen] = useState<ReadonlySet<number>>(new Set());
  const [visit, setVisit] = useState<number | null>(null);
  const { Procedures = [], Appointments = [] } = answer.data?.data ?? {};
  if (!answer.data)
    return answer.error ? (
      <Failed title={wordsFor(answer.error)} onRetry={() => void answer.refetch()} />
    ) : (
      <Loading>Reading what the letter asks for</Loading>
    );
  const [only] = Appointments.length === 1 ? Appointments : [];
  const AptNum = visit ?? only?.AptNum ?? 0;
  const toggle = (ProcNum: number) => {
    const next = new Set(chosen);
    if (!next.delete(ProcNum)) next.add(ProcNum);
    setChosen(next);
  };
  return (
    <div className={styles.part}>
      <h3>{layout.name}</h3>
      {layout.namesAppointment && (
        <ChoiceField
          label="Appointment for the letter"
          value={AptNum}
          choices={[
            { value: 0, text: "Without an appointment" },
            ...Appointments.map((one) => ({
              value: one.AptNum,
              text: [momentText(one.AptDateTime), one.ProcDescript].filter(Boolean).join(", "),
            })),
          ]}
          onChange={setVisit}
        />
      )}
      {layout.asksProcedures && (
        <Section title="Procedures for the letter">
          {Procedures.length === 0 && <Nothing>This patient has no procedures.</Nothing>}
          <div className={styles.procedures}>
            {Procedures.toReversed().map((one) => (
              <CheckField
                key={one.ProcNum}
                label={[
                  shortDate(one.ProcDate),
                  one.ProcCode,
                  one.ToothNum && `tooth ${one.ToothNum}`,
                  one.Description,
                  one.IsInProcess ? "In Process" : one.ProcStatus,
                  dollars(one.ProcFee),
                ]
                  .filter(Boolean)
                  .join(" · ")}
                checked={chosen.has(one.ProcNum)}
                onChange={() => toggle(one.ProcNum)}
              />
            ))}
          </div>
        </Section>
      )}
      <div className={styles.line}>
        <Button
          kind="primary"
          onPress={() =>
            onGo({ AptNum, ProcNums: Procedures.filter((one) => chosen.has(one.ProcNum)).map((one) => one.ProcNum) })
          }
        >
          {layout.asksProcedures && chosen.size === 0 ? "Go on without procedures" : "Go on"}
        </Button>
        <Button onPress={onBack}>Back</Button>
      </div>
    </div>
  );
}
