// SPDX-License-Identifier: AGPL-3.0-or-later
// Makes the claims of the marked procedures, one group after the other, and says what came of each. What the server asks is asked here.
import { useRef, useState } from "react";
import { useUnsaved } from "../../app/panel";
import { troubleOf } from "../../app/problems";
import { questionOf, useSave } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { useChoose } from "../../ui/Dialog";
import { Panel, Section } from "../../ui/Panel";
import { countText } from "./claims";
import { claimBody, type Group } from "./not-billed";

interface Result {
  done: number;
  made: number;
  held: number;
  /** One line each, with the patient's name. */
  errors: readonly string[];
  messages: readonly string[];
}
const begun: Result = { done: 0, made: 0, held: 0, errors: [], messages: [] };

export function NewClaimsPanel({
  groups,
  locked,
  onMade,
  onClose,
}: {
  groups: readonly Group[];
  /** So many procedures are dated before the permission reaches. */
  locked: number;
  /** When it ends, also in between. */
  onMade: (made: number) => void;
  onClose: () => void;
}) {
  const [result, setResult] = useState<Result>();
  const [isRunning, setRunning] = useState(false);
  const isStopped = useRef(false);
  const { save } = useSave("createClaimsFromProcedures", { record: "the claim" });
  const choose = useChoose();
  useUnsaved(isRunning, {
    question: {
      title: "Leave while claims are being made?",
      text: "Leaving doesn't stop it, and what comes of it isn't shown any more.",
      yes: "Leave",
      no: "Stay",
    },
  });
  const most = groups.reduce((sum, { count }) => sum + count, 0);

  /** One group, asked about until the server has no more questions. Nothing when somebody closed a question. */
  const make = async (group: Group) => {
    const answers: Record<string, string> = {};
    for (;;) {
      const saved = await save({ Body: claimBody(group, answers) });
      const question = saved.ok ? undefined : questionOf(saved.error);
      // The same question twice: the answer wasn't taken, and it would never end.
      if (!question || question.code in answers) return saved;
      const answer = await choose({
        title: group.patient,
        text: question.text,
        choices: question.choices,
      });
      if (answer === null) return undefined;
      answers[question.code] = answer;
    }
  };
  const run = async () => {
    isStopped.current = false;
    setRunning(true);
    let now = begun;
    for (const group of groups) {
      if (isStopped.current) break;
      const saved = await make(group);
      const named = (text: string) => `${group.patient}: ${text}`;
      if (saved?.ok) {
        const { Claims, Messages = [], ErrorText, ErrorTitle, SeatHeldClaimNums = [] } = saved.data;
        now = {
          ...now,
          made: now.made + Claims.length,
          held: now.held + SeatHeldClaimNums.length,
          errors: ErrorText ? [...now.errors, named([ErrorTitle, ErrorText].filter(Boolean).join(": "))] : now.errors,
          messages: [...now.messages, ...Messages.map(named)],
        };
      } else if (saved) {
        const { title, text } = troubleOf(saved.error);
        now = { ...now, errors: [...now.errors, named([title, text].filter(Boolean).join(" "))] };
      }
      now = { ...now, done: now.done + 1 };
      setResult(now);
    }
    setResult(now);
    setRunning(false);
    onMade(now.made);
  };
  const isOver = result && !isRunning;
  return (
    <Panel
      title="New Claims"
      onClose={onClose}
      buttons={
        isOver ? (
          <Button kind="primary" onPress={onClose}>
            Close
          </Button>
        ) : isRunning ? (
          <Button
            onPress={() => {
              isStopped.current = true;
            }}
          >
            Stop
          </Button>
        ) : (
          <>
            <Button kind="primary" onPress={() => void run()}>
              Create Claims
            </Button>
            <Button onPress={onClose}>Cancel</Button>
          </>
        )
      }
    >
      {!result && !isRunning && (
        <>
          {locked > 0 && (
            <Bar kind="warning">
              {`No claims are made for ${locked === 1 ? "1 procedure" : `${locked} procedures`}: the date is past the lock date of your permission to create claims here.`}
            </Bar>
          )}
          <p>{`This will create up to ${countText(most)} and cannot be undone, except by going to each account.`}</p>
          <p>Some claims may not be created if something for them is missing.</p>
        </>
      )}
      {isRunning && <p role="status">{`${result?.done ?? 0} of ${groups.length} done`}</p>}
      {isOver && (
        <>
          <Bar kind={result.errors.length > 0 ? "warning" : "done"}>{`Number of claims created: ${result.made}`}</Bar>
          {result.held > 0 && <p>{`${countText(result.held)} of them will wait until the work is seated.`}</p>}
        </>
      )}
      {result && result.errors.length > 0 && <Lines title="Not created" lines={result.errors} />}
      {result && result.messages.length > 0 && <Lines title="To know" lines={result.messages} />}
    </Panel>
  );
}

const Lines = ({ title, lines }: { title: string; lines: readonly string[] }) => (
  <Section title={title}>
    <ul>
      {lines.map((line, at) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: two lines may be the same, and they only ever come at the end
        <li key={at}>{line}</li>
      ))}
    </ul>
  </Section>
);
