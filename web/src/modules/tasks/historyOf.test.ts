// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import type { Version } from "./answers";
import { historyOf } from "./historyOf";
import { editing, practice, task } from "./invented";

const version = (TaskHistNum: number, more: Version = {}): Version =>
  ({
    ...task(),
    TaskHistNum,
    UserNumHist: 1,
    DateTStamp: "2027-01-12T10:00:00-08:00",
    IsNoteChange: false,
    ...more,
  }) as Version;

test("each version against the next, the last against the task", () => {
  const History = [
    version(1, { DateTimeEntry: null }),
    version(2, { TaskListNum: 110, PriorityDefNum: 99, UserNumHist: 0 }),
    version(3, { Descript: "Before", TaskStatus: "New", IsNoteChange: true, IsReadOnly: true }),
  ];
  const References = [{ Kind: "TaskList" as const, Num: 110, Text: "task list #110", Name: "Laboratory" }];
  const rows = historyOf(editing({ UserNum: 4 }, { History, References }), practice);
  expect(rows.map(({ changes }) => changes)).toEqual([
    [
      "Task description changed.",
      "Task status changed from New to Viewed.",
      "Task author changed from F. Draft to B. Example.",
      "Task notes changed.",
      "Read only changed from yes to no.",
    ],
    [
      "Task list changed from Laboratory to Inbox of R. Muster.",
      "Task description changed.",
      "Task status changed from Viewed to New.",
      "Task priority changed from (DELETED) to Normal.",
      "Read only changed from no to yes.",
    ],
    ["New task."],
  ]);
  // Without a user of its own a version is its author's.
  expect(rows.map(({ user }) => user)).toEqual(["R. Muster", "F. Draft", "R. Muster"]);
  expect(rows[2]?.created).toBe("01/12/2027 8:55 AM");
});

test("cut and copied stand in words of the server", () => {
  const Descript = "This task was copied from task #88 in task list #110";
  const References = [{ Kind: "Task" as const, Num: 88, Text: "task #88", Name: 'task "Crown"' }];
  const [row] = historyOf(editing({}, { History: [version(1, { Descript })], References }), practice);
  expect(row?.changes).toEqual(['This task was copied from task "Crown" in task list #110']);
  expect(historyOf(editing(), practice)).toEqual([]);
});
