// SPDX-License-Identifier: AGPL-3.0-or-later
// What one check found, line by line, with the patients that it names.
import { useEffect, useRef, useState } from "react";
import { Link } from "../../../app/Link";
import { Button } from "../../../ui/Button";
import { Panel, Section } from "../../../ui/Panel";
import { Loading, Nothing } from "../../../ui/States";
import styles from "../Tools.module.css";
import { Trouble } from "../ToolsFrame";
import type { Found } from "./runners";

export function BreakDownPanel({
  name,
  load,
  onClose,
}: {
  name: string;
  /** It only looks, but for the one about which the page asks before. */
  load: () => Promise<{ found: Found } | { error: unknown }>;
  onClose: () => void;
}) {
  const [ran, setRan] = useState<{ found: Found } | { error: unknown } | null>(null);
  const [turn, setTurn] = useState(0);
  const last = useRef(load);
  last.current = load;
  // biome-ignore lint/correctness/useExhaustiveDependencies: each turn looks anew
  useEffect(() => {
    let isHere = true;
    setRan(null);
    void last.current().then((now) => isHere && setRan(now));
    return () => {
      isHere = false;
    };
  }, [turn]);
  const patients = new Map<number, string>();
  if (ran && "found" in ran)
    for (const { PatNum, Name, Text } of ran.found.references) if (PatNum) patients.set(PatNum, Name ?? Text);
  return (
    <Panel title="Break Down" about={name} isWide buttons={<Button onPress={onClose}>Close</Button>} onClose={onClose}>
      {!ran ? (
        <Loading>Looking</Loading>
      ) : "error" in ran ? (
        <Trouble error={ran.error} onRetry={() => setTurn((count) => count + 1)} />
      ) : ran.found.log ? (
        <div className={styles.stack}>
          <p className={styles.text}>{ran.found.log}</p>
          {patients.size > 0 && (
            <Section title="Patients named in it">
              <ul className={styles.plain}>
                {[...patients].map(([PatNum, text]) => (
                  <li key={PatNum}>
                    <Link to={`/patients/${PatNum}`}>{`#${PatNum} ${text}`}</Link>
                  </li>
                ))}
              </ul>
            </Section>
          )}
        </div>
      ) : (
        <Nothing>Nothing was found.</Nothing>
      )}
    </Panel>
  );
}
