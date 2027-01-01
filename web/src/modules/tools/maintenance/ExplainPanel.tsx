// SPDX-License-Identifier: AGPL-3.0-or-later
// What one check means and how a person puts right what it found (butExplain of FormDatabaseMaintenance).
import { Button } from "../../../ui/Button";
import { Panel, Section } from "../../../ui/Panel";
import { explanations } from "./explain.data";

export function ExplainPanel({ name, onClose }: { name: string; onClose: () => void }) {
  const { text, fix, why } = explanations[name] ?? { text: "", fix: "", why: "" };
  return (
    <Panel title="Explain" about={name} buttons={<Button onPress={onClose}>Close</Button>} onClose={onClose}>
      <Section title="Explanation">
        <p>{text}</p>
      </Section>
      <Section title="Manual Fix">
        <p>{fix}</p>
      </Section>
      {why && (
        <Section title="Why It Happens">
          <p>{why}</p>
        </Section>
      )}
    </Panel>
  );
}
