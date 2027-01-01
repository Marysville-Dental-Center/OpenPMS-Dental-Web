// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up tasks for the tests: nobody's patients, nobody's practice.
import type { Editing, ListRow, MyTask, Practice, Task, TaskRow, TreeList, View } from "./answers";

const def = (DefNum: number, Category: string, ItemName: string, more: object = {}) => ({
  DefNum,
  Category,
  ItemName,
  ItemValue: "",
  ItemColor: 0,
  ItemOrder: DefNum,
  IsHidden: false,
  Supp: "",
  ...more,
});

export const me = { UserNum: 1, inbox: 101 };

export const practice = {
  Prefs: [{ PrefNum: 1, PrefName: "TasksNewTrackedByUser", ValueString: "1", Comments: "" }],
  Defs: [
    def(11, "TaskPriorities", "Urgent", { ItemColor: -65536 }),
    def(12, "TaskPriorities", "Reminder", { ItemValue: "R" }),
    def(13, "TaskPriorities", "Normal", { ItemValue: "D" }),
    def(14, "TaskPriorities", "Blue", { IsHidden: true }),
    def(21, "TaskCategories", "Laboratory"),
    def(31, "Regions", "North"),
  ],
  Userods: [
    { UserNum: 1, UserName: "R. Muster", TaskListInBox: 101, IsHidden: false },
    { UserNum: 2, UserName: "F. Draft", TaskListInBox: 102, IsHidden: false },
    { UserNum: 3, UserName: "A. Former", TaskListInBox: 103, IsHidden: true },
    { UserNum: 4, UserName: "B. Example", TaskListInBox: null, IsHidden: false },
  ],
  Clinics: [
    { ClinicNum: 5, Abbr: "Main Street", Region: 31 },
    { ClinicNum: 6, Abbr: "Harbor", Region: null },
  ],
} as unknown as Practice;

export const withPrefs = (values: Record<string, string>): Practice => ({
  ...practice,
  Prefs: Object.entries(values).map(([PrefName, ValueString], index) => ({
    PrefNum: index + 1,
    PrefName,
    ValueString,
    Comments: "",
  })) as unknown as Practice["Prefs"],
});

export const task = (more: Task = {}): Task => ({
  TaskNum: 900,
  TaskListNum: 101,
  DateTask: null,
  KeyNum: null,
  Descript: "Order the crown again",
  DescriptOverride: "",
  TaskStatus: "Viewed",
  IsRepeating: false,
  DateType: "None",
  FromNum: null,
  ObjectType: "None",
  DateTimeEntry: "2027-01-12T08:55:00-08:00",
  DateTimeFinished: null,
  UserNum: 2,
  PriorityDefNum: 13,
  ReminderGroupId: "",
  ReminderType: [],
  ReminderFrequency: 0,
  DateTimeOriginal: "2027-01-12T08:55:00-08:00",
  IsReadOnly: false,
  Category: null,
  ...more,
});

export const note = (TaskNoteNum: number, UserNum: number, Note: string, more: object = {}) => ({
  TaskNoteNum,
  TaskNum: 900,
  UserNum,
  DateTimeNote: "2027-01-12T09:10:00-08:00",
  Note,
  ...more,
});

export const taskRow = (Task: Task = {}, more: Partial<TaskRow> = {}): TaskRow => ({
  Task: task(Task),
  TaskETag: '"1"',
  IsUnread: false,
  IsNew: false,
  TaskListDescript: "Inbox of R. Muster",
  TaskListPath: ["Inbox of R. Muster"],
  HasAttachments: false,
  Attachments: [],
  About: null,
  Notes: [],
  NoteCount: 0,
  ...more,
});

export const listRow = (
  TaskListNum: number,
  Descript: string,
  more: object = {},
  row: Partial<ListRow> = {},
): ListRow => ({
  TaskList: {
    TaskListNum,
    Descript,
    Parent: null,
    DateTL: null,
    IsRepeating: false,
    DateType: "None",
    FromNum: null,
    ObjectType: "None",
    DateTimeEntry: "2026-03-02T10:00:00-08:00",
    GlobalTaskFilterType: "Default",
    TaskListStatus: "Active",
    ...more,
  },
  TaskListETag: '"1"',
  Above: [],
  InboxUserNum: null,
  NewCount: 0,
  IsSubscribed: false,
  IsBlocked: false,
  IsArchived: false,
  ...row,
});

export const treeList = (TaskListNum: number, Descript: string, more: Partial<TreeList> = {}): TreeList => ({
  TaskListNum,
  Descript,
  Parent: null,
  DateTL: null,
  DateType: "None",
  IsRepeating: false,
  ObjectType: "None",
  TaskListStatus: "Active",
  GlobalTaskFilterType: "None",
  DateTimeEntry: "2026-03-02T10:00:00-08:00",
  InboxUserNums: [],
  IsArchived: false,
  IsSubscribed: false,
  IsBlocked: false,
  ...more,
});

/** Two inboxes, and Laboratory with Crowns and Crowns of today in it. */
export const tree: readonly TreeList[] = [
  treeList(101, "Inbox of R. Muster", { InboxUserNums: [1], IsSubscribed: true }),
  treeList(102, "Inbox of F. Draft", { InboxUserNums: [2] }),
  treeList(103, "Inbox of A. Former", { InboxUserNums: [3] }),
  treeList(110, "Laboratory", { ObjectType: "Patient", IsSubscribed: true }),
  treeList(111, "Crowns", { Parent: 110, ObjectType: "Appointment" }),
  treeList(112, "Crowns of today", { Parent: 111 }),
  treeList(113, "Dentures", { Parent: 110, IsBlocked: true }),
  treeList(120, "Old things", { TaskListStatus: "Archived", IsArchived: true, ObjectType: "Patient" }),
  treeList(121, "Older things", { Parent: 120, IsArchived: true, ObjectType: "Patient" }),
];

export const view = (more: Partial<View> = {}): View => ({
  Path: [],
  Lists: [],
  Tasks: [],
  TaskCount: more.Tasks?.length ?? 0,
  NewCount: 0,
  References: [],
  Counts: { Open: 0, Patient: null },
  TaskListNums: null,
  UserNums: [],
  Covers: { PatNums: [] },
  Next: null,
  ServerDateTime: "2027-01-12T11:00:00-08:00",
  ...more,
});

export const editing = (Task: Task = {}, more: Partial<Editing> = {}): Editing => ({
  Task: task(Task),
  TaskETag: '"1"',
  TaskList: { TaskListNum: 101, Descript: "Inbox of R. Muster" },
  InboxUserNum: 1,
  PatNum: null,
  Notes: [],
  Attachments: [],
  IsUnread: false,
  May: {
    EditDescription: true,
    Change: true,
    Send: true,
    Finish: true,
    Delete: true,
    AddNote: true,
    EditNotes: true,
    DeleteNotes: true,
    SeeHistory: true,
  },
  ...more,
});

export const mine = (Task: Task = {}, more: Partial<MyTask> = {}): MyTask => ({
  Task: task(Task),
  TaskETag: '"1"',
  IsUnread: true,
  IsNew: true,
  LastNoteUserNum: null,
  IsListBlocked: false,
  IsListArchived: false,
  TaskListDescript: "Inbox of R. Muster",
  About: null,
  ...more,
});
