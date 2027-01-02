// SPDX-License-Identifier: AGPL-3.0-or-later
// A web server that isn't one: it gives made-up answers in the shapes of docs/web-server.md, so that the page can be built and tried without
// any other program. Everybody in it is invented. It checks nothing but that somebody is signed in, and forgets everything when it ends.
//
// What each module answers stands in the module itself: dev/world.mjs says how.
//
//   node dev/pretend.mjs [port]      then `npm run dev` in another window
//   PRETEND_FIRST=1 node dev/pretend.mjs   as the first servers answer: without the features that came after 1.0.0
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { handOf, isInHandsOf } from "../src/app/made-up/in-hand.mjs";
import { withPeople } from "./people.mjs";
import { collect, refuse } from "./world.mjs";

const port = Number(process.argv[2] ?? 5272);
const isEarly = Boolean(process.env.PRETEND_FIRST);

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
const firstNames = ["Anna", "Ben", "Carla", "Dan", "Eva", "Finn", "Gina", "Hugo", "Ines", "Jay", "Kira", "Leo", "Mona"];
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

const parts = await collect();
const rights = [...new Set(parts.flatMap((part) => part.rights ?? []))];
const userOf = (UserNum, UserName, has = rights) => ({
  UserNum,
  UserName,
  has: has.filter((right) => !parts.some((part) => part.without?.[UserName]?.includes(right))),
});
const users = [
  userOf(1, "Fran Dummy"),
  userOf(2, "Dr. Example"),
  userOf(3, "No Rights", ["AppointmentsModule"]),
  userOf(4, "Nothing At All", []),
  userOf(5, "No Money", ["AppointmentsModule", "FamilyModule", "ChartModule", "TPModule"]),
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
function change(event) {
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
  CanHandOver: !isEarly,
  InHand: session.hand !== undefined,
});
/** What the page may ask of the API. */
const operations = readFileSync(new URL("../../crates/web-server/operations.tsv", import.meta.url), "utf8");
/** Which screens the answer of a save can bring along: each line of the file is one operation. */
const screensOf = Object.fromEntries(
  [...readFileSync(new URL("../src/api/screens.ts", import.meta.url), "utf8").matchAll(/^ {2}(\w+): (\[.*\]),$/gm)].map(
    ([, name, screens]) => [name, JSON.parse(screens)],
  ),
);
/** The operation of a request, by the web server's list: one whose path is written out goes before one with a number in its place. */
const ways = operations
  .trim()
  .split("\n")
  .map((line) => line.split("\t"))
  .map(([method, path, name]) => ({
    method,
    name,
    fits: new RegExp(`^${path.replace(/\{\w+\}/g, "[^/]+")}$`),
    open: path.split("{").length,
  }))
  .sort((one, other) => one.open - other.open);
const operationOf = (method, path) => ways.find((one) => one.method === method && one.fits.test(path))?.name;
/** Who signs beside somebody, by the number that the page sends with the save: the session and the user. */
const signers = new Map();

// ---- Answers ----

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
    return {
      Items: patients
        .filter((one) => wanted.PatNums.includes(one.PatNum))
        // One patient has a picture, so that both can be seen.
        .map((one) =>
          wanted.Parts?.includes("Picture") ? { ...one, Picture: one.PatNum === 912 ? { DocNum: 1 } : null } : one,
        ),
      HasMore: false,
      ServerDateTime,
    };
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

/** With a save comes the screen that the page named, as it is now: `read` gets what the page had asked it with. */
function screen(request, name, read) {
  const [Operation, query] = (request.headers["openpms-screen"] ?? "").split("?");
  if (Operation !== name) return {};
  const Body = read(Object.fromEntries(new URLSearchParams(query)));
  return { Screen: { Operation, Result: "There", Body, AsOf: `${series}.${eventNum}` } };
}

const keys = {
  Carriers: "CarrierNum",
  ClaimForms: "ClaimFormNum",
  Clinics: "ClinicNum",
  Counties: "CountyNum",
  Defs: "DefNum",
  DisplayReports: "DisplayReportNum",
  EFormDefs: "EFormDefNum",
  ElectIDs: "ElectIDNum",
  Employees: "EmployeeNum",
  Employers: "EmployerNum",
  InsFilingCodeSubtypes: "InsFilingCodeSubtypeNum",
  InsFilingCodes: "InsFilingCodeNum",
  Operatories: "OperatoryNum",
  Pharmacies: "PharmacyNum",
  Prefs: "PrefName",
  ProcCodeNotes: "ProcCodeNoteNum",
  ProcedureCodes: "CodeNum",
  Providers: "ProvNum",
  RecallTriggers: "RecallTriggerNum",
  RecallTypes: "RecallTypeNum",
  Referrals: "ReferralNum",
  Sites: "SiteNum",
  StateAbbrs: "StateAbbrNum",
  Userods: "UserNum",
  ZipCodes: "ZipCodeNum",
};

/**
 * Some parts have codes of their own, only to name what they show. Where another part has the same code with its area, that is the one to
 * choose: the double stands in a hidden category.
 */
