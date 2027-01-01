// SPDX-License-Identifier: AGPL-3.0-or-later
// Quick Procs: a code typed in, or one of the practice's entries. Each click adds completed procedures of today.
import { useState } from "react";
import { useRights } from "../../../app/rights";
import { Button } from "../../../ui/Button";
import { useToday } from "../../../ui/dates";
import { TextField } from "../../../ui/Field";
import { Panel, Section } from "../../../ui/Panel";
import type { Lists } from "../lists";
import { codesIn } from "./quick";
import styles from "./quick.module.css";

export function QuickProcs({
  who,
  lists,
  onAdd,
  onTax,
  onClose,
}: {
  who: string;
  lists: Lists;
  onAdd: (texts: readonly string[], how: { isTyped: boolean }) => Promise<boolean>;
  /** Only where the practice has a code for it. */
  onTax: (() => Promise<void>) | undefined;
  onClose: () => void;
}) {
  const { missing } = useRights();
  const [text, setText] = useState("");
  /** Which one is being added. */
  const [busy, setBusy] = useState<string | null>(null);
  const entries = lists.defs("AccountQuickCharge").filter((one) => !one.IsHidden);
  // The practice's entries can be added without it.
  const typing = missing("ProcComplCreate", { day: useToday() });
  const isOff = Boolean(typing.needs || typing.why);
  const during = async (which: string, act: () => Promise<unknown>) => {
    if (busy !== null) return;
    setBusy(which);
    try {
      await act();
    } finally {
      setBusy(null);
    }
  };
  const addTyped = () =>
    during("typed", async () => {
      const code = text.trim();
      if (code && !isOff && (await onAdd([code], { isTyped: true }))) setText("");
    });
  return (
    <Panel title="Quick Procs" about={`${who}. Added as completed today.`} onClose={onClose}>
      <form
        className={styles.typed}
        onSubmit={(event) => {
          event.preventDefault();
          void addTyped();
        }}
      >
        <TextField label="Procedure Code" value={text} onChange={setText} readOnly={isOff} />
        <Button
          type="submit"
          busy={busy === "typed"}
          {...(isOff ? typing : !text.trim() && { why: "Type a code first." })}
        >
          Add
        </Button>
      </form>
      <Section title="The practice's entries">
        {entries.length === 0 && !onTax ? (
          <p>No quick charge procedures defined. Go to Setup | Definitions to add.</p>
        ) : (
          <div className={styles.entries}>
            {onTax && (
              <Button busy={busy === "tax"} onPress={() => void during("tax", onTax)}>
                Sales Tax
              </Button>
            )}
            {entries.map(({ DefNum, ItemName, ItemValue }) => (
              <Button
                key={DefNum}
                busy={busy === `entry ${DefNum}`}
                onPress={() => void during(`entry ${DefNum}`, () => onAdd(codesIn(ItemValue), { isTyped: false }))}
              >
                {ItemName}
              </Button>
            ))}
          </div>
        )}
      </Section>
    </Panel>
  );
}
