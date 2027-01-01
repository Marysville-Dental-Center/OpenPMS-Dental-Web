// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up commlogs for the made-up web server (answers.mjs), which also remember what is written, until it ends. The people are those of
// dev/people.mjs, the days move along as in the made-up part of Overview.

import { people } from "../../../../dev/people.mjs";
import { drExample, frontDesk, moment, muster } from "../../overview/made-up/overview.mjs";

/** What this part adds to the lists of the others. */
const types = [
  [721, "Insurance", ""],
  [722, "Appointment related", "APPT"],
  [723, "Misc", "MISC"],
  [724, "Financial", "FIN"],
];
export const lists = {
  Defs: types.map(([DefNum, ItemName, ItemValue], ItemOrder) => ({
    DefNum,
    Category: "CommLogTypes",
    ItemOrder,
    ItemName,
    ItemValue,
    ItemColor: -1,
    IsHidden: false,
  })),
  Prefs: [{ PrefName: "CommLogAutoSave", ValueString: "1" }],
};

const commlog = (CommlogNum, PatNum, when, Mode_, SentOrReceived, Note, CommType = null, UserNum = frontDesk) => ({
  CommlogNum,
  PatNum,
  CommDateTime: moment(when),
  CommType,
  Note,
  Mode_,
  SentOrReceived,
  UserNum,
  Signature: "",
  DateTEntry: moment(when),
  ReferralNum: null,
});
let commlogs = [
  commlog(6102, 912, "2026-12-31T09:08", "Phone", "Received", "Asked to move to the morning.", 722, muster),
  commlog(6101, 912, "2026-12-29T16:10", "Text", "Received", "Confirmed, see you Thursday."),
  commlog(6100, 912, "2026-12-22T10:05", "Phone", "Sent", "Asked for the new insurance card.", 721),
  commlog(6111, 1204, "2026-12-28T09:20", "Text", "Sent", "Confirmation for the first visit"),
  commlog(6110, 1204, "2026-12-21T13:45", "Phone", "Received", "Asked for a first visit"),
];
// ---- The CRM ----

/** Ines Demo has a contact in the CRM that is linked, Eva Model none: her texts are filed under a contact of its own. */
const contacts = [
  { ContactNum: 301, Phone: "+15035550142", DisplayName: "Ines Demo", PatNum: 912 },
  { ContactNum: 302, Phone: "+15035550140", DisplayName: "Jon Demo, for Ines", PatNum: 912 },
];
const other = { PatNum: 912, ContactNum: 301, Phone: "+15035550142" };
const calls = [
  {
    ...other,
    CallNum: 401,
    ContactName: "Ines Demo",
    Direction: "Inbound",
    State: "Ended",
    Outcome: "AnsweredByStaff",
    AnsweredByUserNum: muster,
    DateTimeStart: moment("2026-12-31T09:04"),
    Duration: "00:03:12",
    HasRecording: true,
  },
  {
    ...other,
    CallNum: 402,
    ContactName: "Ines Demo",
    Direction: "Inbound",
    State: "Ended",
    Outcome: "MenuVoicemail",
    DateTimeStart: moment("2026-12-28T17:40"),
    Duration: "00:00:40",
    VoicemailNum: 501,
  },
];
const voicemails = [
  {
    ...other,
    VoicemailNum: 501,
    CallNum: 402,
    Duration: "00:00:18",
    Transcript: "Please call me back about the bill.",
    IsAvailable: true,
    DateTimeLeft: moment("2026-12-28T17:41"),
  },
];
let texts = [
  {
    ...other,
    TextNum: 602,
    Direction: "Inbound",
    Channel: "Sms",
    Body: "Could I come in the morning on another day?",
    State: "Received",
    DateTime: moment("2026-12-30T16:26"),
  },
  {
    ...other,
    TextNum: 601,
    Direction: "Outbound",
    Channel: "Sms",
    Body: "Your appointment is on Thursday at 9:00 AM. Reply C to confirm.",
    State: "Delivered",
    SentBy: "Workflow",
    DateTime: moment("2026-12-30T16:00"),
  },
];
const crmNotes = [
  {
    NoteNum: 701,
    ContactNum: 301,
    CallNum: 401,
    AuthorUserNum: muster,
    Body: "Mornings are best.",
    DateTimeCreated: moment("2026-12-31T09:08"),
  },
];
const emails = [
  {
    EmailMessageNum: 801,
    PatNum: 912,
    SentOrReceived: "Sent",
    Subject: "Statement",
    BodyText: "Your statement is attached.",
    HtmlType: "Regular",
    ToAddress: "ines@example.com",
    FromAddress: "office@example.com",
    UserNum: drExample,
    MsgType: "Statement",
    MsgDateTime: moment("2026-12-22T11:15"),
  },
];
const letters = [
  {
    DocNum: 901,
    PatNum: 912,
    Description: "Referral to Dr. Sample",
    DateCreated: moment("2026-12-17T14:30"),
    ProvNum: drExample,
    UserNum: drExample,
    FileName: "letter.docx",
    Status: "Current",
    ChartLetterHash: "0".repeat(32),
    IsSigned: false,
    ETag: "1",
  },
];
/** A second of a tone, as a WAV file. */
function tone() {
  const rate = 8000;
  const sound = Buffer.alloc(44 + rate);
  sound.write("RIFF");
  sound.writeUInt32LE(36 + rate, 4);
  sound.write("WAVEfmt ", 8);
  for (const [value, at] of [
    [16, 16],
    [rate, 24],
    [rate, 28],
    [rate, 40],
  ])
    sound.writeUInt32LE(value, at);
  for (const [value, at] of [
    [1, 20],
    [1, 22],
    [1, 32],
    [8, 34],
  ])
    sound.writeUInt16LE(value, at);
  sound.write("data", 36);
  for (let n = 0; n < rate; n++) sound[44 + n] = 128 + 40 * Math.sin((n * 2 * Math.PI * 440) / rate);
  return sound;
}

