// SPDX-License-Identifier: AGPL-3.0-or-later
// A web server that isn't one: it gives made-up answers in the shapes of docs/web-server.md, so that the page can be built and tried without
// any other program. Everybody in it is invented. It checks nothing but that somebody is signed in, and forgets everything when it ends.
//
//   node dev/pretend.mjs [port]      then `npm run dev` in another window
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import * as book from "../src/modules/appointments/made-up/day.mjs";
import { begin as beginBilling, lists as billingLists, Refusal } from "../src/modules/billing/made-up/billing.mjs";
import { imagesAnswer, withImageLists } from "../src/modules/imaging/dev/pretend.mjs";
import * as taskLists from "../src/modules/tasks/made-up/tasks.mjs";
import { chartAnswers, chartLists } from "./chart.mjs";
import { overviewAnswers, lists as overviewLists } from "./overview.mjs";
import { withPeople } from "./people.mjs";
import { perioLists, perioRoutes } from "./perio.mjs";
import { displayReports } from "./reports.mjs";
import { treatmentPlanAnswers, treatmentPlanLists } from "./treatment-plans.mjs";
import { familyAnswers, makeFamilies } from "./pretend-family.mjs";
import { familyAnswers } from "./pretend-family.mjs";
import { displayReports } from "./reports.mjs";
import { treatmentPlanAnswers } from "./treatment-plans.mjs";

const port = Number(process.argv[2] ?? 5272);

// ---- Invented people ----

const lastNames = [
  "Sample",
  "Example",
  "Muster",
  "Demo",
  "Trial",
  "Model",
  "Test",
  "Specimen",
  "Pattern",
  "Draft",
  "Van Dummy",
];
const firstNames = ["Anna", "Ben", "Carla", "Dan", "Eva", "Finn", "Gina", "Hugo", "Ines", "Jon", "Kira", "Leo", "Mona"];
const two = (number) => String(number).padStart(2, "0");
const year = new Date().getFullYear();

const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
const others = Array.from({ length: 400 }, (_, index) => {
  const born = year - 4 - ((index * 7) % 80);
  const PatNum = 900 + index;
  return {
    PatNum,
    LName: lastNames[(index * 3) % lastNames.length],
    FName: firstNames[(index * 5) % firstNames.length],
    MiddleI: index % 4 === 0 ? "B" : "",
    Preferred: index % 9 === 0 ? "Sunny" : "",
    PatStatus: index % 23 === 7 ? "Inactive" : index % 29 === 11 ? "Archived" : "Patient",
    Birthdate: `${born}-${two((index % 12) + 1)}-${two((index % 28) + 1)}`,
    Age: year - born - 1,
    Guarantor: PatNum,
    HmPhone: `(503)555-01${two(index % 100)}`,
    WkPhone: "",
    WirelessPhone: index % 3 === 0 ? `(503)555-01${two((index * 7) % 100)}` : "",
    Email: index % 2 === 0 ? `patient${PatNum}@example.com` : "",
    Address: `${100 + index} Invented St`,
    City: "Nowhere",
    State: "OR",
    Zip: "00000",
    ChartNumber: "",
    MayOpen: index % 50 !== 49,
  };
});
/** Beside many who only fill the lists, those whom every page knows. */
const patients = withPeople(others, today);

/** What the tasks ask for. */
const ofTasks = ["TaskEdit", "TaskDelete", "TaskNoteEdit", "TaskListCreate"];

