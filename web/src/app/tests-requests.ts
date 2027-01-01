// SPDX-License-Identifier: AGPL-3.0-or-later
// For tests only. Whether a request fits the API's specification: what the real server would refuse without looking at a single record.
// A made-up server takes what its test expects, so a page that sends something wrong has a green test, and no save of it ever works.
import { appendFileSync, existsSync, readFileSync } from "node:fs";

interface Schema {
  $ref?: string;
  type?: string | readonly string[];
  enum?: readonly unknown[];
  const?: unknown;
  format?: string;
  pattern?: string;
  minLength?: number;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number;
  exclusiveMaximum?: number;
  minItems?: number;
  maxItems?: number;
  uniqueItems?: boolean;
  minProperties?: number;
  maxProperties?: number;
  readOnly?: boolean;
  required?: readonly string[];
  properties?: Readonly<Record<string, Schema>>;
  additionalProperties?: boolean | Schema;
  items?: Schema;
  allOf?: readonly Schema[];
  oneOf?: readonly Schema[];
  anyOf?: readonly Schema[];
}
interface Asked {
  method: string;
  path: string;
  inPath?: Readonly<Record<string, Schema>>;
  inQuery?: Readonly<Record<string, Schema & { must?: true }>>;
  body?: Schema;
  mustHaveBody?: boolean;
  file?: true;
  /** A member that the web server puts in itself, as the browser doesn't know it. */
  webServerAdds?: string;
}
interface Table {
  schemas: Readonly<Record<string, Schema>>;
  operations: Readonly<Record<string, Asked>>;
}
export interface Fault {
  readonly field: string;
  readonly message: string;
}

// What a page sends only to a server that says it knows it, or once more without it when the server didn't (`knowsNoOld`). The specification gets it
// with that server; then its line goes. A new line says where the page asks.
const LATER_OPERATIONS = [
  // imaging/sharing/server.ts and app/dictation/settings.ts ask for the operation itself, setup/eforms for its feature.
  /^\/imageshares\//,
  /^\/speech\/(recordings|jobs)/,
  /^\/eformdefs\/Kind$/,
];
const LATER_MEMBERS: readonly (readonly [path: RegExp, members: RegExp])[] = [
  // app/picking/server.ts, feature ProcedurePicks: in the place of the entries, and each refused one goes back as an entry with its pick.
  [/^\/procedurelogs\/Batch$/, /^(Picks|Common|Entries)$|^Entries\[\d+\]\.(Pick|ProcStatus)$/],
  // medical/saves.ts and labs/ImagesPanel.tsx: what was read, for the server to compare. An earlier one says that it doesn't know it.
  [/^\/chartmodules\/\d+\/MedicalHistory$/, /Old$/],
  [/^\/ehrlabs\/\d+\/Images$/, /Old$/],
  // ortho/useVisits.ts, feature LockFrom.
  [/^\/patientnotes\/\d+\/SetOrthoLock$/, /^From$/],
  // forms/eform: features ImportsByItself and UnfinishedForms.
  [/^\/patients\/\d+\/ImportForm$/, /^FromForm$/],
  [/^\/eforms\/Save$/, /^RequiredSkipped$/],
  // treatment-plan/can.ts: features TreatPlanPaper and SaveAsShown.
  [/^\/sheets\/Fill$/, /^TreatPlan(Num|Show)$/],
  [/^\/treatplans\/\d+\/Save$/, /^(WithoutMax|AsOf)$/],
  // billing/claims/ReportFile.tsx: only after the server has asked, which an earlier one never does.
  [/^\/etranss\/ImportReport$/, /^TakeIncomplete$/],
  // setup/hl7/rules.ts: only where the server lists the ordinary messages.
  [/^\/hl7defs\/Save$/, /^AllowedAddresses$/],
  // app/dictation/sending.ts: a recording of the page ends as a job, and only a server with the feature TakesRecordings gets one.
  [/^\/speech\/jobs$/, /^(RecordingNum|Pieces)$/],
  // imaging/sharing and imaging/camera, feature ImageShares: an image drawn for a before and after, and which view a photo is.
  [/^\/documents\/\d+\/File$|^\/mounts\/\d+\/Thumbnail$/, /^\?(Drawn|Longest|Frame)$/],
  [/^\/documents\/Captures$/, /^ViewOfDocNum$/],
  // app/patient.tsx, feature SearchPictures; imaging/sharing asks for its operation.
  [/^\/patients\/Search$/, /^Parts\[\d+\]$/],
  [/^\/imagesmodules\/\d+$/, /^Parts\[\d+\]$|^\?(ComparisonNum|CompareDocNums|ComparePoints)$/],
];

