// SPDX-License-Identifier: AGPL-3.0-or-later
// The appointment book for the made-up web server (dev/world.mjs).
import { needs, refuse, routes } from "../../../../dev/world.mjs";
import * as book from "./day.mjs";

export const rights = [
  "AppointmentsModule",
  "AppointmentCreate",
  "AppointmentEdit",
  "ApptConfirmStatusEdit",
  "AppointmentMove",
  "AppointmentResize",
];
export const lists = book.lists;
export const looks = ["/appointments/book"];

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
  const placed = ({ one, refusal }, request) => {
    if (refusal) throw refuse(refusal.status, refusal.code, refusal.title, { question: refusal.question });
    return {
      Appointment: book.plain(one),
      Placement: "Kept",
      PlacementReason: null,
      DeletedAptNums: [],
      Warnings: [],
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
    "POST /appointments/{}/Move": ({ session, body, request, nums: [AptNum] }) => {
      needs(session, "AppointmentMove");
      return placed(book.move(AptNum, body, request.headers["if-match"]), request);
    },
    "POST /appointments/{}/Resize": ({ session, body, request, nums: [AptNum] }) => {
      needs(session, "AppointmentResize");
      const { Appointment, Screen } = placed(book.resize(AptNum, body, request.headers["if-match"]), request);
      return { ...Appointment, Screen };
    },
    "POST /appointments/SaveEdit": ({ session, body: { AptNum, Appointment }, request }) => {
      needs(session, "AppointmentEdit");
      const found = book.appointment(AptNum);
      if (!found) throw gone();
      if (request.headers["if-match"] !== found.one.ETag)
        throw refuse(412, "precondition_failed", "Changed by somebody else");
      return placed({ one: book.saveEdit(AptNum, Appointment) }, request);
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
