// SPDX-License-Identifier: AGPL-3.0-or-later
// Workflow as a server would have it: jobs, runs, items, templates and settings, all invented. For dev/pretend.mjs and the tests.

const minute = 60_000;
const hour = 60 * minute;
const day = 24 * hour;

const reminderSchema = {
  type: "object",
  required: ["Channels"],
  $defs: {
    Filing: {
      type: "object",
      title: "Task when still unconfirmed",
      properties: {
        TaskListNum: { type: ["integer", "null"], title: "Task list" },
        HoursBefore: { type: "integer", title: "Hours before", minimum: 1, maximum: 72, default: 4 },
      },
    },
    Step: {
      type: "object",
      required: ["Before"],
      properties: {
        Before: { type: "string", format: "duration-hms", title: "Before the visit" },
        TemplateNum: { type: ["integer", "null"], title: "Template" },
      },
    },
  },
  properties: {
    Channels: { type: "array", title: "Send by", items: { type: "string", enum: ["Text", "Email"] } },
    Steps: { type: "array", title: "Reminders", items: { $ref: "#/$defs/Step" } },
    AskToConfirm: { type: "boolean", title: "Ask the patient to confirm", default: true },
    Task: { $ref: "#/$defs/Filing" },
  },
};
const triggers = ["Schedule", "Manual"];
const types = [
  {
    JobType: "AppointmentReminder",
    Title: "Appointment reminders",
    Description: "Reminds patients of their visits at set times before them, and asks them to confirm.",
    Category: "Messaging",
    Availability: "Available",
    Triggers: triggers,
    SettingsSchema: reminderSchema,
    DefaultSettings: { Channels: ["Text"], Steps: [{ Before: "24:00:00" }] },
    AllowsMultiple: true,
  },
  {
    JobType: "RecallReminder",
    Title: "Recalls",
    Description: "Reminds patients whose recall is due and who have nothing scheduled.",
    Category: "Messaging",
    Availability: "Available",
    Triggers: triggers,
    SettingsSchema: { type: "object", properties: { MaxPerRun: { type: "integer", title: "Most in one run" } } },
    AllowsMultiple: true,
  },
  {
    JobType: "InsuranceCheck",
    Title: "Insurance check",
    Description: "Asks payers for the eligibility and the benefits of patients with a visit ahead.",
    Category: "Insurance",
    Availability: "Available",
    Triggers: ["Schedule"],
    SettingsSchema: { type: "object", properties: { DaysAhead: { type: "integer", title: "Days ahead", minimum: 1 } } },
    AllowsMultiple: false,
  },
  {
    JobType: "StaffList",
    Title: "Staff list",
    Description: "Files one task each morning with what the front desk should look at.",
    Category: "Practice",
    Availability: "Available",
    Triggers: triggers,
    SettingsSchema: { type: "object", properties: { TaskListNum: { type: "integer", title: "Task list" } } },
    AllowsMultiple: false,
  },
  {
    JobType: "FollowUpSequence",
    Title: "Follow-up sequence",
    Description: "Steps in order for one group of patients, such as those with unscheduled treatment.",
    Category: "Messaging",
    Availability: "Available",
    Triggers: [...triggers, "Event"],
    EventTypes: ["appointment.created", "appointment.updated"],
    SettingsSchema: { type: "object", properties: {} },
    AllowsMultiple: true,
  },
  {
    JobType: "FaxFollowUp",
    Title: "Fax follow-up",
    Description: "Sends a fax again that the other side didn't take.",
    Category: "Claims",
    Availability: "Unconfigured",
    Triggers: triggers,
    SettingsSchema: { type: "object", properties: {} },
    AllowsMultiple: true,
  },
];

const catalog = (TaskListNum) => [
  {
    Key: "Workflow.AlertTask.TaskListNum",
    Group: "Task for alerts",
    Order: 1,
    Label: "Task list",
    Description: "Where a task is filed when a job fails.",
    Kind: "Setting",
    Type: "Reference",
    ReferenceKind: "TaskList",
    IsNullable: true,
    Default: null,
    Value: TaskListNum,
    Permission: "WorkflowSetup",
  },
  {
    Key: "Workflow.AlertTask.After",
    Group: "Task for alerts",
    Order: 2,
    Label: "File it after",
    Kind: "Setting",
    Type: "Duration",
    Default: "00:15:00",
    Value: "00:15:00",
    Permission: "WorkflowSetup",
  },
  {
    Key: "Workflow.KeepRunsDays",
    Group: "History",
    Order: 3,
    Label: "Keep runs",
    Unit: "days",
    Kind: "Setting",
    Type: "Integer",
    Minimum: 30,
    Default: 400,
    Value: 400,
    Permission: "SecurityAdmin",
  },
];