/** What tests call a value that only a later server has, where a page has to keep what it doesn't know. */
const OF_LATER = "SomethingNew";
/** Values by their own names, so that any other unknown one of the same list is still found. Held against a later version they aren't for later. */
const LATER_VALUES: readonly unknown[] = [
  // chart/beforeAfter.ts and appointments/book/ready.ts, feature ImageShares.
  "BeforeAndAfter",
  "ReadyComparisons",
];
const isOfLater = (value: unknown): boolean =>
  value === OF_LATER || (!process.env.OPENPMS_REQUESTS && LATER_VALUES.includes(value));

// Made by tools/api_types.py. OPENPMS_REQUESTS names the table of another version of the API: then the tests are held against that one.
const own = process.env.OPENPMS_REQUESTS ?? "src/api/requests.json";
let read: { table: Table; known: readonly (readonly [RegExp, Asked, string])[] } | undefined;
function known() {
  if (read) return read;
  if (!existsSync(own)) throw new Error(`There is no ${own}: run tools/api_types.py`);
  const table = JSON.parse(readFileSync(own, "utf8")) as Table;
  const addressed = Object.entries(table.operations).map(
    ([name, asked]) => [new RegExp(`^${asked.path.replace(/\{\w+\}/g, "([^/]+)")}$`), asked, name] as const,
  );
  // An address with a word in it is another operation than the one with a number there: "/appointments/SaveEdit".
  addressed.sort(([, a], [, b]) => a.path.split("{").length - b.path.split("{").length);
  read = { table, known: addressed };
  return read;
}

/**
 * `REQUESTS_SEEN=<file> npx vitest run` writes down each operation that the tests send, with the members of its body: this check says nothing of a
 * request that no test sends. In an ordinary run nothing is written.
 */
function note(name: string, body: unknown): void {
  const file = process.env.REQUESTS_SEEN;
  if (!file) return;
  const members = typeof body === "string" ? Object.keys((JSON.parse(body) as object | null) ?? {}) : [];
  appendFileSync(file, `${[name, ...members].join(" ")}\n`);
}

const kindOf = (value: unknown): string =>
  value === null
    ? "null"
    : Array.isArray(value)
      ? "array"
      : typeof value === "number" && Number.isInteger(value)
        ? "integer"
        : typeof value;
const isDay = (text: string) => {
  const day = /^(\d{4})-(\d\d)-(\d\d)$/.exec(text);
  if (!day) return false;
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text);
};
const FORMATS: Readonly<Record<string, readonly [is: (text: string) => boolean, words: string]>> = {
  date: [isDay, "a day, as 2027-01-31"],
  "date-time": [
    (text) => /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)$/i.test(text) && isDay(text.slice(0, 10)),
    "a date-time with an offset (RFC 3339), or null",
  ],
  uuid: [(text) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(text), "a UUID"],
};

/** The members that an object of this shape may have; null when it may have any. */
function membersOf(table: Table, schema: Schema, deep = 0): ReadonlySet<string> | null {
  if (deep > 20) return null;
  const parts = [
    ...(schema.$ref ? [table.schemas[schema.$ref] ?? {}] : []),
    ...(schema.allOf ?? []),
    ...(schema.oneOf ?? []),
    ...(schema.anyOf ?? []),
  ];
  if (schema.additionalProperties !== undefined && schema.additionalProperties !== false) return null;
  const names = new Set(Object.keys(schema.properties ?? {}));
  // A part without a word about members says nothing of them; a shape that never says one takes any.
  let says = schema.properties !== undefined || schema.additionalProperties === false;
  for (const part of parts) {
    if (!saysMembers(table, part)) continue;
    const more = membersOf(table, part, deep + 1);
    if (!more) return null;
    says = true;
    for (const name of more) names.add(name);
  }
  return says ? names : null;
}
const saysMembers = (table: Table, schema: Schema, deep = 0): boolean =>
  deep < 20 &&
  (schema.properties !== undefined ||
    schema.additionalProperties !== undefined ||
    [
      ...(schema.$ref ? [table.schemas[schema.$ref] ?? {}] : []),
      ...(schema.allOf ?? []),
      ...(schema.oneOf ?? []),
      ...(schema.anyOf ?? []),
    ].some((part) => saysMembers(table, part, deep + 1)));

