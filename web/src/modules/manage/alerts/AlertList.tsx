// SPDX-License-Identifier: AGPL-3.0-or-later
// The newest alerts, for the bell in the header. All of them, and what else one does with them, are on the page.
import { useRouter } from "@tanstack/react-router";
import { troubleOf } from "../../../app/problems";
import { Button } from "../../../ui/Button";
import type { IconName } from "../../../ui/Icon";
import { Icon } from "../../../ui/Icon";
import { Loading, Nothing, Unread } from "../../../ui/States";
import styles from "./Alerts.module.css";
import type { Line } from "./alerts";
import type { Tab } from "./target";
import { useAlertActions, useAlerts, useWhen } from "./useAlerts";

const icons: Readonly<Record<Tab, IconName>> = {
  claims: "insurance",
  patients: "family",
  setup: "settings",
  system: "chain",
};
/** So many have room. */
const most = 8;

export function AlertList({ onLeave }: { onLeave: () => void }) {
  const router = useRouter();
  const { lines, isThere, error, lacks, refetch } = useAlerts();
  const { open, readAll, isBusy } = useAlertActions(refetch);
  const when = useWhen();
  const follow = (one: Line) => {
    onLeave();
    if (one.target) open(one);
    else router.history.push(`/alerts?alert=${one.key}`);
  };
  if (!isThere) return error ? <Unread onRetry={() => void refetch()}>{troubleOf(error).text}</Unread> : <Loading />;
  const more = lines.filter(({ isNew }) => isNew).length - most;
  return (
    <div className={styles.list}>
      <div className={styles.end}>
        <Button
          kind="link"
          busy={isBusy}
          why={lines.some(({ isNew }) => isNew) ? undefined : "All are read."}
          onPress={() => void readAll(lines)}
        >
          Mark all as read
        </Button>
      </div>
      {lacks.map((text) => (
        <Unread key={text} onRetry={() => void refetch()}>
          {text}
        </Unread>
      ))}
      {lines.length === 0 && lacks.length === 0 && <Nothing>There are no alerts.</Nothing>}
      {lines.length > 0 && (
        <ul aria-label="The newest alerts">
          {lines.slice(0, most).map((one) => (
            <li key={one.key}>
              <button type="button" className={styles.alert} onClick={() => follow(one)}>
                <span className={one.isDanger ? styles.danger : styles.icon}>
                  <Icon name={icons[one.tab]} />
                </span>
                <span className={styles.text}>
                  <span className={one.isNew ? styles.new : undefined}>
                    {one.title}
                    {one.isNew && <span className="only-read">, new</span>}
                  </span>
                  {one.about && <small>{one.about}</small>}
                </span>
                <small>{when(one.at)}</small>
              </button>
            </li>
          ))}
        </ul>
      )}
      {more > 0 && <p className={styles.more}>{`${more} more new ones are in the whole list.`}</p>}
    </div>
  );
}
