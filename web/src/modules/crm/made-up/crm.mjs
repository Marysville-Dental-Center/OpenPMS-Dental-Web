// SPDX-License-Identifier: AGPL-3.0-or-later
// An invented inbox with its contacts, calls and voicemails, for the made-up web server and the tests. What is saved stays until it ends.

const minute = 60_000;
const hour = 60 * minute;
const day = 24 * hour;

/** `refuse(status, code, title, more)` gives what is thrown for a refusal, `sound()` what is heard. */
export function makeCrm({ start = Date.now(), refuse, sound }) {
  const at = (ago) => new Date(start - ago).toISOString();
  const now = () => new Date().toISOString();
  let last = 900;

  const contact = (ContactNum, name, Stage, more = {}) => {
    const [FName = null, LName = null] = name ? name.split(" ") : [];
    const Phone = more.IsNoCallerId ? null : `+150355501${ContactNum}`;
    return {
      ContactNum,
      ETag: `"c${ContactNum}-1"`,
      Phone,
      OtherPhones: [],
      IsNoCallerId: false,
      DisplayName: name || (Phone ? `(503) 555-01${ContactNum}` : "(no caller ID)"),
      FName,
      LName,
      Category: Stage === "Spam" ? "Spam" : Stage === "Business" ? "Business" : "Prospect",
      Stage,
      LostReason: null,
      AssignedUserNum: null,
      FollowUpAt: null,
      IsOptedOut: false,
      ReferralSource: null,
      IsReferralSourceListed: null,
      OpenInboxReasons: [],
      DateTimeCreated: at(40 * day),
      DateTimeLastInbound: at(3 * day),
      Contacted: { State: "NotYet", DateTime: null },
      Booking: { State: "None", AptNum: null, AptDateTime: null },
      ...more,
    };
  };
  let contacts = [
    contact(83, "Nils Sample", "Lead", {
      AssignedUserNum: 1,
      ReferralSource: "A friend",
      IsReferralSourceListed: true,
      FollowUpAt: at(-2 * hour),
      OtherPhones: ["+15035550139"],
      Contacted: { State: "Tried", DateTime: at(17 * hour) },
      DateTimeLastInbound: at(21 * minute),
    }),
    contact(58, "", "New", { CallerName: "EXAMPLE O", DateTimeLastInbound: at(44 * minute) }),
    contact(71, "Ines Mockup", "NewPatient", {
      AssignedUserNum: 2,
      Contacted: { State: "Reached", DateTime: at(2 * day) },
      Booking: { State: "Scheduled", AptNum: 1, AptDateTime: at(-6 * day) },
      DateTimeLastInbound: at(2 * hour),
    }),
    contact(64, "Olga Placeholder", "Lead", {
      FollowUpAt: at(3 * hour),
      Contacted: { State: "Reached", DateTime: at(5 * day) },
      DateTimeLastInbound: at(5 * day),
    }),
    contact(47, "Finn Specimen", "ExistingPatient", {
      Contacted: { State: "Reached", DateTime: at(hour) },
      Booking: { State: "FirstVisitDone", AptNum: 2, AptDateTime: at(200 * day) },
      DateTimeLastInbound: at(hour),
    }),
    contact(90, "", "New", { IsNoCallerId: true, DateTimeLastInbound: at(26 * hour) }),
    contact(22, "Example Lab", "Business", { DateTimeLastInbound: at(6 * day) }),
    contact(23, "", "Spam", { DateTimeLastInbound: at(9 * day) }),
    contact(36, "Dana Trial", "Lost", { LostReason: "TooFar", DateTimeLastInbound: at(12 * day) }),
  ];
  const item = (InboxItemNum, ContactNum, Reason, ago, more = {}) => ({
    InboxItemNum,
    ContactNum,
    Reason,
    IsOpen: true,
    DateTimeOpened: at(ago),
    DateTimeLastEvent: at(ago),
    Resolution: null,
    ResolvedByUserNum: null,
    ResolutionNote: null,
    ClosedByResource: null,
    DateTimeResolved: null,
    ...more,
  });
  let items = [
    item(301, 83, "Voicemail", 21 * minute),
    item(302, 58, "NewNumber", 44 * minute),
    item(303, 58, "MissedCall", 44 * minute),
    item(304, 71, "InboundText", 2 * hour),
    item(305, 64, "FollowUpDue", 3 * hour),
    item(306, 47, "CallNote", hour),
    item(307, 90, "Voicemail", 26 * hour),
    item(308, 36, "MissedCall", 30 * hour, {
      IsOpen: false,
      Resolution: "Handled",
      ResolvedByUserNum: 2,
      ResolutionNote: "Called back. Too far away for them.",
      DateTimeResolved: at(28 * hour),
    }),
    item(309, 22, "MissedCall", 50 * hour, {
      IsOpen: false,
      Resolution: "Responded",
      ResolvedByUserNum: 1,
      ClosedByResource: "/comm/calls/42",
      DateTimeResolved: at(49 * hour),
    }),
  ];
  const latest = {
    83: "I am looking for a dentist for a first visit, mornings are best.",
    71: "Is 9 AM on Tuesday still all right?",
    90: "Hello, please call me back.",
  };
  const call = (CallNum, ContactNum, Direction, Outcome, ago, Duration, more = {}) => {
    const one = contacts.find((each) => each.ContactNum === ContactNum);
    return {
      CallNum,
      ContactNum,
      ContactName: one?.FName ? one.DisplayName : null,
      CallerName: one?.CallerName ?? null,
      PatNum: null,
      Direction,
      State: "Ended",
      Outcome,
      Phone: one?.Phone ?? null,
      AnsweredByUserNum: null,
      DateTimeStart: at(ago),
      Duration,
      HasRecording: false,
      ...more,
    };
  };
  const calls = [
    call(46, 83, "Inbound", "MenuVoicemail", 21 * minute, "00:00:41"),
    call(45, 58, "Inbound", "RingHangup", 44 * minute, "00:00:18"),
    call(44, 47, "Inbound", "AnsweredByStaff", hour, "00:03:12", { AnsweredByUserNum: 2, HasRecording: true }),
    call(43, 83, "Outbound", "OutboundUnanswered", 17 * hour, "00:00:25"),
    call(42, 22, "Outbound", "OutboundAnswered", 49 * hour, "00:01:05", { AnsweredByUserNum: 1 }),
  ];
  const note = (NoteNum, ContactNum, AuthorUserNum, ago, Body, more = {}) => ({
    NoteNum,
    ETag: `"n${NoteNum}-1"`,
    ContactNum,
    CallNum: null,
    TextNum: null,
    AuthorUserNum,
    Body,
    RevisionCount: 0,
    DateTimeCreated: at(ago),
    DateTimeModified: null,
    ...more,
  });
  const text = (TextNum, ContactNum, Direction, ago, Body, more = {}) => ({
    TextNum,
    ContactNum,
    Direction,
    Channel: "Sms",
    Phone: contacts.find((one) => one.ContactNum === ContactNum)?.Phone,
    Body,
    Media: [],
    State: Direction === "Inbound" ? "Received" : "Sent",
    SentBy: null,
    SentByUserNum: null,
    DateTime: at(ago),
    ...more,
  });
  const voicemail = (VoicemailNum, ContactNum, ago, Transcript, more = {}) => {
    const one = contacts.find((each) => each.ContactNum === ContactNum);
    return {
      VoicemailNum,
      CallNum: VoicemailNum,
      ContactNum,
      ContactName: one?.FName ? one.DisplayName : null,
      Phone: one?.Phone ?? null,
      Mailbox: "Front desk",
      Duration: "00:00:41",
      Transcript,
      HeardByUserNums: [],
      IsAvailable: true,
      DateTimeLeft: at(ago),
      ...more,
    };
  };
  const voicemails = [
    voicemail(51, 83, 21 * minute, latest[83], { HeardByUserNums: [1] }),
    voicemail(50, 90, 26 * hour, latest[90]),
    voicemail(49, 64, 90 * day, null, { IsAvailable: false }),
  ];

  let notes = [
    note(61, 47, 2, 3 * day, "Asked about a cleaning; works days."),
    note(62, 83, 1, 2 * day, "Asked about insurance; sent our list of plans."),
    note(63, 83, 2, 17 * hour, "No answer, try again in the morning.", { CallNum: 43, RevisionCount: 1 }),
  ];
  let texts = [
    text(71, 83, "Outbound", 20 * hour, "Thanks for calling! Reply with a good time for a call back.", {
      SentBy: "Staff",
      SentByUserNum: 1,
      State: "Delivered",
      DateTimeDelivered: at(20 * hour),
    }),
    text(72, 71, "Inbound", 2 * hour, latest[71]),
    text(73, 83, "Inbound", 19 * hour, "Here is my insurance card.", {
      Channel: "Mms",
      Media: [{ MediaIndex: 1, ContentType: "image/png", Bytes: 900 }],
    }),
  ];
  const changes = [
    {
      ContactNum: 83,
      Kind: "Change",
      Resource: "/comm/contacts/83",
      DateTime: at(22 * hour),
      UserNum: 1,
      Summary: "",
      Change: { Action: "Classified", From: "New", To: "Lead" },
    },
  ];
  const entriesOf = (ContactNum) => {
    const own = (one) => one.ContactNum === ContactNum;
    const on = (name, number) => notes.filter((one) => one[name] === number);
    return [
      ...calls.filter(own).map((one) => ({
        Kind: "Call",
        Key: one.CallNum,
        Resource: `/comm/calls/${one.CallNum}`,
        DateTime: one.DateTimeStart,
        Direction: one.Direction,
        UserNum: one.AnsweredByUserNum,
        Summary: one.Outcome === "OutboundUnanswered" ? "Not answered" : one.Duration.slice(4),
        Notes: on("CallNum", one.CallNum),
      })),
      ...voicemails.filter(own).map((one) => ({
        Kind: "Voicemail",
        Key: one.VoicemailNum,
        Resource: `/comm/voicemails/${one.VoicemailNum}`,
        DateTime: one.DateTimeLeft,
        Direction: "Inbound",
        UserNum: null,
        Summary: one.Transcript ?? "",
        Notes: [],
      })),
      ...texts.filter(own).map((one) => ({
        Kind: "Text",
        Key: one.TextNum,
        Resource: `/comm/texts/${one.TextNum}`,
        DateTime: one.DateTime,
        Direction: one.Direction,
        UserNum: one.SentByUserNum,
        Summary: one.Body,
        Notes: on("TextNum", one.TextNum),
      })),
      ...notes
        .filter((one) => own(one) && !one.CallNum && !one.TextNum)
        .map((one) => ({
          Kind: "Note",
          Key: one.NoteNum,
          Resource: `/comm/notes/${one.NoteNum}`,
          DateTime: one.DateTimeCreated,
          UserNum: one.AuthorUserNum,
          Summary: one.Body,
          Notes: [],
        })),
      ...changes.filter(own).map(({ ContactNum: _, ...one }) => one),
    ].toSorted((one, other) => (one.DateTime < other.DateTime ? 1 : -1));
  };

  const find = (ContactNum) => {
    const found = contacts.find((one) => one.ContactNum === ContactNum);
    if (!found) throw refuse(404, "not_found", "There is no such contact");
    return found;
  };
  const shown = (one) => ({
    ...one,
    OpenInboxReasons: [
      ...new Set(items.filter((each) => each.IsOpen && each.ContactNum === one.ContactNum).map(({ Reason }) => Reason)),
    ],
  });
  const change = (ContactNum, more) => {
    const before = find(ContactNum);
    const after = { ...before, ...more, ETag: `"c${ContactNum}-${++last}"` };
    contacts = contacts.map((one) => (one === before ? after : one));
    return shown(after);
  };
  const close = (ContactNum, UserNum, Resolution, ResolutionNote = null) => {
    items = items.map((one) =>
      one.ContactNum === ContactNum && one.IsOpen
        ? { ...one, IsOpen: false, Resolution, ResolvedByUserNum: UserNum, ResolutionNote, DateTimeResolved: now() }
        : one,
    );
  };
  const page = (all, { Offset = 0, Limit = 100 }) => ({
    Items: all.slice(Number(Offset), Number(Offset) + Number(Limit)),
    Next: all.length > Number(Offset) + Number(Limit) ? "more" : null,
    ServerDateTime: now(),
  });
  const inDays = (all, when, { From, To }) =>
    all.filter(
      (one) => (!From || one[when] >= new Date(From).toISOString()) && (!To || one[when] < new Date(To).toISOString()),
    );
  const rowsOf = (isOpen) =>
    contacts.flatMap((one) => {
      const own = items.filter((each) => each.ContactNum === one.ContactNum && each.IsOpen === isOpen);
      if (own.length === 0) return [];
      const since = own.map(({ DateTimeOpened }) => DateTimeOpened).sort()[0];
      const by = own.some(({ Reason }) => Reason === "CallNote") ? 2 : null;
      return [
        {
          Contact: shown(one),
          Items: own,
          DateTimeWaitingSince: since,
          LatestInboundSummary: latest[one.ContactNum] ?? null,
          LatestInboundAnsweredByUserNum: by,
          CallerName: one.CallerName ?? null,
        },
      ];
    });
  const isUnder = ({ Stage }, asked) =>
    asked === "Patient" ? Stage === "NewPatient" || Stage === "ExistingPatient" : Stage === asked;
  const sorts = {
    Name: (one) => one.DisplayName,
    Status: (one) => one.Stage,
    Source: (one) => one.ReferralSource ?? "~",
    FollowUp: (one) => one.FollowUpAt ?? "~",
  };

  const routes = {
    "GET /comm/inbox": ({ given }) => {
      const all = rowsOf(given.State !== "Closed")
        .filter(({ Items }) => !given.Reason || Items.some(({ Reason }) => Reason === given.Reason))
        .filter(
          ({ Contact }) =>
            given.AssignedUserNum === undefined || (Contact.AssignedUserNum ?? 0) === Number(given.AssignedUserNum),
        )
        .toSorted((one, other) => (one.DateTimeWaitingSince < other.DateTimeWaitingSince ? 1 : -1));
      return page(given.Sort === "Waiting" ? all.reverse() : all, given);
    },
    "GET /comm/inbox/Count": () => {
      const open = items.filter(({ IsOpen }) => IsOpen);
      return {
        Contacts: new Set(open.map(({ ContactNum }) => ContactNum)).size,
        Items: open.length,
        NewestItemNum: 309,
        ServerDateTime: now(),
      };
    },
    "POST /comm/inbox/{}/Handle": ({ nums: [ContactNum], given, user }) => {
      const open = items.filter((one) => one.ContactNum === ContactNum && one.IsOpen);
      if (open.some(({ InboxItemNum }) => !given.InboxItemNums?.includes(InboxItemNum)))
        throw refuse(409, "changed_since_read", "Something new arrived");
      close(ContactNum, user, "Handled", given.Note);
      return shown(find(ContactNum));
    },
    "POST /comm/inbox/items/{}/Reopen": ({ nums: [InboxItemNum] }) => {
      items = items.map((one) =>
        one.InboxItemNum === InboxItemNum
          ? { ...one, IsOpen: true, Resolution: null, ResolvedByUserNum: null, DateTimeResolved: null }
          : one,
      );
      return items.find((one) => one.InboxItemNum === InboxItemNum);
    },
    "POST /comm/contacts/{}/Classify": ({ nums: [ContactNum], given, user }) => {
      const { Stage } = find(ContactNum);
      close(ContactNum, user, "Classified");
      const patient = Stage === "Lead" ? "NewPatient" : "ExistingPatient";
      return change(ContactNum, { Stage: given.Stage === "Patient" ? patient : given.Stage, LostReason: null });
    },
    "POST /comm/inbox/{}/NotAFit": ({ nums: [ContactNum], given, user }) => {
      close(ContactNum, user, "NotAFit", given.Note ?? null);
      return change(ContactNum, { Stage: "Lost", LostReason: given.LostReason });
    },
    "GET /comm/contacts/{}": ({ nums: [ContactNum] }) => shown(find(ContactNum)),
    "PUT /comm/contacts/{}": ({ nums: [ContactNum], given }) => {
      const { FName, LName } = { ...find(ContactNum), ...given };
      const DisplayName = [FName, LName].filter(Boolean).join(" ") || find(ContactNum).DisplayName;
      return change(ContactNum, { ...given, DisplayName });
    },
    "GET /comm/contacts/{}/timeline": ({ nums: [ContactNum], given }) => page(entriesOf(ContactNum), given),
    "GET /comm/texts": ({ given }) =>
      page(
        texts.filter((one) => one.ContactNum === Number(given.ContactNum)),
        given,
      ),
    "GET /comm/texts/Check": () => ({ Allowed: true, NeedsQuietHoursConfirmation: false, RemainingToday: 180 }),
    "POST /comm/texts": ({ given, user }) => {
      const sent = text(++last, given.ContactNum, "Outbound", 0, given.Body, {
        SentBy: "Staff",
        SentByUserNum: user,
        DateTime: now(),
      });
      texts = [...texts, sent];
      return sent;
    },
    "POST /comm/optouts": ({ given }) => {
      contacts = contacts.map((one) => (one.Phone === given.Address ? { ...one, IsOptedOut: true } : one));
      return { Channel: "Text", State: "OptedOut", OptOutText: { State: "NotDue", Reason: null, TextNum: null } };
    },
    "GET /comm/lines": () => ({
      Items: [
        {
          LineNum: 1,
          Name: "Main line",
          PhoneNumber: "+15035550100",
          CanCall: true,
          CanText: true,
          CanFax: false,
          IsDefaultForTexts: true,
          MaxPictureBytes: 1_000_000,
          State: "Ok",
        },
      ],
    }),
    "GET /workflow/templates": () => ({
      Items: [
        { TemplateNum: 1, Channel: "Text", Language: "en", Name: "Good time to call?", Body: "When may we call you?" },
        { TemplateNum: 2, Channel: "Text", Language: "en", Name: "Next visit", Body: "Hi {FName}, see you soon." },
      ],
      Next: null,
    }),
    "POST /workflow/templates/{}/Preview": () => ({ Body: "Hi Ines, see you soon." }),
    "POST /comm/notes": ({ given, user }) => {
      const made = note(++last, given.ContactNum, user, 0, given.Body, {
        CallNum: given.CallNum ?? null,
        TextNum: given.TextNum ?? null,
        DateTimeCreated: now(),
      });
      notes = [...notes, made];
      items = items.map((one) =>
        one.ContactNum === given.ContactNum && one.Reason === "CallNote" && one.IsOpen
          ? { ...one, IsOpen: false, Resolution: "Handled", ResolvedByUserNum: user, DateTimeResolved: now() }
          : one,
      );
      if (given.PutInInbox)
        items = [...items, { ...item(++last, given.ContactNum, "PutInInbox", 0), DateTimeOpened: now() }];
      return made;
    },
    "GET /comm/notes/{}": ({ nums: [NoteNum] }) => notes.find((one) => one.NoteNum === NoteNum),
    "PUT /comm/notes/{}": ({ nums: [NoteNum], given }) => {
      notes = notes.map((one) =>
        one.NoteNum === NoteNum
          ? { ...one, Body: given.Body, RevisionCount: one.RevisionCount + 1, ETag: `"n${NoteNum}-${++last}"` }
          : one,
      );
      return notes.find((one) => one.NoteNum === NoteNum);
    },
    "GET /comm/notes/{}/revisions": ({ nums: [NoteNum] }) => ({
      Items:
        NoteNum === 63 ? [{ NoteNum, Body: "No answer.", DateTimeReplaced: at(16 * hour), ReplacedByUserNum: 2 }] : [],
    }),
    "GET /comm/contacts/{}/PatientMatches": ({ nums: [ContactNum] }) => ({
      Items:
        ContactNum === 83
          ? [{ PatNum: 912, Name: "Demo, Ines", Birthdate: "1979-03-14", PatStatus: "Patient", MatchedOn: ["Phone"] }]
          : [],
    }),
    "POST /comm/contacts/{}/LinkPatient": ({ nums: [ContactNum], given }) =>
      change(ContactNum, { PatNum: given.PatNum, LinkedHow: "Linked", PatientName: "Demo, Ines" }),
    "POST /comm/contacts/{}/UnlinkPatient": ({ nums: [ContactNum] }) =>
      change(ContactNum, { PatNum: null, LinkedHow: null, PatientName: null }),
    "POST /comm/contacts/{}/CreatePatient": ({ nums: [ContactNum] }) => ({
      PatNum: 913,
      EmailLeftOut: false,
      Contact: change(ContactNum, {
        PatNum: 913,
        LinkedHow: "Created",
        Stage: "NewPatient",
        PatientName: "Blank, Finn",
      }),
    }),
    "POST /comm/contacts/{}/Merge": ({ nums: [ContactNum], given }) => {
      const from = find(given.FromContactNum);
      contacts = contacts.filter((one) => one !== from);
      return change(ContactNum, { OtherPhones: [...find(ContactNum).OtherPhones, from.Phone] });
    },
    "POST /comm/calls/{}/AssignNumber": ({ nums: [CallNum] }) => calls.find((one) => one.CallNum === CallNum),
    "POST /comm/contacts": ({ given }) => {
      const digits = String(given.Phone)
        .replace(/\D/g, "")
        .replace(/^1(?=\d{10}$)/, "");
      if (digits.length !== 10) throw refuse(422, "invalid_phone", "That is not a phone number");
      const Phone = `+1${digits}`;
      const known = contacts.find((one) => one.Phone === Phone);
      if (known) return shown(known);
      const ContactNum = ++last;
      const DisplayName = [given.FName, given.LName].filter(Boolean).join(" ");
      const made = { ...contact(ContactNum, DisplayName, "New"), Phone, DateTimeLastInbound: null };
      contacts = [...contacts, made];
      return shown(made);
    },
    "POST /comm/contacts/Search": ({ given }) => {
      const words = (given.Q ?? "").toLowerCase();
      const digits = words.replace(/\D/g, "");
      const all = contacts
        .filter((one) => !given.Stage || isUnder(one, given.Stage))
        .filter(
          (one) => !words || one.DisplayName.toLowerCase().includes(words) || (digits && one.Phone?.includes(digits)),
        )
        .filter((one) => given.AssignedUserNum == null || (one.AssignedUserNum ?? 0) === given.AssignedUserNum)
        .filter((one) => !given.Contacted || one.Contacted.State === given.Contacted)
        .filter((one) => !given.Booking || one.Booking.State === given.Booking)
        .filter((one) => given.ReferralSource == null || (one.ReferralSource ?? "") === given.ReferralSource)
        .filter((one) => !given.FollowUpDue || (one.FollowUpAt && one.FollowUpAt <= now()));
      const by = sorts[given.Sort];
      const sorted = by
        ? all.toSorted((one, other) => (by(one) < by(other) ? -1 : 1))
        : all.toSorted((one, other) => ((one.DateTimeLastInbound ?? "") < (other.DateTimeLastInbound ?? "") ? 1 : -1));
      const { Items, Next } = page(sorted.map(shown), given);
      return { Items, HasMore: Next !== null, ServerDateTime: now() };
    },
    "GET /comm/calls/Live": () => ({
      Items: [
        {
          CallNum: 47,
          State: "Answered",
          Phone: "+15035550158",
          ContactNum: 58,
          ContactName: null,
          CallerName: "EXAMPLE O",
          AnsweredByUserNum: 2,
          DateTimeStart: at(2 * minute),
        },
      ],
      IsStale: false,
      IsEnabled: true,
      DateTimeRead: now(),
      ServerDateTime: now(),
    }),
    "GET /comm/calls/{}": ({ nums: [CallNum] }) => {
      const found = calls.find((one) => one.CallNum === CallNum);
      if (!found) throw refuse(404, "not_found", "There is no such call");
      return found;
    },
    "GET /comm/calls/{}/recording": () => sound(),
    "GET /comm/voicemails/{}/audio": () => sound(),
    "GET /comm/calls": ({ given }) =>
      page(
        inDays(calls, "DateTimeStart", given).filter((one) => !given.Direction || one.Direction === given.Direction),
        given,
      ),
    "GET /comm/voicemails": ({ given }) => page(inDays(voicemails, "DateTimeLeft", given), given),
    "GET /comm/settings": () => ({
      InboxClosedDays: 4,
      InboxAmberMinutes: 30,
      InboxRedMinutes: 120,
      ExcludedUserNames: [],
      LeadSources: ["A friend", "Our website", "Walked by"],
    }),
    "GET /comm/status": () => ({
      Sources: [
        { Source: "CallHistory", State: "Ok", DateTimeLastSuccess: now(), StoredRecords: 1204, UnparsedRecords: 0 },
        { Source: "LiveCalls", State: "Ok", DateTimeLastSuccess: now() },
        {
          Source: "Texts",
          State: "Stale",
          DateTimeLastSuccess: at(3 * hour),
          ConsecutiveFailures: 4,
          DateTimeLastError: at(5 * minute),
          LastError: "No answer in time.",
          StoredRecords: 311,
          UnparsedRecords: 1,
        },
        { Source: "Email", State: "Disabled" },
      ],
      ServerDateTime: now(),
    }),
  };
  return { routes };
}