const doubles = { DefNum: 9999, Category: "ProcCodeCats", ItemName: "Doubles", ItemOrder: 99, IsHidden: true };
function withoutDoubles(rows) {
  const whole = new Set(rows.filter((row) => row.TreatArea).map((row) => row.ProcCode));
  return rows.map((row) => (!row.TreatArea && whole.has(row.ProcCode) ? { ...row, ProcCat: doubles.DefNum } : row));
}
function rowsOf(name) {
  if (name === "Defs") return [...madeUp(name), doubles];
  return name === "ProcedureCodes" ? withoutDoubles(madeUp(name)) : madeUp(name);
}

/** First the rows of the module that owns the list (`owns`): only its providers can be chosen, and of two rows with the same key the first counts. */
function madeUp(name) {
  const seen = new Set();
  const field = keys[name];
  const isFirst = (row) => {
    const key = field && row[field];
    if (key === undefined) return true;
    return !seen.has(key) && Boolean(seen.add(key));
  };
  const owner = parts.find((part) => part.owns?.includes(name));
  const inOrder = owner ? [owner, ...parts.filter((part) => part !== owner)] : parts;
  return inOrder.flatMap(({ lists }, at) => {
    const rows = (typeof lists === "function" ? lists() : lists)?.[name] ?? [];
    return rows
      .filter(isFirst)
      .map((row) => (at > 0 && ["Providers", "Employees"].includes(name) ? { ...row, IsHidden: true } : row));
  });
}

/** What this server can beside what every one can: first for the frame, then each module says it for its own. */
const resources = Object.entries(
  Object.groupBy(
    isEarly ? [] : [["/patients", "SearchPictures"], ...parts.flatMap((part) => part.features ?? [])],
    ([path]) => path,
  ),
).map(([Path, all]) => ({ Path, Since: "1.0", Features: all.map(([, feature]) => feature) }));

const routes = {
  "GET /api/v1/referencedata": (_, { Lists = "" }) => ({
    Items: Lists.split(",").map((Name) => ({ Name, Version: "1", Rows: rowsOf(Name) })),
    ServerDateTime: new Date().toISOString(),
  }),
  "GET /app/signin": () => ({
    Ways: ["Trial"],
    IsNameTyped: false,
    HasSigners: true,
    Users: users.map(({ UserNum, UserName }) => ({ UserNum, UserName })),
  }),
  "POST /app/signin/trial": (_, body, answer) => {
    const user = users.find((one) => one.UserNum === body.UserNum);
    if (!user) throw refuse(401, "sign_in_failed", "Sign-in failed");
    return shown(begin(user, answer));
  },
  "GET /app/session": (session) => shown(session),
  "POST /app/signout": (session) => end(session, "SignedOut"),
  "POST /app/active": () => undefined,
  "POST /app/hand": (session, asked) => {
    const hand = handOf(asked, operations);
    if (!hand) throw refuse(400, "not_to_hand_over", "This can't be handed over");
    session.hand = hand;
    tell(session, "session", { Is: "InHand" });
    for (const stream of session.streams) stream.end();
    return shown(session);
  },
  "POST /app/signers/trial": (session, { UserNum }) => {
    const user = users.find((one) => one.UserNum === UserNum);
    if (!user) throw refuse(401, "sign_in_failed", "Sign-in failed");
    if ([...signers.values()].filter((one) => one.session === session).length >= 3)
      throw refuse(409, "too_many_signers", "Three at most");
    const SignerId = randomUUID();
    signers.set(SignerId, { session, user });
    return { SignerId, User: { UserNum, UserName: user.UserName } };
  },
  "GET /api/v1/auth/me": (session) => ({
    Kind: "Staff",
    User: {
      UserNum: session.user.UserNum,
      UserName: session.user.UserName,
      IsSecurityAdmin: false,
      // The first two are employees with the same numbers, and can clock in.
      EmployeeNum: session.user.UserNum <= 2 ? session.user.UserNum : null,
    },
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
    Parts: [{ Name: "patient", Resources: resources }],
    Limits: {},
  }),
  "POST /api/v1/patients/Search": (_, body) => searchPatients(body),
  // Once for all: what somebody chose for themselves or the practice isn't kept here.
  "POST /api/v1/userodprefs/Set": () => undefined,
  "POST /api/v1/preferences/Save": () => ({ Changed: [], ProgramSettingsChanged: [] }),
};
const answers = parts.flatMap((part) => part.begin?.({ patients, today, change, screen }) ?? []);
/** For what no module has an answer of its own. */
const last = {
  "GET /patients/{}": (PatNum) => ({ ...patients.find((one) => one.PatNum === PatNum), SuperFamily: null }),
};
/** A PDF of one page with these words. */
function onePage(words) {
  const text = `BT /F1 24 Tf 72 700 Td (${words}) Tj ET`;
  const parts = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  const body = parts.map((part, at) => `${at + 1} 0 obj\n${part}\nendobj\n`).join("");
  return Buffer.from(`%PDF-1.4\n${body}trailer\n<< /Size 6 /Root 1 0 R >>\n%%EOF\n`, "latin1");
}
const open = new Set(["GET /app/signin", "POST /app/signin/trial"]);

