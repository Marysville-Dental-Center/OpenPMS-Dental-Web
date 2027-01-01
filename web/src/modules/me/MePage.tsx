// SPDX-License-Identifier: AGPL-3.0-or-later
// My settings: what each person may choose for themselves, in one place (FrmUserSetting, FrmCommItemUserPrefs, FrmFrontDeskPin, User Email Address).
import type { ComponentType } from "react";
import { useAddress } from "../../app/address";
import { Link } from "../../app/Link";
import { PageHead } from "../../ui/Card";
import styles from "./Me.module.css";
import { Commlogs, Keys, Mail, Pin, Tasks, View, Who } from "./Parts";

const parts: readonly (readonly [id: string, name: string, part: ComponentType])[] = [
  ["me", "Me", Who],
  ["view", "Windows and pages", View],
  ["keys", "Keys", Keys],
  ["email", "E-mail", Mail],
  ["tasks", "Tasks and popups", Tasks],
  ["commlog", "Commlog", Commlogs],
  ["pin", "PIN for shared devices", Pin],
];

export function MePage() {
  const [{ part }] = useAddress();
  const [id, , Part] = parts.find(([one]) => one === part) ?? parts[0] ?? ["", "", Who];
  return (
    <div className={styles.page}>
      <PageHead title="My settings" about="Each counts at once, on every computer where you sign in" />
      <div className={styles.parts}>
        <nav aria-label="My settings">
          <ul className={styles.side}>
            {parts.map(([one, name]) => (
              <li key={one}>
                <Link
                  to={one === "me" ? "/me" : `/me?part=${one}`}
                  className={styles.entry}
                  aria-current={one === id ? "page" : undefined}
                >
                  {name}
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
