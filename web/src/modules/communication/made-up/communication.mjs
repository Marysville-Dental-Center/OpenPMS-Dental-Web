// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up commlogs for the made-up web server (answers.mjs), which also remember what is written, until it ends. The people are those of
// dev/people.mjs, the days move along as in the made-up part of Overview.
import { frontDesk, moment, muster } from "../../overview/made-up/overview.mjs";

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

/** `tell` says to everybody that something has changed. */
export function communicationAnswers(refuse, tell) {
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
  ];
}