/** What was sent, as a text. Of a file that comes as a form that is the part beside it that describes it (`Document`, `Eob` ...), in JSON. */
async function textOf(bytes, type) {
  if (!type.startsWith("multipart/form-data")) return bytes.toString();
  const parts = [...(await new Response(bytes, { headers: { "Content-Type": type } }).formData()).entries()];
  const described = parts.find(
    ([name, part]) => name !== "File" && (typeof part === "string" || part.type === "application/json"),
  );
  return described ? new Response(described[1]).text() : "{}";
}

const server = createServer(async (request, answer) => {
  const url = new URL(request.url, "http://localhost");
  const name = `${request.method} ${url.pathname}`;
  answer.setHeader("Cache-Control", "no-store");
  answer.setHeader("Openpms-Request", randomUUID().slice(0, 8));
  const say = (status, body, type = "application/json") => {
    if (body === undefined) answer.writeHead(204).end();
    else if (String(body).startsWith("%PDF")) answer.writeHead(status, { "Content-Type": "application/pdf" }).end(body);
    else answer.writeHead(status, { "Content-Type": type }).end(JSON.stringify(body));
  };
  try {
    const cookie = /pretend=([\w-]+)/.exec(request.headers.cookie ?? "")?.[1];
    const session = sessions.get(cookie);
    if (!open.has(name)) {
      if (!session) throw refuse(401, "not_signed_in", "Nobody is signed in");
      const asked = request.headers["openpms-session"] ?? url.searchParams.get("Session");
      if (asked && asked !== session.id) throw refuse(409, "another_user", "Somebody else is signed in");
      if (request.method !== "GET" && request.headers["openpms-csrf"] !== session.csrf)
        throw refuse(403, "csrf_failed", "Wrong secret");
      if (session.hand && !isInHandsOf(session.hand, name + url.search, request.headers))
        throw refuse(403, "in_hand", "A patient has it");
    }
    if (name.startsWith("DELETE /app/signers/")) return say(204, void signers.delete(name.split("/").at(-1)));
    if (name === "GET /app/events") {
      answer.writeHead(200, { "Content-Type": "text/event-stream" });
      answer.write(`event: position\ndata: ${JSON.stringify(position())}\n\n`);
      session.streams.add(answer);
      request.on("close", () => session.streams.delete(answer));
      return;
    }
    const sent = [];
    for await (const part of request) sent.push(part);
    const whole = Buffer.concat(sent);
    /** A sound or a file: only how long it is. */
    const bytes = whole.length;
    const kind = request.headers["content-type"] ?? "";
    const text = kind.startsWith("application/octet-stream") ? "" : await textOf(whole, kind);
    const query = url.searchParams;
    const body = text ? JSON.parse(text) : undefined;
    const given = body ?? Object.fromEntries(query);
    const path = url.pathname.replace("/api/v1", "");
    const { method } = request;
    const [wanted] = (request.headers["openpms-screen"] ?? "").split("?");
    if (wanted && !screensOf[operationOf(method, path)]?.includes(wanted))
      throw refuse(422, "screen_not_offered", `This save does not answer with ${wanted}`);
    const asked = { name: `${method} ${path}`, method, path, url, query, body, bytes, given, session, request, answer };
    let made = routes[name] && { body: routes[name](session, given, answer) };
    for (const one of answers) made ??= await one(asked);
    const number = /^GET \/patients\/(\d+)$/.exec(asked.name)?.[1];
    if (number) made ??= { body: last["GET /patients/{}"](Number(number)) };
    if (path.startsWith("/app/papers/")) made ??= { bytes: onePage("Invented paper"), type: "application/pdf" };
    if (!made) throw refuse(404, "operation_not_allowed", "Not on the list");
    // One of them and once: the first that is done closes all.
    if (session?.hand?.saves.has(name)) session.hand.saves.clear();
    const headers = { ...(made.etag && { ETag: made.etag }), ...made.headers };
    for (const [header, value] of Object.entries(headers)) answer.setHeader(header, value);
    if (made.bytes !== undefined) {
      if (headers.ETag && headers.ETag === request.headers["if-none-match"]) answer.writeHead(304).end();
      else answer.writeHead(200, { "Content-Type": made.type }).end(made.bytes);
      return;
    }
    if (method === "GET") answer.setHeader("Openpms-As-Of", `${series}.${eventNum}`);
    say(200, made.body);
  } catch (error) {
    if (error.problem) say(error.problem.status, error.problem, "application/problem+json");
    else
      say(
        500,
        { type: "about:blank", title: String(error), status: 500, code: "internal" },
        "application/problem+json",
      );
  }
});
server.listen(port, "127.0.0.1", () => console.log(`Made-up answers on http://127.0.0.1:${port}`));