/** `people`: who the items are about, `{ PatNum, LName, FName }`. */
export function makeWorkflow({ start = Date.now(), people, refuse }) {
  const at = (ago) => new Date(start - ago).toISOString();
  const list = (Items, more = {}) => ({ Items, Next: null, ServerDateTime: at(0), ...more });
  const person = (index) => people[index % people.length];
  const daily = (...Times) => ({ Kind: "Schedule", Schedule: { Kind: "Daily", Times, SkipClosedDates: true } });
  const job = (JobNum, JobType, Name, Trigger, LastRunNum, LastRunState, ago, ahead, more) => ({
    JobNum,
    JobType,
    Name,
    Description: "",
    ClinicNum: null,
    Enabled: true,
    Trigger,
    TriggerFrom: "Job",
    Settings: {},
    StartAt: at(30 * day),
    State: "Idle",
    LastRunNum,
    LastRunAt: ago === null ? null : at(ago),
    LastRunState,
    NextRunAt: ahead === null ? null : at(-ahead),
    Availability: types.find((one) => one.JobType === JobType)?.Availability ?? "Available",
    ActsAsUserNum: null,
    ...more,
  });
  const off = { Enabled: false, State: "Paused" };
  let jobs = [
    job(
      1,
      "AppointmentReminder",
      "Reminders 72, 24 and 2 hours before",
      daily("09:00"),
      31,
      "PartlySucceeded",
      12 * minute,
      day,
      {
        Description: "Every patient with an appointment",
        Settings: {
          Channels: ["Text", "Email"],
          Steps: [
            { Before: "72:00:00", TemplateNum: 11 },
            { Before: "24:00:00", TemplateNum: 11 },
            { Before: "02:00:00" },
          ],
          AskToConfirm: true,
          Task: { HoursBefore: 4 },
        },
      },
    ),
    job(2, "RecallReminder", "Recall, due next month", daily("09:00"), 28, "Succeeded", 3 * day, 4 * day, {
      Settings: { MaxPerRun: 50 },
    }),
    job(3, "InsuranceCheck", "Insurance check", daily("06:00"), 32, "Running", 2 * minute, day, {
      State: "Running",
      TriggerFrom: "Practice",
      Settings: { DaysAhead: 7 },
    }),
    job(4, "StaffList", "Morning staff list", daily("09:00"), 30, "Failed", 13 * minute, day, { State: "Failing" }),
    job(
      5,
      "FollowUpSequence",
      "Unscheduled treatment follow-up",
      { Kind: "Manual" },
      27,
      "Cancelled",
      4 * day,
      null,
      off,
    ),
    job(6, "FaxFollowUp", "Faxes that didn't go", daily("10:00"), null, null, null, null, off),
    job(7, "KindOfAnotherServer", "Something else", daily("10:00"), null, null, null, null, off),
  ];
  const run = (RunNum, JobNum, State, Trigger, ago, minutes, Counts, more) => ({
    RunNum,
    JobNum,
    JobType: jobs.find((one) => one.JobNum === JobNum).JobType,
    State,
    Trigger,
    DateTimeQueued: at(ago),
    DateTimeStart: State === "Queued" ? null : at(ago - 1000),
    DateTimeEnd: minutes === null ? null : at(ago - minutes * minute),
    Counts,
    Errors: [],
    ...more,
  });
  let runs = [
    run(32, 3, "Running", "Schedule", 2 * minute, null, { Done: 6 }),
    run(31, 1, "PartlySucceeded", "Schedule", 12 * minute, 1, { Sent: 18, Skipped: 4, Failed: 2 }),
    run(
      30,
      4,
      "Failed",
      "Schedule",
      13 * minute,
      0,
      {},
      {
        Errors: [{ Code: "task_list_missing", Message: "The task list of this job doesn't exist any more." }],
      },
    ),
    run(28, 2, "Succeeded", "Schedule", 3 * day, 2, { Sent: 31, Skipped: 9 }),
    run(27, 5, "Cancelled", "Manual", 4 * day, 1, { Sent: 2 }, { Note: "A trial before the new year" }),
  ];
  const item = (RunItemNum, who, Step, Channel, Recipient, Outcome, Reason, more) => ({
    RunItemNum,
    RunNum: 31,
    JobNum: 1,
    JobType: "AppointmentReminder",
    JobName: "Reminders 72, 24 and 2 hours before",
    PatNum: person(who).PatNum,
    AptNum: 500 + who,
    ClaimNum: null,
    Step,
    Channel,
    Recipient,
    Outcome,
    Reason,
    ReasonDetail: null,
    References: [],
    DateTimeOccurred: at(12 * minute - RunItemNum * 1000),
    ScheduledFor: null,
    ...more,
  });
  const items = [
    item(1, 0, "24 h", "Text", "(503) 555-0141", "Sent", "None"),
    item(2, 1, "72 h", "Text", "(503) 555-0142", "Sent", "None"),
    item(3, 2, "24 h", "Text", null, "Skipped", "NoTextConsent"),
    item(4, 3, "24 h", "Email", "sam@example.com", "Failed", "ProviderRejected", {
      ReasonDetail: "The address of appointment 503 doesn't exist.",
      References: [{ Kind: "Appointment", Num: 503, Text: "appointment 503", Short: "the cleaning on Jan 1" }],
    }),
    item(5, 4, "2 h", "Text", "(503) 555-0145", "Deferred", "QuietHours", { ScheduledFor: at(-22 * hour) }),
  ];
  const text = (TemplateNum, Name, Channel, JobNum, Step, Body, more) => ({
    TemplateNum,
    Name,
    Channel,
    JobNum,
    Step,
    Language: "en",
    Subject: null,
    Body,
    BodyHtml: null,
    Variables: [
      { Name: "PatientFirstName", Description: "The patient's first name" },
      { Name: "AppointmentDateTime", Description: "Day and time of the visit" },
    ],
    DateTimeModified: at(9 * day),
    ...more,
  });
  let templates = [
    text(
      11,
      "Reminder",
      "Text",
      1,
      "24 h",
      "Hi {PatientFirstName}, we see you {AppointmentDateTime}. Reply C to confirm.",
    ),
    text(12, "Recall", "Email", null, null, "It is time for your next visit.", { Subject: "Time for a visit" }),
  ];
  let sending = { Enabled: true, Mode: "Live", StopsManualMessages: false, TestRecipients: [], Reason: null };
  let calendar = {
    TimeZone: "America/Los_Angeles",
    QuietHours: ["Saturday", "Sunday"].map((DayOfWeek) => ({ DayOfWeek, Start: "18:00", End: "09:00" })),
    Channels: ["Text", "Voice"],
    QuietDates: ["2027-07-05"],
  };
  let values = Object.fromEntries(catalog(null).map(({ Key, Value }) => [Key, Value]));
  let last = 100;

  const one = (all, key, number, name) =>
    all.find((some) => some[key] === number) ?? throwIt(404, "not_found", `No such ${name}`);
  const throwIt = (...why) => {
    throw refuse(...why);
  };
  const change = (all, key, number, more) => all.map((some) => (some[key] === number ? { ...some, ...more } : some));

  const routes = {
    "GET /workflow/jobtypes": () => list(types),
    "GET /workflow/jobs": () => list(jobs),
    "GET /workflow/jobs/{}": ({ nums }) => one(jobs, "JobNum", nums[0], "job"),
    "POST /workflow/jobs": ({ given }) => {
      const made = { ...job(++last, given.JobType, given.Name, given.Trigger, null, null, null, null, off), ...given };
      jobs = [...jobs, made];
      return made;
    },
    "PUT /workflow/jobs/{}": ({ nums, given }) => {
      one(jobs, "JobNum", nums[0], "job");
      const State = given.Enabled === undefined ? {} : { State: given.Enabled ? "Idle" : "Paused" };
      jobs = change(jobs, "JobNum", nums[0], { ...given, ...State });
      return one(jobs, "JobNum", nums[0], "job");
    },
    "DELETE /workflow/jobs/{}": ({ nums }) => {
      if (one(jobs, "JobNum", nums[0], "job").State === "Running")
        throwIt(409, "run_in_progress", "A run is in progress");
      jobs = jobs.filter(({ JobNum }) => JobNum !== nums[0]);
    },
    "POST /workflow/jobs/{}/Preview": ({ nums }) => ({
      JobNum: nums[0],
      AsOf: at(0),
      Counts: { Sent: 2, Skipped: 1 },
      Items: [0, 1, 2].map((who) => ({
        PatNum: person(who).PatNum,
        PatientName: `${person(who).LName}, ${person(who).FName}`,
        Step: "24 h",
        Channel: "Text",
        Recipient: who === 2 ? null : `(503) 555-014${who + 1}`,
        TemplateNum: 11,
        Outcome: who === 2 ? "WouldSkip" : "WouldSend",
        Reason: who === 2 ? "NoTextConsent" : "None",
        ScheduledFor: at(-hour),
        Text: `Hi ${person(who).FName}, we see you tomorrow. Reply C to confirm.`,
      })),
      Next: null,
    }),
    "POST /workflow/jobs/{}/Run": ({ nums, given }) => {
      const { Enabled, JobNum } = one(jobs, "JobNum", nums[0], "job");
      if (!Enabled) throwIt(409, "job_disabled", "The job is off");
      const made = run(++last, JobNum, "Queued", "Manual", 0, null, {}, { Note: given?.Note ?? null });
      runs = [made, ...runs];
      return made;
    },
    "GET /workflow/runs": () => list(runs),
    "POST /workflow/runs/{}/Cancel": ({ nums }) => {
      runs = change(runs, "RunNum", nums[0], { State: "Cancelled", DateTimeEnd: at(0) });
      return one(runs, "RunNum", nums[0], "run");
    },
    "GET /workflow/runs/{}/items": ({ nums }) => list(items.filter(({ RunNum }) => RunNum === nums[0])),
    "GET /workflow/history": ({ given }) => list(items.filter(({ PatNum }) => PatNum === Number(given.PatNum))),
    "GET /workflow/templates": () => list(templates),
    "GET /workflow/templates/{}": ({ nums }) => one(templates, "TemplateNum", nums[0], "template"),
    "POST /workflow/templates": ({ given }) => {
      const made = { ...text(++last, given.Name, given.Channel, null, null, given.Body), ...given };
      templates = [...templates, made];
      return made;
    },
    "PUT /workflow/templates/{}": ({ nums, given }) => {
      templates = change(templates, "TemplateNum", nums[0], given);
      return one(templates, "TemplateNum", nums[0], "template");
    },
    "DELETE /workflow/templates/{}": ({ nums }) => {
      templates = templates.filter(({ TemplateNum }) => TemplateNum !== nums[0]);
    },
    "POST /workflow/templates/{}/Preview": ({ given }) => {
      const Body = (given.Body ?? "")
        .replaceAll("{PatientFirstName}", "Alex")
        .replaceAll("{AppointmentDateTime}", "Monday at 9:00 AM");
      const UnknownVariables = [...Body.matchAll(/\{(\w+)\}/g)].map(([, name]) => name);
      return { Subject: given.Subject, Body, Length: Body.length, Segments: 1, MissingVariables: [], UnknownVariables };
    },
    "GET /workflow/sending": () => sending,
    "PUT /workflow/sending": ({ given }) => {
      sending = { ...sending, ...given };
      return sending;
    },
    "GET /workflow/calendar": () => calendar,
    "PUT /workflow/calendar": ({ given }) => {
      calendar = { ...calendar, ...given };
      return calendar;
    },
  };
  return {
    routes,
    catalog: () => list(catalog(null).map((entry) => ({ Part: "Workflow", ...entry }))),
    values: () => ({ Part: "Workflow", Values: values }),
    setValues: (Values) => {
      values = { ...values, ...Values };
      return { Part: "Workflow", Values: values };
    },
    names: (Records) => ({
      References: Records.map(({ Kind, Num }) => {
        const who = Kind === "Patient" ? people.find(({ PatNum }) => PatNum === Num) : person(Num - 500);
        const Name = who ? `${who.LName}, ${who.FName}` : "";
        return Kind === "Patient"
          ? { Kind, Num, Text: `patient ${Num}`, Name }
          : { Kind, Num, Text: `appointment ${Num}`, Name: `Cleaning of ${Name}`, Subject: "Jan 1, 9:00 AM, cleaning" };
      }),
    }),
  };
}
