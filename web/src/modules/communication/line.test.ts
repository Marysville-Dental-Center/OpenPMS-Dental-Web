// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { ApiError } from "../../api/client";
import type { Schemas } from "../../api/types";
import {
  lasted,
  type Names,
  ofCall,
  ofCommlog,
  ofEmail,
  ofFax,
  ofText,
  ofVoicemail,
  phoneText,
  shownOf,
  sorted,
  withNotes,
} from "./line";
import { refusalOf, verdictOf } from "./sending";

const names: Names = {
  user: (number) => (number === 2 ? "R. Muster" : ""),
  type: (number) => (number === 5 ? "Insurance" : ""),
  patient: "Ines Demo",
};
const at = "2027-01-12T17:04:00Z";
const call = (more: Partial<Schemas["CommCall"]>): Schemas["CommCall"] => ({
  CallNum: 1,
  Direction: "Inbound",
  State: "Ended",
  DateTimeStart: at,
  Phone: "+15035550142",
  ...more,
});
const text = (more: Partial<Schemas["CommText"]>): Schemas["CommText"] => ({
  TextNum: 1,
  Direction: "Outbound",
  Channel: "Sms",
  Phone: "+15035550142",
  Body: "Hello",
  State: "Sent",
  DateTime: at,
  ...more,
});

test("numbers and lengths as people say them", () => {
  expect(phoneText("+15035550142")).toBe("(503)555-0142");
  expect(phoneText("+4420555010")).toBe("+4420555010");
  expect(phoneText("55501")).toBe("55501");
  expect(phoneText(null)).toBe("");
  expect(["00:03:12", "01:00:05", "00:00:00", null].map(lasted)).toEqual(["3 min 12 s", "1 h 5 s", "", ""]);
});

test("a call says who, how it went, how long, and whether one can hear it", () => {
  const answered = ofCall(
    call({ Outcome: "AnsweredByStaff", AnsweredByUserNum: 2, Duration: "00:03:12", HasRecording: true }),
    names,
  );
  expect(answered).toMatchObject({ title: "Call from Ines Demo", about: "Answered by R. Muster, 3 min 12 s" });
  expect(answered.sound).toEqual({ of: "call", number: 1 });
  const missed = ofCall(call({ Direction: "Outbound", Outcome: "OutboundUnanswered", Phone: null }), names);
  expect(missed).toMatchObject({ title: "Call to Ines Demo", about: "Not answered", aside: "No caller ID" });
  expect(missed.sound).toBeUndefined();
  expect(ofCall(call({ State: "Ringing", Outcome: null }), names).about).toBe("Ringing now");
  const gone = ofVoicemail({ VoicemailNum: 3, CallNum: 1, DateTimeLeft: at, Duration: "00:00:18", IsAvailable: false });
  expect([gone.about, gone.sound]).toEqual(["18 s", undefined]);
});

test("a text is green only when it has arrived, and says why it didn't go", () => {
  expect(ofText(text({ State: "Delivered", SentBy: "Workflow" }), names)).toMatchObject({
    title: "Text sent · automated",
    isAutomated: true,
    state: { text: "Delivered", kind: "good" },
  });
  expect(ofText(text({ SentBy: "Staff", SentByUserNum: 2 }), names)).toMatchObject({
    aside: "R. Muster",
    isAutomated: false,
    state: { text: "Sent", kind: "plain" },
  });
  expect(ofText(text({ State: "Failed", ErrorCode: "no_answer" }), names)).toMatchObject({
    about: "Hello (Not sent: the text service did not answer.)",
    state: { kind: "danger" },
  });
  expect(ofText(text({ Direction: "Inbound", State: "Received", Body: "", HasPicture: true }), names)).toMatchObject({
    title: "Text received",
    about: "A picture",
    state: undefined,
  });
});

