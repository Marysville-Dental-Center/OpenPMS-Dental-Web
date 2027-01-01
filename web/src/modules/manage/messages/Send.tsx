// SPDX-License-Identifier: AGPL-3.0-or-later
// Sending: for whom, from whom, an extra; then a message that stands ready goes out with one click, or what was typed with Send Message.
import { useId, useState } from "react";
import { Button } from "../../../ui/Button";
import { TextField } from "../../../ui/Field";
import styles from "./Messages.module.css";
import { bodyOf, type Draft, type Element, elementsOf, emptyDraft } from "./messages";
import type { Messages } from "./useMessages";

/** One of a few, and a second click takes it back. */
function Choose({
  label,
  elements,
  value,
  onChange,
}: {
  label: string;
  elements: readonly Element[];
  value: Element | null;
  onChange: (value: Element | null) => void;
}) {
  const id = useId();
  if (elements.length === 0) return null;
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset can't be laid out as a row in every browser
    <div className={styles.choices} role="group" aria-labelledby={id}>
      <span id={id}>{label}</span>
      {elements.map((one) => {
        const isOn = value?.SigElementDefNum === one.SigElementDefNum;
        return (
          <Button key={one.SigElementDefNum} pressed={isOn} onPress={() => onChange(isOn ? null : one)}>
            {one.SigText || "(no text)"}
          </Button>
        );
      })}
    </div>
  );
}

export function Send({ of }: { of: Messages }) {
  const { elements, isSending, send } = of;
  const id = useId();
  const [draft, setDraft] = useState(emptyDraft);
  const [fault, setFault] = useState<string | null>(null);
  const set = (change: Partial<Draft>) => {
    setFault(null);
    setDraft((before) => ({ ...before, ...change }));
  };
  const go = async (message: Element | null) => {
    if (isSending) return;
    if (!message && !draft.text.trim()) {
      setFault("Please type in a message first.");
      return;
    }
    // What was typed stays when it couldn't be sent.
    if (await send(bodyOf(draft, message))) setDraft(emptyDraft);
  };
  const users = elementsOf(elements, "User");
  const ready = elementsOf(elements, "Message");
  return (
    <div className={styles.send}>
      <Choose label="To" elements={users} value={draft.to} onChange={(to) => set({ to })} />
      <Choose label="From" elements={users} value={draft.from} onChange={(from) => set({ from })} />
      <Choose
        label="Extras"
        elements={elementsOf(elements, "Extra")}
        value={draft.extra}
        onChange={(extra) => set({ extra })}
      />
      {ready.length > 0 && (
        // biome-ignore lint/a11y/useSemanticElements: a fieldset can't be laid out as a row in every browser
        <div className={styles.choices} role="group" aria-labelledby={id}>
          <span id={id}>Message (& Send)</span>
          {ready.map((one) => (
            <Button key={one.SigElementDefNum} busy={isSending} onPress={() => void go(one)}>
              {one.SigText || "(no text)"}
            </Button>
          ))}
        </div>
      )}
      <form
        className={styles.typed}
        onSubmit={(event) => {
          event.preventDefault();
          void go(null);
        }}
      >
        <TextField
          label="Message"
          labelHidden
          placeholder="Or write a message"
          maxLength={255}
          value={draft.text}
          fault={fault}
          onChange={(text) => set({ text })}
        />
        <Button kind="primary" type="submit" busy={isSending}>
          {isSending ? "Sending" : "Send Message"}
        </Button>
      </form>
    </div>
  );
}
