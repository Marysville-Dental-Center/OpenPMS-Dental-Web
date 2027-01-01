// SPDX-License-Identifier: AGPL-3.0-or-later
// The time that counts: the server's clock in the practice's zone, with its seconds.
import { useEffect, useState } from "react";
import { serverNow, useInPractice } from "../../../app/clock";
import { timeText } from "../../../ui/dates";
import styles from "./Clock.module.css";

const secondsText = (minutes: number, at: number): string =>
  timeText(minutes).replace(" ", `:${String(Math.floor(at / 1000) % 60).padStart(2, "0")} `);

export function ServerTime() {
  const inPractice = useInPractice();
  const [at, setAt] = useState(serverNow);
  useEffect(() => {
    const timer = setInterval(() => setAt(serverNow()), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <div className={styles.time}>
      <span className={styles.small}>Server Time</span>
      <strong>{at === null ? "-" : secondsText(inPractice(at).minutes, at)}</strong>
    </div>
  );
}
