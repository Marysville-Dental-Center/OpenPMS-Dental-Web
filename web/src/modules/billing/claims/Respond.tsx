// SPDX-License-Identifier: AGPL-3.0-or-later
// "Payer Site Needs a Person": what the site asks for is typed here once and kept nowhere.
import { useState } from "react";
import { useNow } from "../../../app/clock";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Card, Facts } from "../../../ui/Card";
import { TextField } from "../../../ui/Field";
import { Panel } from "../../../ui/Panel";
import styles from "../Billing.module.css";
import { wordsFor } from "../parts";
import { answerWrong, closedText, expiryText, type Intervention, waitingText } from "./held";

export function Respond({ of, payer, onDone }: { of: Intervention; payer: string; onDone: () => void }) {
  const { close } = useSidePanel();
  const tell = useTell();
  const { save, isSaving } = useSave("respondClearinghouseIntervention");
  const [answer, setAnswer] = useState("");
  const [isTried, setTried] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  useNow(); // drawn again each minute, so that it says when the time is over
  const now = Date.now();
  const closed = closedText(of, now);
  const respond = async (Body: { Response: string } | { Done: true } | { Dismiss: true }, text: string) => {
    setWrong(null);
    const saved = await save({ Path: { InterventionNum: of.InterventionNum }, Body });
    setAnswer("");
    onDone();
    if (!saved.ok) return setWrong(wordsFor(saved.error));
    close();
    tell({ kind: "done", text });
  };
  const fault = answerWrong(answer);
  return (
    <Panel
      title="Payer Site Needs a Person"
      about={payer}
      onClose={close}
      message={(wrong ?? closed) && <Bar kind="warning">{wrong ?? closed}</Bar>}
      buttons={
        <>
          {of.ExpectsResponse && (
            <Button
              kind="primary"
              busy={isSaving}
              why={closed}
              onPress={() => {
                setTried(true);
                if (!fault) void respond({ Response: answer.trim() }, "The answer is sent. What waited goes on.");
              }}
            >
              Send
            </Button>
          )}
          <Button busy={isSaving} why={closed} onPress={() => void respond({ Done: true }, "What waited goes on.")}>
            Done on the site
          </Button>
          <Button
            kind="danger"
            busy={isSaving}
            why={closed}
            onPress={() => void respond({ Dismiss: true }, "The request is dismissed.")}
          >
            Dismiss
          </Button>
        </>
      }
    >
      <div className={styles.stack}>
        <Card title="What the site asked for" level={3}>
          <p className={styles.words}>{of.Prompt}</p>
        </Card>
        {of.ExpectsResponse && (
          <TextField
            label="Code or answer"
            hint="It is sent once and not kept."
            type="password"
            value={answer}
            onChange={setAnswer}
            fault={isTried ? fault : undefined}
          />
        )}
        <Facts
          facts={[
            { name: "Waiting", value: waitingText(of) },
            { name: "Ends", value: expiryText(of, now) },
          ]}
        />
        <p className={styles.quiet}>"Done on the site" is for what you did in the payer's site yourself.</p>
      </div>
    </Panel>
  );
}