const below = (field: string, name: string) => (field ? `${field}.${name}` : name);

/** What is wrong with a value of a body. `isWhole`: unknown members are looked for here, and not again in each of its parts. */
function faultsOf(table: Table, schema: Schema, value: unknown, field: string, isWhole = true): readonly Fault[] {
  const says = (message: string): readonly Fault[] => [{ field: field || "body", message }];
  const faults: Fault[] = [];
  if (schema.$ref) {
    const named = table.schemas[schema.$ref];
    if (!named) return says(`the table has no ${schema.$ref}`);
    faults.push(...faultsOf(table, named, value, field, false));
  }
  for (const part of schema.allOf ?? []) faults.push(...faultsOf(table, part, value, field, false));
  for (const choices of [schema.oneOf, schema.anyOf]) {
    if (!choices?.length) continue;
    const each = choices.map((one) => faultsOf(table, one, value, field, false));
    if (each.every((one) => one.length > 0)) faults.push(...each.reduce((a, b) => (b.length < a.length ? b : a)));
  }
  const kind = kindOf(value);
  const kinds = schema.type === undefined ? [] : [schema.type].flat();
  if (kinds.length > 0 && !kinds.includes(kind) && !(kind === "integer" && kinds.includes("number")))
    return [...faults, ...says(`${kinds.join(" or ")}, not ${kind}`)];
  if (schema.const !== undefined && value !== schema.const)
    faults.push(...says(`only ${JSON.stringify(schema.const)}`));
  if (schema.enum && !schema.enum.includes(value) && !isOfLater(value))
    faults.push(...says(`one of ${schema.enum.slice(0, 8).join(", ")}${schema.enum.length > 8 ? " ..." : ""}`));
  if (typeof value === "string") {
    const length = [...value].length;
    if (schema.maxLength !== undefined && length > schema.maxLength)
      faults.push(...says(`at most ${schema.maxLength} characters`));
    if (schema.minLength !== undefined && length < schema.minLength)
      faults.push(...says(`at least ${schema.minLength} characters`));
    if (schema.pattern !== undefined && !new RegExp(schema.pattern, "u").test(value))
      faults.push(...says(`as ${schema.pattern}`));
    const format = schema.format === undefined ? undefined : FORMATS[schema.format];
    if (format && !format[0](value)) faults.push(...says(format[1]));
  }
  if (typeof value === "number") {
    if (schema.minimum !== undefined && value < schema.minimum) faults.push(...says(`${schema.minimum} or more`));
    if (schema.maximum !== undefined && value > schema.maximum) faults.push(...says(`${schema.maximum} or less`));
    if (schema.exclusiveMinimum !== undefined && value <= schema.exclusiveMinimum)
      faults.push(...says(`more than ${schema.exclusiveMinimum}`));
    if (schema.exclusiveMaximum !== undefined && value >= schema.exclusiveMaximum)
      faults.push(...says(`less than ${schema.exclusiveMaximum}`));
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems)
      faults.push(...says(`at least ${schema.minItems} of them`));
    if (schema.maxItems !== undefined && value.length > schema.maxItems)
      faults.push(...says(`at most ${schema.maxItems} of them`));
    if (schema.uniqueItems && new Set(value.map((one) => JSON.stringify(one))).size < value.length)
      faults.push(...says("each only once"));
    const { items } = schema;
    if (items) value.forEach((one, at) => void faults.push(...faultsOf(table, items, one, `${field}[${at}]`)));
  } else if (kind === "object") {
    const members = Object.entries(value as Record<string, unknown>);
    // A change without a member is refused where it is the whole body. Within a save of several parts an empty one changes nothing.
    if (field === "" && schema.minProperties !== undefined && members.length < schema.minProperties)
      faults.push(...says(`at least ${schema.minProperties} members`));
    if (schema.maxProperties !== undefined && members.length > schema.maxProperties)
      faults.push(...says(`at most ${schema.maxProperties} members`));
    for (const name of schema.required ?? [])
      if (!Object.hasOwn(value as object, name)) faults.push({ field: below(field, name), message: "is missing" });
    const allowed = isWhole ? membersOf(table, schema) : null;
    for (const [name, one] of members) {
      const shape = schema.properties && Object.hasOwn(schema.properties, name) ? schema.properties[name] : undefined;
      if (shape?.readOnly) faults.push({ field: below(field, name), message: "is only read" });
      else if (shape) faults.push(...faultsOf(table, shape, one, below(field, name)));
      else if (typeof schema.additionalProperties === "object")
        faults.push(...faultsOf(table, schema.additionalProperties, one, below(field, name)));
      if (allowed && !allowed.has(name)) faults.push({ field: below(field, name), message: "is not a member" });
    }
  }
  return faults;
}

