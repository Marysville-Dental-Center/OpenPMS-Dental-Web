// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up tasks for `npm run pretend` and for the tests of the pages: lists, tasks and notes of nobody, in the shapes of the API. It keeps
// what one does as long as it runs, and checks only what the pages show an answer for.

const inboxes = { 1: 101, 2: 102, 5: 103 };
const userods = [
  { UserNum: 1, UserName: "Fran Dummy" },
  { UserNum: 2, UserName: "Dr. Example" },
  { UserNum: 5, UserName: "R. Muster" },
  { UserNum: 6, UserName: "K. Pattern" },
].map((one) => ({ IsHidden: false, TaskListInBox: inboxes[one.UserNum] ?? null, ...one }));

const def = (DefNum, Category, ItemName, more) => ({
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
export const lists = {
  AutoNotes: [
    {
      AutoNoteNum: 161,
      AutoNoteName: "Call back",
      MainText: 'Called, [Prompt:"Reached"].',
      Category: null,
      ProcCodes: "",
    },
  ],
  AutoNoteControls: [
    {
      AutoNoteControlNum: 171,
      Descript: "Reached",
      ControlType: "OneResponse",
      ControlLabel: "",
      ControlOptions: "nobody there\nspoke with them",
    },
  ],
  Userods: userods,
  Clinics: [],
  Prefs: Object.entries({ TasksNewTrackedByUser: "1", TaskAttachmentCategory: "7801", TaskCategoryShow: "1" }).map(
    ([PrefName, ValueString], index) => ({ PrefNum: 7800 + index, PrefName, ValueString, Comments: "" }),
  ),
  Defs: [
    def(7811, "TaskPriorities", "Urgent", { ItemColor: -4053453 }),
    def(7812, "TaskPriorities", "Today", { ItemColor: -2060256 }),
    def(7813, "TaskPriorities", "Normal", { ItemValue: "D", ItemColor: -1 }),
    def(7821, "TaskCategories", "Insurance", { ItemColor: -14393381 }),
    def(7822, "TaskCategories", "Laboratory", { ItemColor: -15041979 }),
  ],
};
export const referenceData = (names) => names.map((Name) => ({ Name, Version: "1", Rows: lists[Name] ?? [] }));

const two = (number) => String(number).padStart(2, "0");

/** `today`: 2027-01-12. `offset`: the practice's on that day. */
export function makeTasks({ today, offset = "-08:00", patients = [] }) {
  const at = (days, time) => {
    const day = new Date(Date.parse(`${today}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
    return `${day}T${time}:00${offset}`;
  };
  let clock = 0;
  /** Later than all before it, on this day. */
  const now = () => {
    clock += 1;
    return at(0, `11:${two(clock % 60)}`);
  };
  let next = 9000;
  let version = 1;
  const etag = () => {
    version += 1;
    return `"${version}"`;
  };

  const taskLists = [
    [101, "Inbox of Fran Dummy", null],
    [102, "Inbox of Dr. Example", null],
    [103, "Inbox of R. Muster", null],
    [110, "Front desk", null],
    [111, "Morning round", 110],
    [112, "Call back", 110],
    [120, "Insurance", null],
    [121, "Appeals", 120],
    [130, "Laboratory", null, { ObjectType: "Appointment" }],
    [140, "Old things", null, { TaskListStatus: "Archived" }],
  ].map(([TaskListNum, Descript, Parent, more]) => ({
    row: {
      TaskListNum,
      Descript,
      Parent,
      DateTL: null,
      IsRepeating: false,
      DateType: "None",
      FromNum: null,
      ObjectType: "None",
      DateTimeEntry: at(-300, "10:00"),
      GlobalTaskFilterType: "Default",
      TaskListStatus: "Active",
      ...more,
    },
    ETag: etag(),
  }));
  /** Who follows which list: [number, user, list]. */
  const followed = [
    [1, 1, 101],
    [2, 1, 110],
    [3, 1, 120],
    [4, 2, 102],
  ];

  const task = (TaskNum, TaskListNum, UserNum, Descript, DateTimeEntry, more = {}) => ({
    TaskNum,
    TaskListNum,
    DateTask: null,
    KeyNum: null,
    Descript,
    TaskStatus: "Viewed",
    IsRepeating: false,
    DateType: "None",
    FromNum: null,
    ObjectType: "None",
    DateTimeEntry,
    UserNum,
    DateTimeFinished: null,
    PriorityDefNum: 7813,
    ReminderGroupId: "",
    ReminderType: [],
    ReminderFrequency: 0,
    DateTimeOriginal: DateTimeEntry,
    DescriptOverride: "",
    IsReadOnly: false,
    Category: null,
    ...more,
  });
  const of = (PatNum) => ({ ObjectType: "Patient", KeyNum: PatNum });
  const tasks = [
    task(501, 101, 2, "Call the laboratory about the crown", at(0, "08:40"), {
      ...of(871),
      PriorityDefNum: 7811,
      Category: 7822,
    }),
    task(
      502,
      101,
      5,
      "She said on the phone that the carrier changes on February 1. Please copy the new card when she is here.",
      at(0, "08:52"),
      {
        ...of(912),
        DescriptOverride: "Ask about the new insurance card",
        PriorityDefNum: 7812,
        Category: 7821,
      },
    ),
    task(503, 101, 2, "Send pictures to the oral surgeon", at(0, "08:20"), of(440)),
    task(504, 101, 6, "Appeal the denied crown", at(-1, "15:10"), of(105)),
    task(505, 101, 6, "Order gloves, size M", at(-1, "11:00")),
    task(506, 101, 1, "Call back about the bill", at(-4, "16:30"), of(287)),
    task(507, 101, 2, "Check the payment plan that ends in March", at(-5, "09:15"), { ...of(1201), IsReadOnly: true }),
    task(508, 110, 1, "New patient form isn't back", at(-6, "10:20"), of(1204)),
    task(509, 111, 5, "Water the plants", at(-2, "07:55")),
    task(510, 121, 6, "Write to the carrier of the father", at(-3, "13:00"), of(911)),
    task(511, 101, 1, "Look at the recall list", at(1, "08:00"), {
      ReminderGroupId: "made-up-1",
      ReminderType: ["Weekly", "Monday"],
      ReminderFrequency: 1,
    }),
  ];
  const versions = new Map(tasks.map((one) => [one.TaskNum, etag()]));
  const notes = [
    {
      TaskNoteNum: 601,
      TaskNum: 501,
      UserNum: 5,
      DateTimeNote: at(0, "08:55"),
      Note: "The lab says the driver left at 8:30.",
    },
    { TaskNoteNum: 602, TaskNum: 502, UserNum: 5, DateTimeNote: at(0, "08:58"), Note: "She has arrived." },
    {
      TaskNoteNum: 603,
      TaskNum: 502,
      UserNum: 1,
      DateTimeNote: at(0, "09:05"),
      Note: "Has the card at home, will send a picture.",
    },
  ];
  const attachments = [
    {
      TaskAttachmentNum: 701,
      TaskNum: 502,
      DocNum: null,
      Description: "What the carrier wrote",
      TextValue: "The new plan begins on February 1.",
    },
  ];
  const histories = [];
  /** Marks: [user, task]. */
  const unread = new Set(["1 501", "1 502", "1 503", "1 504", "1 511"]);
  const prefs = [];

  const refuse = (status, code, title, more) => Object.assign(new Error(title), { status, code, more });
  const taskOf = (number) => {
    const one = tasks.find(({ TaskNum }) => TaskNum === number);
    if (!one) throw refuse(404, "not_found", "There is no such task");
    return one;
  };
  const listOf = (number) => taskLists.find(({ row }) => row.TaskListNum === number);
  const sameVersion = (ETag, ifMatch) => {
    if (ifMatch && ifMatch !== ETag) throw refuse(412, "precondition_failed", "Changed by somebody else");
  };
  const pathOf = (number) => {
    const list = listOf(number);
    return list ? [...pathOf(list.row.Parent), list] : [];
  };
  const isArchived = (number) => pathOf(number).some(({ row }) => row.TaskListStatus === "Archived");
  const inboxUser = (number) => Number(Object.entries(inboxes).find(([, list]) => list === number)?.[0] ?? 0) || null;
  const isReminder = ({ ReminderType }) => ReminderType.length > 0;
  const isDue = (one) => !isReminder(one) || Date.parse(one.DateTimeEntry) <= Date.parse(at(0, "11:59"));
  const isBelow = (one, number) => pathOf(one.TaskListNum).some(({ row }) => row.TaskListNum === number);
  const isOpen = ({ TaskStatus }) => TaskStatus !== "Done";
  const isNew = (user, one) => unread.has(`${user} ${one.TaskNum}`) && isOpen(one) && isDue(one);
  const counted = (user, number) => tasks.filter((one) => isNew(user, one) && isBelow(one, number)).length;
  const follows = (user, number) => followed.some(([, who, list]) => who === user && list === number);
  const isBlocked = (user, number) =>
    prefs.some(
      (one) =>
        one.UserNum === user && one.FkeyType === "TaskListBlock" && one.Fkey === number && one.ValueString === "1",
    );

  const about = ({ ObjectType, KeyNum }) => {
    if (ObjectType !== "Patient" || !KeyNum) return null;
    const one = patients.find(({ PatNum }) => PatNum === KeyNum);
    if (!one) return { IsGone: true, PatNum: null };
    const { PatNum, LName, FName, Preferred = "", MiddleI = "" } = one;
    return { IsGone: false, PatNum, LName, FName, Preferred, MiddleI };
  };
  const notesOf = (number) => notes.filter(({ TaskNum }) => TaskNum === number);
  const viewRow = (user, one) => {
    const own = attachments.filter(({ TaskNum }) => TaskNum === one.TaskNum);
    return {
      Task: { ...one },
      TaskETag: versions.get(one.TaskNum),
      IsUnread: unread.has(`${user} ${one.TaskNum}`),
      IsNew: isNew(user, one),
      TaskListDescript: listOf(one.TaskListNum)?.row.Descript ?? null,
      TaskListPath: pathOf(one.TaskListNum).map(({ row }) => row.Descript),
      HasAttachments: own.length > 0,
      Attachments: own.map(({ TaskAttachmentNum, DocNum, Description }) => ({
        TaskAttachmentNum,
        DocNum,
        Description,
      })),
      About: about(one),
      Notes: notesOf(one.TaskNum).slice(-20),
      NoteCount: notesOf(one.TaskNum).length,
    };
  };

  const view = (user, given) => {
    const number = Number(given.TaskListNum ?? 0);
    const Tab = given.Tab ?? "User";
    const open = number ? listOf(number) : undefined;
    if (number && !open) throw refuse(404, "not_found", "There is no such list");
    const shown = taskLists.filter(({ row }) => {
      if (!given.IncludeArchived && isArchived(row.TaskListNum)) return false;
      if (number) return row.Parent === number;
      if (Tab === "User") return follows(user, row.TaskListNum);
      return ["Main", "Reminders"].includes(Tab) && row.Parent === null;
    });
    const isShown = (one) => {
      const isListed = number
        ? one.TaskListNum === number
        : Tab === "New"
          ? isNew(user, one)
          : Tab === "Patient"
            ? one.ObjectType === "Patient" && one.KeyNum === Number(given.PatNum)
            : Tab === "Appointment"
              ? one.ObjectType === "Appointment" && one.KeyNum === Number(given.AptNum)
              : ["Main", "Reminders"].includes(Tab) && one.TaskListNum === null;
      if (!isListed) return false;
      if (Tab === "Appointment") return true;
      if (!isOpen(one) && !given.FinishedSince) return false;
      if (Tab === "Reminders") return isReminder(one);
      return Tab === "Patient" || isDue(one);
    };
    const rank = (one) => lists.Defs.findIndex(({ DefNum }) => DefNum === one.PriorityDefNum);
    const found = tasks
      .filter(isShown)
      .sort(
        (one, other) =>
          Number(isNew(user, other)) - Number(isNew(user, one)) ||
          rank(one) - rank(other) ||
          Date.parse(one.DateTimeEntry) - Date.parse(other.DateTimeEntry),
      );
    const from = Number(given.Offset ?? 0);
    return {
      Path: pathOf(number).map(({ row, ETag }) => ({
        TaskList: { ...row },
        TaskListETag: ETag,
        InboxUserNum: inboxUser(row.TaskListNum),
        IsArchived: isArchived(row.TaskListNum),
      })),
      Lists: shown.map(({ row, ETag }) => ({
        TaskList: { ...row },
        TaskListETag: ETag,
        Above: Tab === "User" ? pathOf(row.Parent).map((one) => one.row.Descript) : [],
        InboxUserNum: inboxUser(row.TaskListNum),
        NewCount: counted(user, row.TaskListNum),
        IsSubscribed: follows(user, row.TaskListNum),
        IsBlocked: isBlocked(user, row.TaskListNum),
        IsArchived: isArchived(row.TaskListNum),
      })),
      Tasks: found.slice(from, from + Number(given.Limit ?? 500)).map((one) => viewRow(user, one)),
      TaskCount: found.length,
      NewCount: found.filter((one) => isNew(user, one)).length,
      References: [],
      Counts: {
        Open: 0,
        Patient: given.PatNum
          ? tasks.filter((one) => isOpen(one) && one.ObjectType === "Patient" && one.KeyNum === Number(given.PatNum))
              .length
          : null,
      },
      TaskListNums: null,
      UserNums: [user],
      Covers: { PatNums: [] },
      Next: null,
      ServerDateTime: at(0, "11:59"),
    };
  };

  const edit = (user, number) => {
    const Task = taskOf(number);
    const mayChange = !Task.IsReadOnly || (Task.UserNum === user && Task.TaskListNum === inboxes[user]);
    return {
      Task: { ...Task },
      TaskETag: versions.get(number),
      TaskList: listOf(Task.TaskListNum)?.row ?? null,
      InboxUserNum: inboxUser(Task.TaskListNum),
      PatNum: about(Task)?.PatNum ?? null,
      Notes: notesOf(number),
      Attachments: attachments.filter(({ TaskNum }) => TaskNum === number),
      IsUnread: unread.has(`${user} ${number}`),
      About: about(Task),
      References: [],
      Readers: [
        { UserNum: 1, IsUnread: unread.has(`1 ${number}`) },
        { UserNum: 5, IsUnread: false },
      ],
      History: histories.filter(({ TaskNum }) => TaskNum === number),
      May: {
        EditDescription: mayChange,
        Change: mayChange,
        Send: mayChange || Task.TaskListNum === inboxes[user],
        Finish: mayChange || Task.TaskListNum === inboxes[user],
        Delete: !Task.IsReadOnly,
        AddNote: mayChange,
        EditNotes: mayChange,
        DeleteNotes: mayChange,
        SeeHistory: true,
      },
    };
  };

  const saved = (one, more) => ({
    ...one,
    NoteCount: notesOf(one.TaskNum).length,
    NextTaskNum: null,
    CopyTaskNums: [],
    OwnInboxTaskNum: null,
    ...more,
  });
  const keep = (user, one, more = {}) => {
    histories.push({
      ...one,
      TaskHistNum: histories.length + 1,
      UserNumHist: user,
      DateTStamp: now(),
      IsNoteChange: false,
      ...more,
    });
  };
  /** What is no field of the task itself. */
  const notFields = [
    "CopyToTaskListNums",
    "Notify",
    "NotesChanged",
    "MarkRead",
    "MarkUnread",
    "Reason",
    "Notes",
    "Attachments",
  ];
  const fieldsOf = (given) => Object.fromEntries(Object.entries(given).filter(([name]) => !notFields.includes(name)));
  const change = (user, one, given) => {
    const fields = fieldsOf(given);
    if (Object.keys(fields).length > 0 || given.NotesChanged) {
      keep(user, { ...one }, { IsNoteChange: given.NotesChanged === true });
      Object.assign(one, fields);
      if (fields.TaskStatus === "Done") one.DateTimeFinished = given.DateTimeFinished ?? now();
      else if (fields.TaskStatus) one.DateTimeFinished = null;
      versions.set(one.TaskNum, etag());
    }
    if (given.MarkRead) unread.delete(`${user} ${one.TaskNum}`);
    if (given.MarkUnread) unread.add(`${user} ${one.TaskNum}`);
    return saved(one);
  };
  const create = (user, given, TaskListNum = given.TaskListNum) => {
    next += 1;
    const one = task(
      next,
      TaskListNum,
      user,
      given.Descript,
      now(),
      fieldsOf({ ...given, TaskListNum, TaskNum: next }),
    );
    one.DateTimeEntry ??= now();
    if (isReminder(one)) one.ReminderGroupId = `made-up-${next}`;
    tasks.push(one);
    versions.set(next, etag());
    for (const { Note } of given.Notes ?? []) {
      next += 1;
      notes.push({ TaskNoteNum: next, TaskNum: one.TaskNum, UserNum: user, DateTimeNote: now(), Note });
    }
    for (const [, who, list] of followed) if (who !== user && isBelow(one, list)) unread.add(`${who} ${one.TaskNum}`);
    if (given.MarkUnread) unread.add(`${user} ${one.TaskNum}`);
    return one;
  };
  const remove = (all, one) => void all.splice(all.indexOf(one), 1);
  const noteAnswer = (note) => {
    const Task = taskOf(note.TaskNum);
    return { ...note, Task: saved(Task), TaskETag: versions.get(Task.TaskNum) };
  };
  /** Somebody opens it again by writing, unless the page says that it saves the task itself. */
  const written = (user, one, { KeepDone }) => {
    if (KeepDone) return;
    if (one.TaskStatus === "Done") Object.assign(one, { TaskStatus: "Viewed", DateTimeFinished: null });
    keep(user, { ...one }, { IsNoteChange: true });
    versions.set(one.TaskNum, etag());
  };
  const page = (Items) => ({ Items, Next: null, ServerDateTime: at(0, "11:59") });
  const words = (text) =>
    text
      .toLowerCase()
      .match(/"[^"]+"|\S+/g)
      ?.map((one) => one.replaceAll('"', "")) ?? [];
  const search = (given) => {
    const found = tasks.filter((one) => {
      const own = notesOf(one.TaskNum).map(({ Note }) => Note.toLowerCase());
      const texts = [`${one.DescriptOverride} ${one.Descript}`.toLowerCase(), ...(given.IncludeNotes ? own : [])];
      return (
        (given.IncludeDone || isOpen(one)) &&
        (!given.TaskNums?.length || given.TaskNums.includes(one.TaskNum)) &&
        (!given.UserNum || one.UserNum === given.UserNum) &&
        (!given.PatNum || (one.ObjectType === "Patient" && one.KeyNum === given.PatNum)) &&
        (!given.PriorityDefNum || one.PriorityDefNum === given.PriorityDefNum) &&
        (!given.TaskListName ||
          listOf(one.TaskListNum)?.row.Descript.toLowerCase().includes(given.TaskListName.toLowerCase())) &&
        texts.some((text) => words(given.Including ?? "").every((word) => text.includes(word))) &&
        !texts.some((text) => words(given.Excluding ?? "").some((word) => text.includes(word)))
      );
    });
    if (
      given.TaskListName &&
      !taskLists.some(({ row }) => row.Descript.toLowerCase().includes(given.TaskListName.toLowerCase()))
    )
      throw refuse(422, "task_list_not_found", "No list has this in its name");
    return {
      Items: found.slice(0, given.Limit ?? 50).map((one) => ({
        ...one,
        TaskListPath: pathOf(one.TaskListNum)
          .map(({ row }) => row.Descript)
          .join(" / "),
        Notes: notesOf(one.TaskNum),
      })),
      HasMore: found.length > (given.Limit ?? 50),
      ServerDateTime: at(0, "11:59"),
    };
  };
  const noteOf = (number) => {
    const one = notes.find(({ TaskNoteNum }) => TaskNoteNum === number);
    if (!one) throw refuse(404, "not_found", "There is no such note");
    return one;
  };
  const attachmentOf = (number) => {
    const one = attachments.find(({ TaskAttachmentNum }) => TaskAttachmentNum === number);
    if (!one) throw refuse(404, "not_found", "There is no such attachment");
    return one;
  };

  /** By method and address: (user, what was sent, the number in the address, If-Match). */
  const routes = {
    "GET /api/v1/tasks/View": (user, given) => view(user, given),
    "GET /api/v1/tasks/Mine": (user, { TaskNums }) => ({
      Items: tasks
        .filter((one) => !TaskNums || String(TaskNums).split(",").includes(String(one.TaskNum)))
        .filter((one) => isOpen(one) && followed.some(([, who, list]) => who === user && isBelow(one, list)))
        .map((one) => ({
          Task: { ...one },
          TaskETag: versions.get(one.TaskNum),
          IsUnread: unread.has(`${user} ${one.TaskNum}`),
          IsNew: unread.has(`${user} ${one.TaskNum}`),
          LastNoteUserNum: notesOf(one.TaskNum).at(-1)?.UserNum ?? null,
          IsListBlocked: isBlocked(user, one.TaskListNum),
          IsListArchived: isArchived(one.TaskListNum),
          TaskListDescript: listOf(one.TaskListNum)?.row.Descript ?? null,
          About: about(one),
        })),
      TaskListNums: [],
      BlockedMakesSound: false,
      ServerDateTime: at(0, "11:59"),
    }),
    "POST /api/v1/tasks/Search": (_user, given) => search(given),
    "GET /api/v1/tasks/{}/Edit": (user, _given, number) => edit(user, number),
    "POST /api/v1/tasks": (user, given) => {
      const one = create(user, given);
      const copies = (given.CopyToTaskListNums ?? []).map((list) => create(user, given, list).TaskNum);
      return saved(one, { CopyTaskNums: copies });
    },
    "PUT /api/v1/tasks/{}": (user, given, number, ifMatch) => {
      const one = taskOf(number);
      sameVersion(versions.get(number), ifMatch);
      if (given.Reason === "SentToMe") given.TaskListNum = inboxes[user];
      return change(user, one, given);
    },
    "DELETE /api/v1/tasks/{}": (user, _given, number, ifMatch) => {
      const one = taskOf(number);
      sameVersion(versions.get(number), ifMatch);
      keep(user, { ...one });
      remove(tasks, one);
    },
    "POST /api/v1/tasks/{}/Copy": (user, given, number) => {
      const one = create(user, { ...taskOf(number), ...given, DateTimeEntry: taskOf(number).DateTimeEntry });
      for (const note of notesOf(number)) {
        next += 1;
        notes.push({ ...note, TaskNoteNum: next, TaskNum: one.TaskNum });
      }
      return saved(one);
    },
    "POST /api/v1/tasks/{}/MarkRead": (user, _given, number) => {
      if (!isDue(taskOf(number))) throw refuse(409, "future_reminder", "This reminder is due later");
      unread.delete(`${user} ${number}`);
      return saved(taskOf(number));
    },
    "POST /api/v1/tasks/{}/Log": () => undefined,
    "GET /api/v1/tasklists/Tree": (user) => ({
      Items: taskLists
        .map(({ row }) => ({
          ...row,
          InboxUserNums: inboxUser(row.TaskListNum) ? [inboxUser(row.TaskListNum)] : [],
          IsArchived: isArchived(row.TaskListNum),
          IsSubscribed: follows(user, row.TaskListNum),
          IsBlocked: isBlocked(user, row.TaskListNum),
        }))
        .sort((one, other) => one.Descript.localeCompare(other.Descript)),
      ServerDateTime: at(0, "11:59"),
    }),
    "GET /api/v1/tasklists/Counts": (user, { Parent, Trunk }) =>
      page(
        taskLists
          .filter(({ row }) =>
            Parent
              ? row.Parent === Number(Parent)
              : Trunk === "Subscribed"
                ? follows(user, row.TaskListNum)
                : row.Parent === null,
          )
          .map(({ row: { TaskListNum } }) => ({
            TaskListNum,
            OpenCount: tasks.filter((one) => isOpen(one) && isBelow(one, TaskListNum)).length,
            UnreadCount: counted(user, TaskListNum),
          })),
      ),
    "GET /api/v1/tasklists/{}": (_user, _given, number) => {
      const list = listOf(number);
      if (!list) throw refuse(404, "not_found", "There is no such list");
      return { ...list.row };
    },
    "POST /api/v1/tasklists": (_user, given) => {
      next += 1;
      const { row } = taskLists[0];
      const list = {
        row: { ...row, ObjectType: "None", ...given, TaskListNum: next, DateTimeEntry: now() },
        ETag: etag(),
      };
      taskLists.push(list);
      return { ...list.row };
    },
    "PUT /api/v1/tasklists/{}": (_user, given, number, ifMatch) => {
      const list = listOf(number);
      sameVersion(list.ETag, ifMatch);
      Object.assign(list.row, given);
      list.ETag = etag();
      return { ...list.row };
    },
    "DELETE /api/v1/tasklists/{}": (_user, _given, number) => {
      if (tasks.some((one) => isBelow(one, number)) || taskLists.some(({ row }) => row.Parent === number))
        throw refuse(409, "in_use", "There are tasks or lists in it");
      if (inboxUser(number)) throw refuse(409, "is_inbox", "It is somebody's inbox");
      remove(taskLists, listOf(number));
    },
    "POST /api/v1/tasklists/{}/Move": (_user, { Parent }, number) => {
      Object.assign(listOf(number).row, { Parent });
      return { ...listOf(number).row };
    },
    "POST /api/v1/tasklists/{}/Archive": (_user, _given, number) => {
      listOf(number).row.TaskListStatus = "Archived";
      return { ...listOf(number).row };
    },
    "POST /api/v1/tasklists/{}/Unarchive": (_user, _given, number) => {
      listOf(number).row.TaskListStatus = "Active";
      return { ...listOf(number).row };
    },
    "GET /api/v1/tasksubscriptions": (_user, { UserNum, TaskListNum }) =>
      page(
        followed
          .filter(([, who, list]) => who === Number(UserNum) && list === Number(TaskListNum))
          .map(([TaskSubscriptionNum, who, list]) => ({
            TaskSubscriptionNum,
            UserNum: who,
            TaskListNum: list,
            TaskNum: null,
          })),
      ),
    "GET /api/v1/tasksubscriptions/{}": (_user, _given, number) => ({ TaskSubscriptionNum: number }),
    "POST /api/v1/tasksubscriptions": (user, { TaskListNum }) => {
      if (follows(user, TaskListNum)) throw refuse(409, "already_subscribed", "You follow it already");
      next += 1;
      followed.push([next, user, TaskListNum]);
      return { TaskSubscriptionNum: next, UserNum: user, TaskListNum, TaskNum: null };
    },
    "DELETE /api/v1/tasksubscriptions/{}": (_user, _given, number) =>
      remove(
        followed,
        followed.find(([one]) => one === number),
      ),
    "GET /api/v1/tasknotes/{}": (_user, _given, number) => ({ ...noteOf(number) }),
    "POST /api/v1/tasknotes": (user, given) => {
      const one = taskOf(given.TaskNum);
      next += 1;
      const note = { TaskNoteNum: next, TaskNum: given.TaskNum, UserNum: user, DateTimeNote: now(), Note: given.Note };
      notes.push(note);
      written(user, one, given);
      return noteAnswer(note);
    },
    "PUT /api/v1/tasknotes/{}": (user, given, number) => {
      const note = noteOf(number);
      Object.assign(note, { Note: given.Note ?? note.Note, DateTimeNote: given.DateTimeNote ?? note.DateTimeNote });
      written(user, taskOf(note.TaskNum), given);
      return noteAnswer(note);
    },
    "DELETE /api/v1/tasknotes/{}": (_user, _given, number) => remove(notes, noteOf(number)),
    "GET /api/v1/taskattachments/{}": (_user, _given, number) => ({ ...attachmentOf(number) }),
    "POST /api/v1/taskattachments": (_user, given) => {
      next += 1;
      attachments.push({ DocNum: null, TextValue: "", ...given, TaskAttachmentNum: next });
      return { ...attachments.at(-1) };
    },
    "PUT /api/v1/taskattachments/{}": (_user, given, number) => ({ ...Object.assign(attachmentOf(number), given) }),
    "DELETE /api/v1/taskattachments/{}": (_user, _given, number) => remove(attachments, attachmentOf(number)),
    "GET /api/v1/userodprefs": (user, { FkeyType }) =>
      page(prefs.filter((one) => one.UserNum === user && one.FkeyType === FkeyType)),
    "POST /api/v1/userodprefs/Set": (user, { Items }) => {
      for (const { FkeyType, Fkey = 0, ValueString } of Items) {
        const one = prefs.find((row) => row.UserNum === user && row.FkeyType === FkeyType && row.Fkey === Fkey);
        if (one) one.ValueString = ValueString;
        else
          prefs.push({ UserOdPrefNum: prefs.length + 1, UserNum: user, FkeyType, Fkey, ValueString, ClinicNum: null });
      }
    },
  };
  /** As if a colleague had done it at another computer. */
  const byOthers = (user, number, given) => change(user, taskOf(number), given);
  /** The version that stands in the header of an answer. */
  const etagOf = (name, number) => {
    if (!number) return undefined;
    if (name.includes("/tasks/")) return versions.get(number);
    return name.includes("/tasklists/") ? listOf(number)?.ETag : '"1"';
  };
  return { routes, byOthers, taskOf, etagOf };
}
