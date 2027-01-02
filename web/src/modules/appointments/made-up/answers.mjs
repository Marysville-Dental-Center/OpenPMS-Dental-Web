// SPDX-License-Identifier: AGPL-3.0-or-later
// The appointment book for the made-up web server (dev/world.mjs).
import { needs, pass, refuse, routes } from "../../../../dev/world.mjs";
import * as book from "./day.mjs";

export const rights = [
  "AppointmentsModule",
  "AppointmentCreate",
  "AppointmentEdit",
  "ApptConfirmStatusEdit",
  "AppointmentMove",
  "AppointmentResize",
  "AppointmentDelete",
  "ProcComplCreate",
  "TextMessageSend",
  "EmailSend",
  "CommlogCreate",
  "BlockoutAdd",
  "Blockouts",
  "BlockoutDelete",
  "BlockoutsFlagged",
  "ViewAppointmentAuditTrail",
  "DefEdit",
];
export const lists = book.lists;
export const owns = Object.keys(book.lists);
export const looks = [
  "/appointments/book",
  "/appointments/book?show=week",
  "/appointments/book?show=list",
  "/appointments/worklist",
  "/appointments/confirmations",
  "/patients/912/appointments",
  "/appointments/recall",
  "/appointments/recall?list=reminded",
  "/appointments/recall?list=reactivation",
];
const page = "/appointments/book";
/** One of a quarter to ten and later, as what opens at it needs room below. */
const one = `[...document.querySelectorAll("[data-appointment]")].filter((one) => one.offsetWidth > 80)[3]`;
const on = (
  name,
  more = "",
) => `${one} && (${one}.dispatchEvent(new ${name}("${more}", { bubbles: true, cancelable: true,
  pointerType: "mouse", clientX: ${one}.getBoundingClientRect().right - 20, clientY: ${one}.getBoundingClientRect().top + 20 })), true)`;
const entry = (words) => `(() => {
  const found = [...document.querySelectorAll("[role=menuitem]")].find(
    (each) => each.textContent.startsWith("${words}") && !each.ariaDisabled,
  );
  found?.click();
  return Boolean(found);
})()`;
const menu = on("MouseEvent", "contextmenu");
const pinned = [menu, entry("Copy to Pinboard")];
/** Mail, and there postcards or labels, as far as the panel. */
const toMail = (kind) => `(() => {
  if (document.querySelector("[data-panel] h2")?.textContent === "${kind}") return true;
  const entry = [...document.querySelectorAll("[role=menuitem]")].find((each) => each.textContent.trim() === "${kind}");
  (entry ?? [...document.querySelectorAll("main button")].find((each) => /^Mail/.test(each.textContent.trim())))?.click();
  return false;
})()`;
export const opened = [
  { name: "Postcards to those who are due", address: "/appointments/recall", steps: [toMail("Postcards")] },
  {
    name: "The book on paper",
    address: page,
    steps: [
      `(() => {
        if (document.querySelector("[data-panel] [data-page]")) return true;
        const entry = [...document.querySelectorAll("[role=menuitem]")].find((each) => each.textContent.trim() === "Print the schedule");
        (entry ?? [...document.querySelectorAll("main button")].find((each) => each.textContent.trim() === "More for the appointment book"))?.click();
        return false;
      })()`,
    ],
  },
  { name: "Labels for the confirmations", address: "/appointments/confirmations", steps: [toMail("Labels")] },
  {
    name: "Before the texts go out",
    address: "/appointments/confirmations",
    steps: [
      `(() => {
        if (!document.querySelector("[aria-label='Who gets it'] li"))
          [...document.querySelectorAll("main button")].find((each) => /^Text: [1-9]/.test(each.textContent.trim()))?.click();
        return Boolean(document.querySelector("[aria-label='Who gets it'] li"));
      })()`,
    ],
  },
  { name: "The menu of an appointment", address: page, steps: [menu, `document.querySelector("[role=menu]")`] },
  {
    name: "Break an appointment",
    address: page,
    steps: [
      menu,
      // While the page is still reading, the menu may begin anew.
      `${entry("Missed - Send")} || (${entry("Break Appointment")}, false)`,
      `document.querySelector("dialog input[inputmode=decimal]")?.value`,
    ],
  },
  {
    name: "Edit Appointment",
    address: page,
    steps: [
      `(() => {
        if (/^\\/appointments\\/\\d+$/.test(location.pathname)) return Boolean(document.querySelector("main table"));
        const open = [...document.querySelectorAll("[data-panel] button")].find((each) => each.textContent.trim() === "Open");
        if (open) open.click();
        else ${one}?.click();
        return false;
      })()`,
    ],
  },
  {
    name: "The menu of a free time",
    address: page,
    steps: [
      `(() => {
        const column = document.querySelector("[data-operatory='6']");
        const box = column?.getBoundingClientRect();
        const clientY = box && box.top + (box.height * 15.5) / 24;
        column?.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: box.left + 20, clientY: Math.min(clientY, innerHeight - 40) }));
        return Boolean(document.querySelector("[role=menu]"));
      })()`,
    ],
  },
  {
    name: "A blockout",
    address: page,
    steps: [
      `(() => {
        const panel = [...document.querySelectorAll("h2")].some((each) => each.textContent === "Edit Blockout");
        if (!panel) document.querySelector("[data-blockout]")?.click();
        return Boolean(document.querySelector("[data-panel] fieldset"));
      })()`,
    ],
  },
  { name: "The card of an appointment", address: page, steps: [on("PointerEvent", "pointerover"), "true"] },
  {
    name: "Find a time",
    address: page,
    steps: [
      ...pinned,
      `(() => {
        const all = [...document.querySelectorAll("button")].filter((each) => !each.ariaDisabled);
        // Without room for it the pinboard is opened first, once.
        const button = all.find((each) => each.textContent.trim() === "Find a time") ??
          all.find((each) => /pinboard: 1$/.test(each.textContent.trim()) && each.ariaPressed !== "true");
        if (!document.querySelector("[data-opening]")) button?.click();
        return Boolean(document.querySelector("[data-opening]"));
      })()`,
    ],
  },
  {
    name: "The pinboard",
    address: page,
    steps: [
      ...pinned,
      `document.querySelector("[data-pinboard] li") ?? [...document.querySelectorAll("button")].find((each) => each.textContent.includes("pinboard: 1"))`,
    ],
  },
];

