// SPDX-License-Identifier: AGPL-3.0-or-later
// My settings: what each person may choose for themselves, in one place (FrmUserSetting, FrmCommItemUserPrefs, FrmFrontDeskPin, User Email Address).
import type { ComponentType } from "react";
import { useAddress } from "../../app/address";
import { Link } from "../../app/Link";
import { PageHead } from "../../ui/Card";
import styles from "./Me.module.css";
import { Chart, Commlogs, Dictation, Keys, LoggingOff, Mail, Pin, Tasks, Who } from "./Parts";
import { order, type PartId } from "./plan";

const parts: Readonly<Record<PartId, readonly [name: string, part: ComponentType]>> = {
  me: ["Me", Who],
  chart: ["Chart", Chart],
  "log-off": ["Logging off", LoggingOff],
  email: ["E-mail", Mail],
  tasks: ["Tasks", Tasks],
  commlog: ["Commlog", Commlogs],
  dictation: ["Dictation", Dictation],
  pin: ["Shared devices", Pin],
  keys: ["Keys", Keys],
};

export function MePage() {
  const [{ part }] = useAddress();
  const id = order.find((one) => one === part) ?? order[0];
  const [, Part] = parts[id];
  return (
    <div className={styles.page}>
      <PageHead title="My settings" about="Each counts at once, on every computer where you sign in" />
      <div className={styles.parts}>
        <nav aria-label="My settings">
          <ul className={styles.side}>
            {order.map((one) => (
              <li key={one}>
                <Link
                  to={one === "me" ? "/me" : `/me?part=${one}`}
                  className={styles.entry}
                  aria-current={one === id ? "page" : undefined}
                >
                  {parts[one][0]}
                </Link>
              </li>
            ))}
            <li>
              <Link to="/setup/this-computer" className={styles.entry}>
                This computer
              </Link>
            </li>
          </ul>
        </nav>
        <div className={styles.column} key={id}>
          <Part />
        </div>
      </div>
    </div>
  );
}
