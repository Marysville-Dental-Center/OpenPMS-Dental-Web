// SPDX-License-Identifier: AGPL-3.0-or-later
// Over every page, and never seen: it tells the header how many alerts are new, as "Alerts (4)" did (FormOpenDental.SetAlertsMenuText).
import { useEffect, useState } from "react";
import { useCount } from "../../../app/counts";
import { countNew } from "../alerts/alerts";
import { useAlertReads } from "../alerts/useAlerts";

/** What somebody has come for goes first: the number at the bell may take a moment. */
const waits = 2_000;

export default function AlertCount() {
  const [isOn, setOn] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setOn(true), waits);
    return () => clearTimeout(timer);
  }, []);
  const { program, workflow } = useAlertReads({ isOn });
  useCount("alerts", countNew(program.data?.data?.Items ?? [], workflow.data?.data?.Items ?? []));
  return null;
}
