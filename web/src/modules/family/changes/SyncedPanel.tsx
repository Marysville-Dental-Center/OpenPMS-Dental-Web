// SPDX-License-Identifier: AGPL-3.0-or-later
// What synchronizing the clones has changed, to read and to copy.
import type { Schemas } from "../../../api/types";
import { useTell } from "../../../app/notice";
import { Button } from "../../../ui/Button";
import { Panel, Section } from "../../../ui/Panel";
import { nameFL } from "../words";
import styles from "./Changes.module.css";
import type { Synced } from "./changes";

export const SyncedPanel = ({
  synced,
  clones,
  onClose,
}: {
  synced: readonly Synced[];
  clones: NonNullable<Schemas["FamilyModule"]["Clones"]>;
  onClose: () => void;
}) => {
  const tell = useTell();
  const nameOf = (PatNum: number) => `${nameFL(clones.find((one) => one.PatNum === PatNum) ?? {})} #${PatNum}`;
  const copy = async () => {
    const text = synced.map(({ PatNum, lines }) => [nameOf(PatNum), ...lines].join("\r\n")).join("\r\n\r\n");
    try {
      await navigator.clipboard.writeText(text);
      tell({ kind: "done", text: "Copied." });
    } catch {
      tell({ kind: "danger", text: "The browser didn't let it copy. Mark the text and press Ctrl+C instead." });
    }
  };
  return (
    <Panel
      title="Clones synchronized"
      onClose={onClose}
      buttons={<Button onPress={() => void copy()}>Copy All</Button>}
    >
      {synced.map(({ PatNum, lines }) => (
        <Section key={PatNum} title={nameOf(PatNum)}>
          <ul className={styles.lines}>
            {lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </Section>
      ))}
    </Panel>
  );
};