const users = [
  {
    UserNum: 1,
    UserName: "Fran Dummy",
    has: [
      ...ofTasks,
      "AppointmentsModule",
      "AppointmentEdit",
      "ApptConfirmStatusEdit",
      "AppointmentMove",
      "AppointmentResize",
      "ChartModule",
      "ProcComplCreate",
      "ProcCompleteEdit",
      "ProcCompleteNote",
      "ProcCompleteStatusEdit",
      "ProcExistingEdit",
      "ProcedureNoteUser",
      "TPModule",
      "AccountModule",
      "ClaimSend",
      "ClaimView",
      "ClaimDelete",
      "InsPayCreate",
      "InsPayEdit",
      "DepositSlips",
      "Billing",
      "Reports",
      "TreatPlanEdit",
      "TreatPlanSign",
      "AppointmentCreate",
      "AdjustmentCreate",
      "ProcDelete",
      "FamilyModule",
      "PaymentCreate",
      "PerioEdit",
      "ImageExport",
      "PatientSSNView",
      "PatientEdit",
    ],
  },
  {
    UserNum: 2,
    UserName: "Dr. Example",
    has: [
      "AppointmentsModule",
      "AppointmentEdit",
      "ApptConfirmStatusEdit",
      "AppointmentMove",
      "AppointmentResize",
      "ChartModule",
      "ProcComplCreate",
      "ProcCompleteEdit",
      "ProcCompleteNote",
      "ProcCompleteStatusEdit",
      "ProcExistingEdit",
      "ProcedureNoteUser",
      "TPModule",
      "TreatPlanEdit",
      "TreatPlanSign",
      "AppointmentCreate",
      "AdjustmentCreate",
      "ProcDelete",
      "PredeterminationDecide",
      "TreatPlanPresenterEdit",
      "ProcTPEditFee",
      "FamilyModule",
      "AccountModule",
      "PaymentCreate",
      "PatientSSNView",
      "PatientEdit",
      "ArchivedPatientSelect",
      ...ofTasks,
      "PerioEdit",
      "PerioEditCopy",
      "Setup",
      "ChartViewsEdit",
      "GroupNoteEditSigned",
      "ProcedureNoteFull",
    ],
  },
  { UserNum: 3, UserName: "No Rights", has: ["AppointmentsModule"] },
  { UserNum: 4, UserName: "Nothing At All", has: [] },
  { UserNum: 5, UserName: "No Money", has: ["AppointmentsModule", "FamilyModule", "ChartModule", "TPModule"] },
];

// ---- Sessions and the stream ----

const idleMinutes = 20;
const sessions = new Map();
const series = randomUUID();
let eventNum = 5000;

