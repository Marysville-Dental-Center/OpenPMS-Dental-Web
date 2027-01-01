// SPDX-License-Identifier: AGPL-3.0-or-later
// One line of the audit trail with all that it says. Nothing of it can be changed.
import { useInPractice } from "../../../app/clock";
import { Link } from "../../../app/Link";
import { Button } from "../../../ui/Button";
import { Facts } from "../../../ui/Card";
import { Panel, Section } from "../../../ui/Panel";
import styles from "../Tools.module.css";
import { momentText } from "./columns";
import { type Line, patientText, permissionText, sourceText, userText } from "./trail";

export function EntryPanel({ line, onClose }: { line: Line; onClose: () => void }) {
  const inPractice = useInPractice();
  const { PatNum, PermType, CompName, LogSource, LogText } = line;
  return (
    <Panel title={permissionText(PermType)} buttons={<Button onPress={onClose}>Close</Button>} onClose={onClose}>
      <div className={styles.stack}>
        <Facts
          facts={[
            { name: "Date and time", value: momentText(line.LogDateTime, inPractice) },
            { name: "Patient", value: PatNum && <Link to={`/patients/${PatNum}`}>{patientText(line)}</Link> },
            { name: "User", value: userText(line) || "None" },
            { name: "Permission", value: permissionText(PermType) },
            { name: "Computer", value: CompName },
            { name: "Log Source", value: sourceText(LogSource) },
            { name: "Last Edit", value: momentText(line.DateTPrevious, inPractice) },
          ]}
        />
        <Section title="Log Text">
          <p className={styles.text}>{LogText || <span className={styles.quiet}>Nothing more was entered.</span>}</p>
        </Section>
      </div>
    </Panel>
  );
}