/** A value of an address, as the schema means it. */
function ofText(table: Table, schema: Schema, text: string): unknown {
  const open = schema.$ref ? { ...table.schemas[schema.$ref], ...schema } : schema;
  const kinds = [open.type ?? []].flat();
  if (kinds.includes("array"))
    return text === "" ? [] : text.split(",").map((one) => ofText(table, open.items ?? {}, one));
  if ((kinds.includes("integer") || kinds.includes("number")) && /^-?\d+(\.\d+)?$/.test(text)) return Number(text);
  if (kinds.includes("boolean") && /^(true|false)$/.test(text)) return text === "true";
  return text;
}

/** What the real server would refuse in this request, by the specification alone; nothing for a request that isn't the API's. */
export function faultsOfRequest(address: string, how: RequestInit = {}): readonly Fault[] {
  const { pathname, searchParams } = new URL(address, "http://localhost");
  if (!pathname.startsWith("/api/v1/")) return [];
  const path = pathname.slice("/api/v1".length);
  // Held against a later version of the API, nothing is for later.
  const later = process.env.OPENPMS_REQUESTS ? [] : LATER_MEMBERS.filter(([at]) => at.test(path));
  return faultsAt(path, searchParams, how).filter(({ field }) => !later.some(([, members]) => members.test(field)));
}
function faultsAt(
  path: string,
  searchParams: URLSearchParams,
  { method = "GET", body }: RequestInit,
): readonly Fault[] {
  const { table, known: operations } = known();
  const found = operations.find(([at, asked]) => asked.method === method && at.test(path));
  if (!found)
    return LATER_OPERATIONS.some((one) => one.test(path))
      ? []
      : [{ field: `${method} ${path}`, message: "no such operation" }];
  const [at, asked, name] = found;
  note(name, body);
  const faults: Fault[] = [];
  const values = (at.exec(path) ?? []).slice(1).map(decodeURIComponent);
  [...asked.path.matchAll(/\{(\w+)\}/g)].forEach(([, name = ""], index) => {
    const schema = asked.inPath?.[name];
    if (schema) faults.push(...faultsOf(table, schema, ofText(table, schema, values[index] ?? ""), name));
  });
  for (const [name, text] of searchParams) {
    // An empty list asks for nothing of it, and the server takes it so.
    if (text === "" && asked.inQuery?.[name]) continue;
    const schema = asked.inQuery?.[name];
    faults.push(
      ...(schema
        ? faultsOf(table, schema, ofText(table, schema, text), name)
        : [{ field: `?${name}`, message: "is not a parameter" }]),
    );
  }
  for (const [name, { must }] of Object.entries(asked.inQuery ?? {}))
    if (must && !searchParams.has(name)) faults.push({ field: `?${name}`, message: "is missing" });
  if (asked.file && typeof body === "object" && body !== null) return faults;
  if (body === undefined || body === null) {
    if (asked.mustHaveBody) faults.push({ field: "body", message: "is missing" });
    return faults;
  }
  if (!asked.body)
    return [...faults, { field: "body", message: `this operation takes ${asked.file ? "a file" : "none"}` }];
  if (typeof body !== "string") return [...faults, { field: "body", message: "JSON, and not a file" }];
  const sent = JSON.parse(body) as unknown;
  const added = asked.webServerAdds;
  const whole = added && kindOf(sent) === "object" ? { [added]: "computer", ...(sent as object) } : sent;
  return [...faults, ...faultsOf(table, asked.body, whole, "")];
}
