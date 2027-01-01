// SPDX-License-Identifier: AGPL-3.0-or-later
// How the server's backups went, in words (ServerBackups.cs).
import type { Schemas } from "../../../api/types";
import type { BarKind } from "../../../ui/Bar";
import type { Fact } from "../../../ui/Card";

type Status = Schemas["SystemBackupStatus"];

const tell = "Tell whoever looks after the server.";
export function headlineOf({ State, LastGoodAt, Covers }: Status): { kind: BarKind; text: string } {
  switch (State) {
    case "Good":
      return { kind: "done", text: "The backups are as they should be." };
    case "Late":
      return LastGoodAt && !(Covers as readonly string[]).includes("PracticeRecords")
        ? { kind: "danger", text: `The practice's records are not in the backup. ${tell}` }
        : { kind: "warning", text: `The last good backup is older than it should be. ${tell}` };
    case "Failed":
      return { kind: "danger", text: `The last backup failed. ${tell}` };
    case "Unknown":
      return { kind: "warning", text: `It is not known how the last backup went. ${tell}` };
    default:
      return { kind: "warning", text: `The server knows of no backups. ${tell}` };
  }
}

const failures: Readonly<Record<string, string>> = {
  NoSpace: "no space",
  NotReachable: "the place for it, or what is backed up, could not be reached",
  CheckFailed: "it was made, but looking at it found it bad",
  Other: "the reason is not known",
};
const covered: Readonly<Record<string, string>> = {
  PracticeRecords: "the practice's records",
  ServerRecords: "the server's own records",
  Files: "the practice's files",
};
const resultText = (result: string | null = null, failure: string | null = null) =>
  result === null ? "" : result === "Good" ? ", good" : `, failed${failure ? `: ${failures[failure] ?? failure}` : ""}`;

export function linesOf(status: Status, when: (at: string) => string): readonly Fact[] {
  if (status.State === "NotSetUp") return [];
  const at = (moment: string | null | undefined) => (moment ? when(moment) : "not known");
  // A server that says nothing about it is shown as not known, and not as a fault of the page.
  const { ExpectedEveryHours = null, Label = null, Covers = [] } = status;
  return [
    { name: "Last good backup", value: at(status.LastGoodAt) },
    { name: "Last run", value: at(status.LastRunAt) + resultText(status.LastRunResult, status.LastFailure) },
    {
      name: "What is backed up",
      value: (Covers as readonly string[]).map((one) => covered[one] ?? one).join(", ") || "not known",
    },
    {
      name: "How often",
      value: ExpectedEveryHours ? `every ${ExpectedEveryHours} hours${Label ? ` (${Label})` : ""}` : "not known",
    },
    { name: "Last copy outside the building", value: at(status.LastElsewhereAt) },
    { name: "Last restored for a trial", value: at(status.LastTrialAt) + resultText(status.LastTrialResult) },
  ];
}