/** The day whose reminders were taken back last. */
let undone = "";
const gone = () => refuse(404, "not_found", "No such appointment");

export function begin({ patients, change, screen }) {
  /** Everybody hears of a changed appointment, and who asked for it gets the day with the answer. */
  const changed = (one, request) => {
    change({
      Type: "appointment.updated",
      Resource: "appointments",
      Key: one.AptNum,
      PatNum: one.PatNum,
      Days: [one.AptDateTime.slice(0, 10)],
    });
    return screen(request, "getAppointmentPeriod", (query) => book.period(query, patients));
  };
  const ofDay = (day, request) => {
    change({ Type: "schedule.changed", Resource: "schedules", Days: [day] });
    return screen(request, "getAppointmentPeriod", (query) => book.period(query, patients));
  };
  const placed = ({ one, refusal }, request) => {
    if (refusal) throw refuse(refusal.status, refusal.code, refusal.title, { question: refusal.question });
    return {
      Appointment: book.plain(one),
      Placement: "Kept",
      PlacementReason: null,
      DeletedAptNums: [],
      Warnings: [],
      ProcNumsCompleted: [],
      ProcNumsScheduled: [],
      ProcNumsElsewhere: [],
      ...changed(one, request),
    };
  };
  /** The view of the appointment book that each user had last. */
  const lastViews = new Map();
  return routes({
    "GET /appointments/Period": ({ session, query }) => {
      needs(session, "AppointmentsModule");
      return book.period(Object.fromEntries(query), patients);
    },
    "GET /appointments/{}/Edit": ({ nums: [AptNum] }) => {
      const window = book.edit(AptNum, patients);
      if (!window) throw gone();
      return window;
    },
    "POST /appointments/{}/Confirm": ({ session, body: { Confirmed }, request, nums: [AptNum] }) => {
      needs(session, "ApptConfirmStatusEdit", "AppointmentEdit");
      const one = book.confirm(AptNum, Confirmed);
      if (!one) throw gone();
      // As the real one: no ETag with it. The day beside it has one for each appointment.
      return { ...book.plain(one), ...changed(one, request) };
    },
    "POST /appointments/{}/ChangeProvider": ({ body: { ProvNum, Pattern }, request, nums: [AptNum] }) => {
      if (!book.isNow(AptNum, request.headers["if-match"])) throw refuse(412, "precondition_failed", "Changed since.");
      const { Appointment } = book.edit(AptNum, patients);
      const one = book.saveEdit(AptNum, {
        [Appointment.IsHygiene ? "ProvHyg" : "ProvNum"]: ProvNum,
        ...(Pattern && { Pattern }),
      });
      return { ...book.plain(one), ...changed(one, request) };
    },
    "POST /appointments/{}/Move": ({ session, body, request, nums: [AptNum] }) => {
      needs(session, "AppointmentMove");
      return placed(book.move(AptNum, body, request.headers["if-match"]), request);
    },
    "POST /appointments/{}/Resize": ({ session, body, request, nums: [AptNum] }) => {
      needs(session, "AppointmentResize");
      const { Appointment, Screen } = placed(book.resize(AptNum, body, request.headers["if-match"]), request);
      return { ...Appointment, Screen };
    },
    "GET /appointments/Confirmations": ({ session, query }) => {
      needs(session, "AppointmentsModule");
      return book.confirmations(Object.fromEntries(query), patients);
    },
    "GET /appointments": ({ session, query }) => {
      needs(session, "AppointmentsModule");
      const Items = book
        .confirmations({ DateFrom: query.get("DateStart"), DateTo: query.get("DateEnd") }, patients)
        .Items.filter(({ AptNum }) => query.get("IsNewPatient") !== "true" || AptNum % 5 === 0);
      return { Items, Next: null, ServerDateTime: new Date().toISOString() };
    },
    "POST /appointments/ConfirmMany": ({ session, body: { AptNums, Confirmed } }) => {
      needs(session, "ApptConfirmStatusEdit");
      const done = AptNums.flatMap((AptNum) => book.confirm(AptNum, Confirmed) ?? []);
      for (const one of done)
        change({ Type: "appointment.updated", Resource: "appointments", Key: one.AptNum, PatNum: one.PatNum });
      const there = new Set(done.map((one) => one.AptNum));
      return { Items: done.map(book.plain), AptNumsGone: AptNums.filter((number) => !there.has(number)) };
    },
    "POST /comm/texts/Check": ({ body: { PatNum } }) =>
      PatNum % 10 === 4
        ? { Allowed: false, Code: "opted_out", NeedsQuietHoursConfirmation: false }
        : { Allowed: true, Code: null, NeedsQuietHoursConfirmation: false, RemainingToday: 200 },
    "POST /emailmessages/CheckRecipients": ({ body: { Recipients } }) => ({
      Items: Recipients.map((one) => ({
        ...one,
        Allowed: one.PatNum % 10 !== 4,
        Reason: one.PatNum % 10 === 4 ? "OptedOut" : "None",
      })),
    }),
    "GET /schedules/{}/Block": ({ nums: [number] }) => {
      const one = book.blockout(number);
      if (!one) throw gone();
      return one;
    },
    "POST /schedules/Blockout": ({ session, body: { Answers, Source, ...fields }, request }) => {
      needs(session, "BlockoutAdd");
      const one = book.saveBlockout(null, fields);
      if (!one) throw refuse(409, "blockout_overlap", "Blockouts not allowed to overlap.");
      return { ...one, ...ofDay(one.SchedDate, request) };
    },
    "POST /schedules/{}/Blockout": ({ session, nums: [number], body: { Answers, ...fields }, request }) => {
      needs(session, "Blockouts");
      if (!book.blockout(number)) throw gone();
      const one = book.saveBlockout(number, fields);
      if (!one) throw refuse(409, "blockout_overlap", "Blockouts not allowed to overlap.");
      return { ...one, ...ofDay(one.SchedDate, request) };
    },
    "POST /schedules/{}/DeleteBlockout": ({ session, nums: [number], request }) => {
      needs(session, "BlockoutDelete");
      const one = book.blockout(number);
      if (!one) throw gone();
      book.dropBlockouts(one.SchedDate, (each) => each.ScheduleNum === number);
      return ofDay(one.SchedDate, request);
    },
    "POST /schedules/{}/Move": ({ session, nums: [number], body, request }) => {
      needs(session, "Blockouts");
      const one = book.moveBlockout(number, body);
      if (!one) throw refuse(409, "blockout_overlap", "Blockouts not allowed to overlap.");
      return { ...one, ...ofDay(one.SchedDate, request) };
    },
    "POST /schedules/{}/LogBlockoutCopied": () => undefined,
    "POST /schedules/ClearBlockouts": ({ session, body: { SchedDate, ...where }, request }) => {
      needs(session, "BlockoutDelete");
      book.clearBlockouts(SchedDate, where);
      return { CountCleared: 1, CountSkipped: 0, ...ofDay(SchedDate, request) };
    },
    "POST /schedules/CopyBlockouts": ({ session, body, request }) => {
      needs(session, "BlockoutAdd");
      if (!book.copyBlockouts(body)) throw refuse(409, "blockout_overlap", "Blockouts not allowed to overlap.");
      return ofDay(body.DateTo, request) ?? {};
    },
    "GET /recalls/List": ({ query }) => book.recalls(Object.fromEntries(query), patients),
    "GET /recalls/Reminders": () => book.reminders(patients),
    "GET /reactivations/List": ({ query }) => book.lost(Object.fromEntries(query), patients),
    "POST /recalls/SetStatus": ({ body: { RecallNums, RecallStatus } }) => book.setRecalls(RecallNums, RecallStatus),
    "PUT /recalls/{}": ({ nums: [number], body, request }) => {
      const one = book.changeRecall(number, body, request.headers["if-match"]);
      if (!one) throw refuse(412, "changed_elsewhere", "Somebody else has changed it.");
      change({ Type: "recall.updated", Resource: "recalls", Key: number, PatNum: one.PatNum });
      return one;
    },
    "POST /reactivations/SetStatus": ({ body: { PatNums, ReactivationStatus } }) => ({
      Items: PatNums.map((PatNum) => book.keepReactivation(PatNum, { ReactivationStatus })),
      Next: null,
      ServerDateTime: new Date().toISOString(),
    }),
    "POST /reactivations": ({ body: { PatNum, ...fields } }) => book.keepReactivation(PatNum, fields),
    "PUT /reactivations/{}": ({ body, nums: [number] }) => {
      const one = book.reactivationOf(number);
      if (!one) throw gone();
      return book.keepReactivation(one.PatNum, body);
    },
    "GET /reactivations/{}": ({ nums: [number] }) => {
      const one = book.reactivationOf(number);
      if (!one) throw gone();
      return one;
    },
    "DELETE /reactivations/{}": ({ nums: [number] }) => {
      const one = book.reactivationOf(number);
      if (!one) throw gone();
      book.dropReactivation(one.PatNum);
      return undefined;
    },
    "POST /emailmessages/Send": ({ session, body }) => {
      needs(session, "EmailSend");
      return { EmailMessageNum: 5000, ...body };
    },
    "GET /commlogs/RecallUndoCount": ({ session, query }) => {
      needs(session, "SecurityAdmin");
      return { Count: query.get("Date") === undone ? 0 : 3 };
    },
    "POST /commlogs/UndoRecall": ({ session, body }) => {
      needs(session, "SecurityAdmin");
      undone = body.Date;
      return { DeletedCount: body.ExpectedCount };
    },
    "POST /appointments/Recall": ({ session, body: { PatNum } }) => {
      needs(session, "AppointmentCreate");
      return {
        Appointment: book.plain(book.makeRecall(PatNum, patients)),
        Placement: "Unscheduled",
        PlacementReason: null,
        DeletedAptNums: [],
        ProcNumsCompleted: [],
        ProcNumsScheduled: [],
        ProcNumsElsewhere: [],
        Warnings: [],
      };
    },
    "POST /appointments/RecallFamily": ({ session, body: { PatNum } }) => {
      needs(session, "AppointmentCreate");
      const Appointment = book.plain(book.makeRecall(PatNum, patients));
      return {
        Items: [{ Appointment, RecallNum: 1, DateDue: null }],
        Skipped: [{ PatNum: PatNum + 1, Reason: "patient_restricted" }],
      };
    },
    "GET /appointments/Worklist": ({ session, query }) => {
      needs(session, "AppointmentsModule");
      return book.worklist(Object.fromEntries(query), patients);
    },
    "POST /appointments/SearchOpenings": ({ body }) => book.openings(body, patients),
    "POST /appointments/{}/Break": ({ session, body, request, nums: [AptNum] }) => {
      needs(session, "AppointmentEdit");
      const done = placed(book.broken(AptNum, body, request.headers["if-match"]), request);
      return {
        ...done,
        Placement: body.Then === "Unscheduled" ? "Unscheduled" : "Kept",
      };
    },
    "POST /appointments/{}/Unschedule": ({ session, request, nums: [AptNum] }) => {
      needs(session, "AppointmentMove");
      return {
        ...placed(book.unschedule(AptNum, request.headers["if-match"]), request),
        Placement: "Unscheduled",
      };
    },
    "POST /appointments/SetPriority": ({ session, body: { AptNums, Priority }, request }) => {
      needs(session, "AppointmentEdit");
      const waiting = AptNums.flatMap((AptNum) => book.waitingOne(AptNum) ?? []);
      for (const one of waiting) one.Priority = Priority;
      const all = AptNums.flatMap((AptNum) => book.change(AptNum, { Priority }) ?? []);
      if (waiting.length > 0) return { AptNums: waiting.map((one) => one.AptNum) };
      if (all.length === 0) throw gone();
      return { AptNums: all.map((one) => one.AptNum), ...changed(all[0], request) };
    },
    "POST /appointments/Remove": ({ session, body: { AptNums }, request }) => {
      needs(session, "AppointmentDelete", "AppointmentEdit");
      const waiting = AptNums.flatMap((AptNum) => book.dropWaiting(AptNum) ?? []);
      if (waiting.length > 0) return { AptNums: waiting.map((one) => one.AptNum), ProcNumsCompleted: [] };
      const all = AptNums.flatMap((AptNum) => book.remove(AptNum) ?? []);
      if (all.length === 0) return pass;
      return { AptNums: all.map((one) => one.AptNum), ProcNumsCompleted: [], ...(all[0] && changed(all[0], request)) };
    },
    "POST /appointments/{}/Complete": ({ session, request, nums: [AptNum] }) => {
      needs(session, "AppointmentEdit", "ProcComplCreate");
      if (book.appointment(AptNum) && !book.isNow(AptNum, request.headers["if-match"]))
        throw refuse(412, "changed_elsewhere", "Changed by somebody else");
      const one = book.change(AptNum, { AptStatus: "Complete" });
      if (!one) return pass;
      return {
        Appointment: book.plain(one),
        Procedures: one.CodeNums.map((CodeNum) => ({ CodeNum, AptNum, ProcStatus: "C" })),
        ProcNumsCompleted: [],
        GroupNoteProcNums: [],
        Warnings: [],
        ...changed(one, request),
      };
    },
    "GET /fees/Lookup": ({ query }) => {
      const CodeNum = Number(query.get("CodeNum"));
      return { CodeNum, Amount: book.feeOf(CodeNum), FeeSched: 1, Source: "Provider" };
    },
    "POST /commlogs/Batch": ({ body: { Items } }) => ({
      Items: Items.map((_, index) => ({ CommlogNum: 9000 + index, Created: true })),
    }),
    "POST /appointments/SaveEdit": ({ session, body, request }) => {
      needs(session, body.AptNum ? "AppointmentEdit" : "AppointmentCreate");
      const one = book.saveWhole(body, patients, request.headers["if-match"]);
      if (!one) throw gone();
      if (one === "old") throw refuse(412, "precondition_failed", "Changed by somebody else");
      if (one.AptDateTime) return placed({ one }, request);
      return {
        Appointment: book.plain(one),
        Placement: "Kept",
        PlacementReason: null,
        DeletedAptNums: [],
        ProcNumsCompleted: [],
        ProcNumsScheduled: [],
        ProcNumsElsewhere: [],
        Warnings: [],
      };
    },
    "POST /procedurelogs/Batch": ({ body: { PatNum, Source, Entries } }) =>
      Source === "Appointment" ? { Items: book.plan(PatNum, Entries), Warnings: [] } : pass,
    "POST /procedurelogs/Remove": ({ body: { ProcNums, Source } }) => {
      if (Source !== "Appointment") return pass;
      book.unplan(ProcNums);
      return { Deleted: ProcNums, Skipped: [], AptNumsDeleted: [] };
    },
    "GET /patients/{}/AppointmentsShown": ({ nums: [PatNum] }) => {
      const all = book.ofPatient(PatNum, patients);
      if (!all) throw gone();
      return all;
    },
    "GET /appointments/{}": ({ nums: [AptNum] }) => book.appointment(AptNum)?.one ?? pass,
    "GET /appointments/NewEdit": ({ query }) => book.newEdit(Number(query.get("PatNum")), patients),
    "POST /appointments/CancelUnsaved": () => undefined,
    "POST /appointments/{}/SetField": ({ nums: [AptNum], body: { FieldValue }, request }) => {
      const found = book.appointment(AptNum);
      if (!found) throw gone();
      book.setField(AptNum, FieldValue);
      return changed(found.one, request);
    },
    "GET /userodapptviews": ({ session }) => ({
      Items: lastViews.has(session.user.UserNum) ? [lastViews.get(session.user.UserNum)] : [],
      HasMore: false,
    }),
    "POST /userodapptviews/Set": ({ session, body: { ApptViewNum } }) => {
      const { UserNum } = session.user;
      const row = { UserodApptViewNum: UserNum, UserNum, ClinicNum: null, ApptViewNum: ApptViewNum || null };
      lastViews.set(UserNum, row);
      return row;
    },
  });
}
