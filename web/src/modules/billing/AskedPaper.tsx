// SPDX-License-Identifier: AGPL-3.0-or-later
// A paper after which something counts as sent. Whether it came out of the printer only the person knows, so the page asks once Print was pressed.
import { useState } from "react";
import { useSidePanel } from "../../app/panel";
import { type PaperProps, PaperView } from "../../app/paper";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { Panel } from "../../ui/Panel";
import styles from "./Billing.module.css";

export function AskedPaper({
  question,
  yes,
  onYes,
  ...paper
}: PaperProps & {
  /** "Did it print? Then …" */
  question: string;
  yes: string;
  /** What is wrong, or null when it is done. */
  onYes: () => Promise<string | null>;
}) {
  const { close } = useSidePanel();
  const [isAsked, setAsked] = useState(false);
  const [isSaving, setSaving] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  const answer = async () => {
    setSaving(true);
    setWrong(null);
    try {
      const fault = await onYes();
      if (fault) setWrong(fault);
      else close();
    } finally {
      setSaving(false);
    }
  };
  return (
    <Panel
      title={paper.title}
      isWide
      onClose={close}
      // Unanswered, what was printed could go out a second time.
      isUnsaved={isAsked}
      message={
        wrong && (
          <Bar kind="danger">
            <span className={styles.words}>{wrong}</span>
          </Bar>
        )
      }
    >
      <div className={styles.stack}>
        {isAsked && (
          <Bar
            kind="info"
            actions={
              <>
                <Button kind="primary" busy={isSaving} onPress={() => void answer()}>
                  {yes}
                </Button>
                <Button
                  onPress={() => {
                    setAsked(false);
                    setWrong(null);
                  }}
                >
                  No
                </Button>
              </>
            }
          >
            {question}
          </Bar>
        )}
        <PaperView
          {...paper}
          onPrint={() => {
            setAsked(true);
            paper.onPrint?.();
          }}
        />
      </div>
    </Panel>
  );
}