test("e-mails, faxes and commlogs", () => {
  const mail = { EmailMessageNum: 8, MsgDateTime: at, Subject: "Statement" };
  expect(ofEmail({ ...mail, SentOrReceived: "Read", FromAddress: "ines@example.com" }, names)).toMatchObject({
    title: "E-mail received · Statement",
    aside: "ines@example.com",
  });
  expect(ofEmail({ ...mail, SentOrReceived: "SendFailed", IsSendInDoubt: true }, names)).toMatchObject({
    title: "E-mail may have been sent · Statement",
    state: { text: "Not known" },
  });
  expect(ofEmail({ ...mail, MsgType: "EReminder", HtmlType: "Html", BodyText: "<b>Hi</b>" }, names)).toMatchObject({
    about: "",
    isAutomated: true,
  });
  expect(ofEmail({ Subject: "Without a day" }, names)).toBeNull();
  const fax = ofFax(
    { FaxNum: 1, Direction: "Outbound", FaxNumber: "+15035550199", State: "Failed", Pages: 1, DateTimeCreated: at },
    names,
  );
  expect(fax).toMatchObject({ title: "Fax", about: "1 page", state: { text: "Not sent", kind: "danger" } });
  const commlog = { CommlogNum: 6, CommDateTime: at, Note: "Asked", UserNum: 2 };
  expect(ofCommlog({ ...commlog, CommType: 5 }, names)).toMatchObject({
    title: "Commlog · Insurance",
    isAutomated: false,
  });
  expect(
    ofCommlog({ ...commlog, Mode_: "Phone", SentOrReceived: "Sent", CommSource: "ApptReminder" }, names),
  ).toMatchObject({ title: "Commlog · Phone, Sent", isAutomated: true });
});

test("notes stand with their call, others by themselves; the newest comes first, each once", () => {
  const note = (NoteNum: number, more: object) => ({
    NoteNum,
    ContactNum: 3,
    AuthorUserNum: 2,
    Body: `Note ${NoteNum}`,
    DateTimeCreated: "2027-01-12T18:00:00Z",
    ...more,
  });
  const lines = sorted(
    withNotes(
      [ofCall(call({}), names), ofText(text({}), names), ofText(text({}), names)],
      [note(1, { CallNum: 1 }), note(2, {}), note(3, { TextNum: 99 })],
      names,
    ),
  );
  expect(lines.map(({ title, notes }) => [title, notes.length])).toEqual([
    ["Note in the CRM", 0],
    ["Note on a text", 0],
    ["Call from Ines Demo", 1],
    ["Text sent", 0],
  ]);
  expect(shownOf(lines, "Texts", true)).toHaveLength(1);
  const automated = [ofText(text({ SentBy: "Workflow" }), names)];
  expect(shownOf(automated, "All", false)).toEqual([]);
});

test("whether a text may go", () => {
  expect(verdictOf(undefined)).toEqual({ isQuiet: false });
  expect(verdictOf({ Allowed: true, RemainingToday: 11 })).toEqual({ isQuiet: false });
  expect(verdictOf({ Allowed: true, RemainingToday: 1 }).about).toBe("1 text left today.");
  expect(verdictOf({ Allowed: false, Code: "opted_out" }).stop).toContain("They replied STOP");
  expect(verdictOf({ Allowed: false, Code: "something_new" }).stop).toContain("something_new");
  // It may be over in a moment, and quiet hours are a question: neither closes the box.
  expect(verdictOf({ Allowed: false, Code: "consent_unknown" }).stop).toBeUndefined();
  expect(verdictOf({ Allowed: false, Code: "quiet_hours" })).toEqual({ isQuiet: true });
  expect(verdictOf({ Allowed: true, NeedsQuietHoursConfirmation: true }).isQuiet).toBe(true);
  const refused = (status: number, code: string) => new ApiError({ type: "", title: "", status, code }, null);
  expect(refusalOf(new TypeError("Failed to fetch"))?.isOpen).toBe(true);
  expect(refusalOf(refused(502, "save_in_doubt"))?.isOpen).toBe(true);
  expect(refusalOf(refused(502, "api_unreachable"))).toBeNull();
  expect(refusalOf(refused(503, "consent_unknown"))?.isOpen).toBe(false);
  expect(refusalOf(refused(409, "opted_out"))?.text).toContain("STOP");
  expect(refusalOf(refused(403, "permission_denied"))).toBeNull();
});
