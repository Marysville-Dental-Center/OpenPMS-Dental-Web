// SPDX-License-Identifier: AGPL-3.0-or-later
// What synchronizing the clones has changed, to read and to copy.
import type { Schemas } from "../../../api/types";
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
}) => (
  <Panel title="Clones synchronized" onClose={onClose}>
    {synced.map(({ PatNum, lines }) => (
      <Section key={PatNum} title={`${nameFL(clones.find((one) => one.PatNum === PatNum) ?? {})} #${PatNum}`}>
        <ul className={styles.lines}>
          {lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </Section>
    ))}
  </Panel>
);
