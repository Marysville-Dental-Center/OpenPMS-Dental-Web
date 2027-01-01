// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PageProps } from "../../../app/built";
import { Link } from "../../../app/Link";
import { Card } from "../../../ui/Card";
import { pageOf } from "../merge/kinds";
import styles from "../merge/Merge.module.css";
import { isMergeKind, mergeKinds } from "../merge/names";
import { ToolsFrame } from "../ToolsFrame";

export default function MergePage({ page }: PageProps) {
  if (isMergeKind(page)) {
    const Page = pageOf[page];
    // Another kind has other records: nothing of this one goes along.
    return <Page key={page} />;
  }
  return (
    <ToolsFrame title="Merge">
      <Card title="What shall be merged?">
        <div className={styles.stack}>
          <p className={styles.quiet}>Two records of the same thing become one. It can't be taken back.</p>
          <ul className={styles.kinds}>
            {mergeKinds.map(([kind, name]) => (
              <li key={kind}>
                <Link to={`/tools/merge/${kind}`}>{name}</Link>
              </li>
            ))}
          </ul>
        </div>
      </Card>
    </ToolsFrame>
  );
}