/** As an entry was before each change. */
const earlier = [
  ["Called about the appointment.", "09:06"],
  ["Asked to move.", "09:07"],
].map(([Note, time], index) => ({
  ...commlogs[0],
  CommlogHistNum: index + 1,
  Note,
  DateTEntry: moment(`2026-12-31T${time}`),
}));
/** The version of each, as its ETag. */
const versions = new Map();

const readers = ["FamilyModule", "ChartModule", "AccountModule", "AppointmentsModule", "TPModule"];

/** `patients`: those of the made-up web server. `tell` says to everybody that something has changed, `file` answers what isn't JSON. */
export function communicationAnswers(patients, refuse, tell, file) {
  const may = (session, ...permissions) => {
    if (!permissions.some((one) => session.user.has.includes(one)))
      throw refuse(403, "permission_denied", "You are not authorized for this.", { Permissions: permissions });
  };
  const found = (number) => {
    const one = commlogs.find(({ CommlogNum }) => CommlogNum === Number(number));
    if (!one) throw refuse(404, "not_found", "There is no such commlog.");
    return one;
  };
  const versionOf = ({ CommlogNum }) => String(versions.get(CommlogNum) ?? 1);
  const changed = (one, Type) => {
    versions.set(one.CommlogNum, Number(versionOf(one)) + 1);
    tell({ Type, Resource: "commlogs", Key: one.CommlogNum, PatNum: one.PatNum });
  };
  const checked = (one, request) => {
    if (request.headers["if-match"] !== versionOf(one))
      throw refuse(412, "precondition_failed", "Changed by somebody else");
  };
  const list = (Items) => ({ Items, Next: null });
  const shown = (one, answer) => {
    answer.setHeader("ETag", versionOf(one));
    return one;
  };
  return [
    [
      /^GET \/api\/v1\/commlogs$/,
      (session, query) => {
        may(session, ...readers);
        return list(commlogs.filter(({ PatNum }) => PatNum === Number(query.get("PatNum"))));
      },
    ],
    [
      /^POST \/api\/v1\/commlogs$/,
      (session, _, { given, answer }) => {
        may(session, "CommlogCreate");
        const { Autosave: _itself, Drawn, ...fields } = given;
        const one = {
          ...fields,
          CommlogNum: Math.max(...commlogs.map(({ CommlogNum }) => CommlogNum)) + 1,
          UserNum: session.user.UserNum,
          Signature: Drawn ? "made up" : "",
          DateTEntry: new Date().toISOString(),
          ReferralNum: null,
        };
        commlogs = [one, ...commlogs];
        changed(one, "commlog.created");
        return shown(one, answer);
      },
    ],
    [
      /^GET \/api\/v1\/commlogs\/(\d+)$/,
      (session, _, number, { answer }) => {
        may(session, ...readers);
        return shown(found(number), answer);
      },
    ],
    [
      /^PUT \/api\/v1\/commlogs\/(\d+)$/,
      (session, _, number, { given, answer, request }) => {
        const one = found(number);
        const { OfNewEntry, Drawn, ...fields } = given;
        may(session, OfNewEntry ? "CommlogCreate" : "CommlogEdit");
        checked(one, request);
        if (!OfNewEntry) {
          const DateTEntry = new Date().toISOString();
          earlier.push({ ...one, CommlogHistNum: earlier.length + 1, DateTEntry });
        }
        Object.assign(one, { Signature: "" }, fields, { UserNum: session.user.UserNum });
        if (Drawn) one.Signature = "made up";
        changed(one, "commlog.updated");
        return shown(one, answer);
      },
    ],
    [
      /^DELETE \/api\/v1\/commlogs\/(\d+)$/,
      (session, { Reason }, number, { request }) => {
        const one = found(number);
        may(session, Reason === "AutosaveDiscarded" ? "CommlogCreate" : "CommlogEdit");
        checked(one, request);
        if (one.CommlogNum === 6101)
          throw refuse(409, "text_message", "Not allowed to delete a commlog attached to a text message.");
        commlogs = commlogs.filter((other) => other !== one);
        changed(one, "commlog.deleted");
      },
    ],
    [
      /^GET \/api\/v1\/commloghists$/,
      (session, query) => {
        may(session, ...readers);
        return list(earlier.filter(({ CommlogNum }) => CommlogNum === Number(query.get("CommlogNum"))));
      },
    ],
    [
      /^GET \/api\/v1\/patients\/(\d+)$/,
      (session, _, number) => {
        may(session, ...readers);
        const row = patients.find(({ PatNum }) => PatNum === Number(number));
        if (!row) throw refuse(404, "not_found", "There is no such patient.");
        const known = people.find(({ PatNum }) => PatNum === row.PatNum);
        return {
          ...row,
          ...known,
          SuperFamily: null,
          TxtMsgOk: row.PatNum === 105 ? "No" : "Yes",
          PreferContactMethod: "WirelessPh",
          Language: "eng",
          AddrNote: row.PatNum === 912 ? "Call after 3 PM" : "",
        };
      },
    ],
    [
      /^GET \/api\/v1\/comm\/(contacts|calls|voicemails|texts|faxes|notes)$/,
      (session, query, what) => {
        if (what === "texts") may(session, "TextMessageView");
        else if (what !== "voicemails") may(session, "CommContacts");
        const rows = { contacts, calls, voicemails, texts, faxes: [], notes: crmNotes }[what];
        const has = (field) => (one) => !query.get(field) || one[field] === Number(query.get(field));
        const Items = rows.filter(has("PatNum")).filter(has("ContactNum"));
        return { ...list(Items), ServerDateTime: new Date().toISOString() };
      },
    ],
    [
      /^GET \/api\/v1\/comm\/texts\/Check$/,
      (session, query) => {
        may(session, "TextMessageView");
        if (query.get("PatNum") === "105") return { Allowed: false, Code: "no_text_consent" };
        return { Allowed: true, RemainingToday: 180 };
      },
    ],
    [
      /^POST \/api\/v1\/comm\/texts$/,
      (session, body) => {
        may(session, "TextMessageSend");
        const contact = contacts.find(({ ContactNum }) => ContactNum === body.ContactNum);
        const text = {
          TextNum: 603 + texts.length,
          ContactNum: contact?.ContactNum ?? 399,
          PatNum: contact?.PatNum ?? null,
          Phone: contact?.Phone ?? "+15035550112",
          Direction: "Outbound",
          Channel: "Sms",
          Body: body.Body,
          State: "Sent",
          SentBy: "Staff",
          SentByUserNum: frontDesk,
          DateTime: new Date().toISOString(),
        };
        texts = [text, ...texts];
        tell({ Type: "comm.text.sent", Resource: "comm/texts", Key: text.TextNum, PatNum: text.PatNum });
        return text;
      },
    ],
    [
      /^GET \/api\/v1\/comm\/(calls|voicemails)\/\d+\/(?:recording|audio)$/,
      (session, _, what) => {
        if (what === "calls") may(session, "CallRecordingListen");
        return file("audio/wav", tone());
      },
    ],
    [
      /^GET \/api\/v1\/emailmessages$/,
      (session, query) => {
        may(session, "EmailSend", "ChartModule");
        return list(emails.filter(({ PatNum }) => PatNum === Number(query.get("PatNum"))));
      },
    ],
    [
      /^GET \/api\/v1\/documents\/ChartLetters$/,
      (session, query) => {
        may(session, "ChartModule");
        return { Items: letters.filter(({ PatNum }) => PatNum === Number(query.get("PatNum"))) };
      },
    ],
  ];
}