const tell = (session, name, data, id) => {
  const text = `${id ? `id: ${id}\n` : ""}event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const stream of session.streams) stream.write(text);
};
const position = () => ({ Series: series, EventNum: eventNum });
setInterval(() => {
  for (const session of sessions.values()) tell(session, "position", position());
}, 5000).unref();

/** To everybody: something has changed. */
export function change(event) {
  eventNum += 1;
  const now = new Date().toISOString();
  for (const session of sessions.values())
    tell(session, "change", { EventNum: eventNum, ServerDateTime: now, ...event }, eventNum);
}

function end(session, reason) {
  tell(session, "session", { Is: "Ended", EndedReason: reason });
  for (const stream of session.streams) stream.end();
  sessions.delete(session.cookie);
}

function begin(user, answer) {
  const session = {
    cookie: randomUUID(),
    id: randomUUID(),
    csrf: randomUUID(),
    user,
    endsAt: new Date(Date.now() + 12 * 3_600_000).toISOString(),
    streams: new Set(),
  };
  sessions.set(session.cookie, session);
  answer.setHeader("Set-Cookie", `pretend=${session.cookie}; Path=/; HttpOnly; SameSite=Strict`);
  return session;
}

const shown = (session) => ({
  SessionId: session.id,
  CsrfToken: session.csrf,
  User: { UserNum: session.user.UserNum, UserName: session.user.UserName },
  EndsAt: session.endsAt,
  IdleMinutes: idleMinutes,
  Workstation: { Name: "MADE-UP", IsShared: false, HasHelper: false },
  Version: "0.0.0",
});

// ---- Answers ----

class Problem extends Error {
  constructor(status, code, title, more) {
    super(title);
    this.body = { type: "about:blank", title, status, code, ...more };
  }
}

/** Beginning of the text, and % for any letters, as the API does it. */
const begins = (value, wanted) => {
  const pattern = wanted.replace(/\\([%_\\])|[.*+?^${}()|[\]\\]|%/g, (found, escaped) =>
    found === "%" ? ".*" : escaped ? escaped.replace(/[\\]/, "\\\\") : `\\${found}`,
  );
  return new RegExp(`^${pattern}`, "i").test(value);
};
const digits = (text) => text.replace(/\D/g, "");

function searchPatients(wanted) {
  const ServerDateTime = new Date().toISOString();
  if (wanted.PatNums)
    return { Items: patients.filter((one) => wanted.PatNums.includes(one.PatNum)), HasMore: false, ServerDateTime };
  if (wanted.ClaimNumber || wanted.SubscriberID || wanted.SSN) return { Items: [], HasMore: false, ServerDateTime };
  const fits = patients.filter(
    (one) =>
      (wanted.IncludeInactive || one.PatStatus !== "Inactive") &&
      (wanted.IncludeArchived || one.PatStatus !== "Archived") &&
      ["LName", "FName", "City", "State", "ChartNumber"].every(
        (name) => !wanted[name] || begins(one[name], wanted[name]),
      ) &&
      ["Address", "Email"].every(
        (name) => !wanted[name] || one[name].toLowerCase().includes(wanted[name].toLowerCase()),
      ) &&
      (!wanted.Birthdate || one.Birthdate === wanted.Birthdate) &&
      (!wanted.PatNum || String(one.PatNum).startsWith(String(wanted.PatNum))) &&
      (!wanted.Phone || [one.HmPhone, one.WirelessPhone].some((phone) => digits(phone).includes(digits(wanted.Phone)))),
  );
  const order = (one, other, name) => {
    const [a, b] = [one[name] ?? "", other[name] ?? ""];
    return typeof a === "number" ? a - b : String(a).localeCompare(String(b));
  };
  fits.sort(
    (one, other) =>
      (wanted.Sort ? order(one, other, wanted.Sort) * (wanted.SortDescending ? -1 : 1) : 0) ||
      order(one, other, "LName") ||
      order(one, other, "FName") ||
      one.PatNum - other.PatNum,
  );
  const from = wanted.Offset ?? 0;
  const to = from + (wanted.Limit ?? 40);
  return { Items: fits.slice(from, to), HasMore: fits.length > to, ServerDateTime };
}

const needs = (session, ...permissions) => {
  if (permissions.some((one) => session.user.has.includes(one))) return;
  const problem = new Problem(403, "forbidden", "Not permitted");
  problem.body.Permissions = permissions;
  throw problem;
};
/** An appointment was changed: everybody hears of it, and who asked for it gets the day with the answer. */
function changed(one, request) {
  change({
    Type: "appointment.updated",
    Resource: "appointments",
    Key: one.AptNum,
    PatNum: one.PatNum,
    Days: [one.AptDateTime.slice(0, 10)],
  });
  const [Operation, query] = (request.headers["openpms-screen"] ?? "").split("?");
  if (Operation !== "getAppointmentPeriod") return {};
  const Body = book.period(Object.fromEntries(new URLSearchParams(query)), patients);
  return { Screen: { Operation, Result: "There", Body, AsOf: `${series}.${eventNum}` } };
}
function placed({ one, refusal }, request) {
  if (refusal) throw new Problem(refusal.status, refusal.code, refusal.title, { question: refusal.question });
  return {
    Appointment: book.plain(one),
    Placement: "Kept",
    PlacementReason: null,
    DeletedAptNums: [],
    Warnings: [],
    ...changed(one, request),
  };
}
const gone = () => new Problem(404, "not_found", "No such appointment");

const tasks = taskLists.makeTasks({ today, patients });
/** As the routes below: a refusal is a Problem, and each save is told to everybody. */
const taskRoutes = Object.fromEntries(
  Object.entries(tasks.routes).map(([name, route]) => [
    name,
    ({ user: { UserNum } }, given, answer, request, number) => {
      try {
        const body = route(UserNum, given, number, request.headers["if-match"]);
        const etag = tasks.etagOf(name, number);
        if (etag) answer.setHeader("ETag", etag);
        return body;
      } catch (error) {
        throw error.code ? new Problem(error.status, error.code, error.message, error.more) : error;
      }
    },
  ]),
);

/** Another part of the page that came with a save (`Openpms-Screen`), when it is the one of this name. */
const beside = (request, name, body) => {
  const [Operation] = (request.headers["openpms-screen"] ?? "").split("?");
  return Operation === name
    ? { Screen: { Operation, Result: "There", Body: body(), AsOf: `${series}.${eventNum}` } }
    : {};
};
/** The view of the appointment book that each user had last. */
const lastViews = new Map();
const routes = {
  ...taskRoutes,
  /** The lists of all made-up parts together. What only another part has is hidden where one chooses. */
  "GET /api/v1/referencedata": (session, { Lists = "" }) => {
    const [, others] = patterns.find(([one]) => one.test("GET /api/v1/referencedata"));
    const { Items } = others(session, new URLSearchParams({ Lists }));
    const ofTasks = taskLists.referenceData(Lists.split(","));
    return withImageLists({
      Items: book.referenceData(Lists.split(",")).map((one, at) => ({
        ...one,
        // Of two rows for the same user the first counts.
        Rows: [
          ...one.Rows,
          ...ofTasks[at].Rows,
          ...Items[at].Rows.map((row) => ({ IsHidden: one.Name === "Providers", ...row })),
          ...(billingLists[one.Name] ?? []),
          ...(one.Name === "DisplayReports" ? displayReports : []),
          ...(overviewLists[one.Name] ?? []),
          ...(perioLists[one.Name] ?? []),
        ].filter(
          (row, index, all) => !row.UserNum || all.findIndex(({ UserNum }) => UserNum === row.UserNum) === index,
        ),
      })),
      ServerDateTime: new Date().toISOString(),
    });
  },
  "GET /api/v1/appointments/Period": (session, query) => {
    needs(session, "AppointmentsModule");
    return book.period(query, patients);
  },
  "GET /api/v1/appointments/{}/Edit": (_, _query, _answer, _request, AptNum) => {
    const window = book.edit(AptNum, patients);
    if (!window) throw gone();
    return window;
  },
  "POST /api/v1/appointments/{}/Confirm": (session, { Confirmed }, _answer, request, AptNum) => {
    needs(session, "ApptConfirmStatusEdit", "AppointmentEdit");
    const one = book.confirm(AptNum, Confirmed);
    if (!one) throw gone();
    // As the real one: no ETag with it. The day beside it has one for each appointment.
    return { ...book.plain(one), ...changed(one, request) };
  },
  "POST /api/v1/appointments/{}/Move": (session, body, _answer, request, AptNum) => {
    needs(session, "AppointmentMove");
    return placed(book.move(AptNum, body, request.headers["if-match"]), request);
  },
  "POST /api/v1/appointments/{}/Resize": (session, body, _answer, request, AptNum) => {
    needs(session, "AppointmentResize");
    const { Appointment, Screen } = placed(book.resize(AptNum, body, request.headers["if-match"]), request);
    return { ...Appointment, Screen };
  },
  "POST /api/v1/appointments/SaveEdit": (session, { AptNum, Appointment }, _answer, request) => {
    needs(session, "AppointmentEdit");
    const found = book.appointment(AptNum);
    if (!found) throw gone();
    if (request.headers["if-match"] !== found.one.ETag)
      throw new Problem(412, "precondition_failed", "Changed by somebody else");
    const one = book.saveEdit(AptNum, Appointment);
    return placed({ one }, request);
  },
  "POST /api/v1/audit/trail/Lines": (session, { Lines }) => {
    if (Lines.some((line) => line.Kind === "ImageExported")) needs(session, "ImageExport");
  },
  "GET /app/signin": () => ({
    Ways: ["Trial"],
    IsNameTyped: false,
    Users: users.map(({ UserNum, UserName }) => ({ UserNum, UserName })),
  }),
  "POST /app/signin/trial": (_, body, answer) => {
    const user = users.find((one) => one.UserNum === body.UserNum);
    if (!user) throw new Problem(401, "sign_in_failed", "Sign-in failed");
    return shown(begin(user, answer));
  },
  "GET /app/session": (session) => shown(session),
  "POST /app/signout": (session) => end(session, "SignedOut"),
  "POST /app/active": () => undefined,
  "GET /api/v1/auth/me": (session) => ({
    Kind: "Staff",
    User: { UserNum: session.user.UserNum, UserName: session.user.UserName, IsSecurityAdmin: false },
    Client: { ClientNum: 1, Name: "Made up", Kind: "Web" },
    Session: { SessionNum: 1, ExpiresAt: session.endsAt },
    Permissions: session.user.has.map((PermType) => ({ PermType })),
    Clinics: { Enabled: false, ClinicNums: [] },
  }),
  "GET /api/v1/capabilities": () => ({
    Implementation: "Made up",
    Version: "0.0.0",
    ApiVersion: "1.0",
    TimeZone: "America/Los_Angeles",
    Parts: [{ Name: "patient", Resources: [{ Path: "/procedurelogs", Since: "1.0", Features: ["ProcedurePicks"] }] }],
    Limits: {},
  }),
  "GET /api/v1/userodapptviews": (session) => ({
    Items: lastViews.has(session.user.UserNum) ? [lastViews.get(session.user.UserNum)] : [],
    HasMore: false,
  }),
  "POST /api/v1/userodapptviews/Set": (session, { ApptViewNum }) => {
    const { UserNum } = session.user;
    const row = { UserodApptViewNum: UserNum, UserNum, ClinicNum: null, ApptViewNum: ApptViewNum || null };
    lastViews.set(UserNum, row);
    return row;
  },
  "POST /api/v1/patients/Search": (_, body) => searchPatients(body),
  // Once for all: what somebody chose for themselves or the practice isn't kept here.
  "POST /api/v1/userodprefs/Set": () => undefined,
  "POST /api/v1/preferences/Save": () => ({ Changed: [], ProgramSettingsChanged: [] }),
  ...perioRoutes({
    today,
    problem: (status, code, title) => new Problem(status, code, title),
    tell: change,
    beside,
  }),
};
/** The lists of the files beside this one: each adds what its page needs. */
function practiceLists(names) {
  const parts = [treatmentPlanLists, chartLists];
  const all = names ?? [...new Set(parts.flatMap((lists) => Object.keys(lists)))];
  // A code stands in two of them with one number: once is enough, as the last one has it.
  const once = (rows) => [...new Map(rows.map((row) => [row.CodeNum ?? row, row])).values()];
  return {
    Items: all.map((Name) => ({ Name, Version: "made up", Rows: once(parts.flatMap((lists) => lists[Name] ?? [])) })),
    ServerDateTime: new Date().toISOString(),
  };
}

/** What isn't JSON: a picture. */
class File {
  constructor(type, text) {
    this.type = type;
    this.text = text;
  }
}

/** Addresses with a number in them, or with a query. */
const refuse = (status, code, title, more) => new Problem(status, code, title, more);
const patterns = [
  [/^GET \/api\/v1\/referencedata$/, (_, query) => practiceLists(query.get("Lists")?.split(","))],
  ...treatmentPlanAnswers(patients, refuse),
  ...overviewAnswers(patients, refuse),
  ...chartAnswers(patients, refuse, (type, text) => new File(type, text), change),
];
const refuse = (status, code, title, more) => new Problem(status, code, title, more);
const ofModules = [...treatmentPlanAnswers(patients, refuse), ...familyAnswers(patients, refuse)];
const ofLists = ofModules
  .filter(([pattern]) => pattern.test("GET /api/v1/referencedata"))
  .map(([, answers]) => answers);
/** The rows that each of these modules needs, one after the other. */
function allLists(session, query) {
  const [first, ...others] = ofLists.map((answers) => answers(session, query));
  const Items = first.Items.map((list, at) => ({
    ...list,
    Rows: [...list.Rows, ...others.flatMap(({ Items }) => Items[at].Rows)],
  }));
  return { ...first, Items };
}
const billing = beginBilling(today);
/** Addresses with a number in them, or with a query. */
const patterns = [[/^GET \/api\/v1\/referencedata$/, allLists], ...ofModules];
const open = new Set(["GET /app/signin", "POST /app/signin/trial"]);

const server = createServer(async (request, answer) => {
  const url = new URL(request.url, "http://localhost");
  const name = `${request.method} ${url.pathname}`;
  answer.setHeader("Cache-Control", "no-store");
  answer.setHeader("Openpms-Request", randomUUID().slice(0, 8));
  const say = (status, body, type = "application/json") => {
    if (body === undefined) answer.writeHead(204).end();
    else if (String(body).startsWith("%PDF")) answer.writeHead(status, { "Content-Type": "application/pdf" }).end(body);
    else if (Buffer.isBuffer(body)) answer.writeHead(status, { "Content-Type": "image/png" }).end(body);
    else answer.writeHead(status, { "Content-Type": type }).end(JSON.stringify(body));
  };
  try {
    const cookie = /pretend=([\w-]+)/.exec(request.headers.cookie ?? "")?.[1];
    const session = sessions.get(cookie);
    if (!open.has(name)) {
      if (!session) throw new Problem(401, "not_signed_in", "Nobody is signed in");
      const asked = request.headers["openpms-session"] ?? url.searchParams.get("Session");
      if (asked && asked !== session.id) throw new Problem(409, "another_user", "Somebody else is signed in");
      if (request.method !== "GET" && request.headers["openpms-csrf"] !== session.csrf)
        throw new Problem(403, "csrf_failed", "Wrong secret");
    }
    if (name === "GET /app/events") {
      answer.writeHead(200, { "Content-Type": "text/event-stream" });
      answer.write(`event: position\ndata: ${JSON.stringify(position())}\n\n`);
      session.streams.add(answer);
      request.on("close", () => session.streams.delete(answer));
      return;
    }
    const ofImages = imagesAnswer(request.method, url, patients);
    if (ofImages === null) throw new Problem(404, "not_found", "There is no such image");
    if (ofImages?.refused) throw new Problem(ofImages.refused, ofImages.code, ofImages.title);
    if (ofImages?.bytes) {
      const etag = ofImages.headers?.ETag;
      if (etag && etag === request.headers["if-none-match"]) return answer.writeHead(304).end();
      answer.writeHead(200, { "Content-Type": ofImages.type, ...ofImages.headers }).end(ofImages.bytes);
      return;
    }
    if (ofImages) return say(200, ofImages);
    // A number in the address is given to the route on its own.
    const number = /\/(\d+)(?=\/|$)/.exec(name)?.[1];
    const [pattern, answers] = patterns.find(([one]) => one.test(name)) ?? [];
    const route =
      routes[number ? name.replace(`/${number}`, "/{}") : name] ??
      (answers &&
        ((from, given) =>
          // A read gets its query, a save its body; what a save has besides comes last, for those that want it.
          answers(from, request.method === "GET" ? url.searchParams : given, ...name.match(pattern).slice(1), {
            given,
            answer,
            request,
          })));
          answers({ ...from, given, request, answer }, url.searchParams, ...name.match(pattern).slice(1))));
    let text = "";
    for await (const part of request) text += part;
    const given = text ? JSON.parse(text) : Object.fromEntries(url.searchParams);
    const made = route ? null : billing(request.method, url.pathname.replace("/api/v1", ""), url.searchParams, given);
    if (!route && !made) throw new Problem(404, "operation_not_allowed", "Not on the list");
    const body = route ? await route(session, given, answer, request, Number(number)) : made.body;
    if (request.method === "GET") answer.setHeader("Openpms-As-Of", `${series}.${eventNum}`);
    if (body instanceof File) answer.writeHead(200, { "Content-Type": body.type }).end(body.text);
    else say(200, body);
  } catch (error) {
    if (error instanceof Problem) say(error.body.status, error.body, "application/problem+json");
    else if (error instanceof Refusal) say(error.problem.status, error.problem, "application/problem+json");
    else
      say(
        500,
        { type: "about:blank", title: String(error), status: 500, code: "internal" },
        "application/problem+json",
      );
  }
});
server.listen(port, "127.0.0.1", () => console.log(`Made-up answers on http://127.0.0.1:${port}`));
