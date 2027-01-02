// SPDX-License-Identifier: AGPL-3.0-or-later
// Below the run time of the claim snapshots: whether it counts, and how the server's job went (DataJobs.cs, GetClaimSnapshotText).
import { useApi } from "../../../app/data";
import { states, useJobs } from "../advanced/jobs";
import { useMoment } from "../advanced/times";
import styles from "./Preferences.module.css";
import type { See } from "./rows";

/** `isRead`: whether the server has said what it can do; `null` when it didn't answer. */
type Jobs = ReturnType<typeof useJobs> & { isRead: boolean | null };
const served = "The OpenPMS API takes claim snapshots at this time.";

/** As the choices stand on the page now. */
export function snapshotText(
  { now }: Pick<See, "now">,
  { jobs, features, isRead }: Jobs,
  moment: (at: string) => string,
) {
  if (now("ClaimSnapshotEnabled") !== "1") return "Claim snapshots are off.";
  const trigger = now("ClaimSnapshotTriggerType");
  if (trigger === "ClaimCreate") return "A snapshot is taken when a claim is created; the run time is not used.";
  if (trigger === "InsPayment")
    return "A snapshot is taken when an insurance payment is received; the run time is not used.";
  if (isRead === null) return `${served} The OpenPMS API could not be reached to show its last run.`;
  if (!isRead) return "Reading the OpenPMS API's claim snapshots...";
  if (!features?.includes("ClaimSnapshot"))
    return "This OpenPMS API does not take claim snapshots yet: none is taken at this time until it does.";
  const job = jobs?.find(({ JobType }) => JobType === "ClaimSnapshot");
  const state = job?.LastRunState && states[job.LastRunState]?.text;
  const went = !jobs
    ? "Workflow Setup shows its last run."
    : !job
      ? "Workflow Setup has no claim snapshot job yet."
      : !job.Enabled
        ? "The job is paused in Workflow Setup."
        : !job.LastRunAt
          ? "It has not run yet."
          : `Last run: ${moment(job.LastRunAt)}${state ? ` (${state.toLowerCase()})` : ""}.`;
  return `${served} ${went}`;
}

export function Snapshots({ see }: { see: See }) {
  const jobs = useJobs();
  const { data, error } = useApi("getCapabilities", {});
  const isRead = data ? true : error ? null : false;
  const moment = useMoment();
  return <p className={styles.hint}>{snapshotText(see, { ...jobs, isRead }, moment)}</p>;
}
