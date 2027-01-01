// SPDX-License-Identifier: AGPL-3.0-or-later
// Manage: the ways to the office's daily work, and the time clock of everybody (docs/pages/manage.md).
import { PageHead } from "../../ui/Card";
import { longDate, useToday } from "../../ui/dates";
import { StaffClock } from "./clock/StaffClock";
import { Daily } from "./Daily";
import styles from "./Manage.module.css";
import { MessagingCards } from "./messages/Messaging";

export function ManagePage() {
  return (
    <div className={styles.page}>
      <PageHead title="Manage" about={longDate(useToday())} />
      <div className={styles.parts}>
        <Daily />
        <StaffClock />
        <MessagingCards />
      </div>
    </div>
  );
}
