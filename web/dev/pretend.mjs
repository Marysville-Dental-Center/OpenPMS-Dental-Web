// SPDX-License-Identifier: AGPL-3.0-or-later
// A web server that isn't one: it gives made-up answers in the shapes of docs/web-server.md, so that the page can be built and tried without
// any other program. Everybody in it is invented. It checks nothing but that somebody is signed in, and forgets everything when it ends.
//
//   node dev/pretend.mjs [port]      then `npm run dev` in another window
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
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

const patients = Array.from({ length: 400 }, (_, index) => {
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

const users = [
  { UserNum: 1, UserName: "Front Desk", has: ["AppointmentEdit", "AppointmentMove", "TPModule"] },
  {
    UserNum: 2,
    UserName: "Dr. Gray",
    has: ["AppointmentEdit", "AppointmentMove", "TPModule", "ArchivedPatientSelect"],
  },
  { UserNum: 3, UserName: "No Rights", has: [] },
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

const routes = {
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
    Parts: [],
    Limits: {},
  }),
  "POST /api/v1/patients/Search": (_, body) => searchPatients(body),
};
/** Addresses with a number in them, or with a query. */
const patterns = [
  ...treatmentPlanAnswers(patients, (status, code, title, more) => new Problem(status, code, title, more)),
];
const open = new Set(["GET /app/signin", "POST /app/signin/trial"]);

const server = createServer(async (request, answer) => {
  const url = new URL(request.url, "http://localhost");
  const name = `${request.method} ${url.pathname}`;
  answer.setHeader("Cache-Control", "no-store");
  answer.setHeader("Openpms-Request", randomUUID().slice(0, 8));
  const say = (status, body, type = "application/json") => {
    if (body === undefined) answer.writeHead(204).end();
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
    const [pattern, answers] = patterns.find(([one]) => one.test(name)) ?? [];
    const route =
      routes[name] ?? (answers && ((from) => answers(from, url.searchParams, ...name.match(pattern).slice(1))));
    if (!route) throw new Problem(404, "operation_not_allowed", "Not on the list");
    let text = "";
    for await (const part of request) text += part;
    say(200, route(session, text ? JSON.parse(text) : {}, answer));
  } catch (error) {
    if (error instanceof Problem) say(error.body.status, error.body, "application/problem+json");
    else
      say(
        500,
        { type: "about:blank", title: String(error), status: 500, code: "internal" },
        "application/problem+json",
      );
  }
});
server.listen(port, "127.0.0.1", () => console.log(`Made-up answers on http://127.0.0.1:${port}`));
