// SPDX-License-Identifier: AGPL-3.0-or-later
// A form from a JSON Schema: a job's settings say themselves what can be set, so that a kind of job that came later needs no new page
// (WorkflowForm of the Windows app). What the schema doesn't name, or this page can't draw, is shown and kept as it is.
import { readTime } from "../../ui/times";

export type Json = null | boolean | number | string | readonly Json[] | { readonly [name: string]: Json | undefined };
export type JsonObject = { readonly [name: string]: Json | undefined };

export type Kind =
  | "text"
  | "lines"
  | "integer"
  | "number"
  | "yesNo"
  | "choice"
  | "choices"
  | "list"
  | "duration"
  | "time"
  | "date"
  | "moment"
  | "group"
  | "rows"
  | "reference"
  | "raw";

export type Reference = "clinic" | "taskList" | "taskPriority" | "user" | "template" | "job";

/** One field: what it is, and its limits. */
export interface Field {
  /** Where its value is, from the form's object. */
  path: readonly string[];
  title: string;
  about: string;
  kind: Kind;
  reference?: Reference | undefined;
  isRequired: boolean;
  isNullable: boolean;
  isReadOnly: boolean;
  /** Why it can't be changed here. */
  why?: string | undefined;
  /** 0 for one of the form's object, 1 within a group, and so on. */
  depth: number;
  choices: readonly { value: string; text: string }[];
  minimum?: number | undefined;
  maximum?: number | undefined;
  minLength?: number | undefined;
  maxLength?: number | undefined;
  pattern?: string | undefined;
  /** Of each line of a list. */
  itemKind?: Kind;
  /** Of each row. */
  itemSchema?: JsonObject;
  /** What is there, or the default that the server takes when nothing is sent. */
  value: Json;
}

/** What somebody typed or chose, by the field's path. What isn't here wasn't changed. */
export type Typed = Readonly<Record<string, Json>>;

const mostDepth = 3;
const mostFields = 500;
const mostHops = 20;

export const keyOf = (path: readonly string[]): string => path.join(".");

const isObject = (value: unknown): value is JsonObject =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const textIn = (value: Json | undefined): string => (typeof value === "string" ? value : "");
const numberIn = (value: Json | undefined): number | undefined => (typeof value === "number" ? value : undefined);
const arrayIn = (value: Json | undefined): readonly Json[] => (Array.isArray(value) ? value : []);

/** "TaskDue" as "Task due". */
export const inWords = (name: string): string =>
  name.replace(/([a-z\d])([A-Z])/g, (_, before: string, next: string) => `${before} ${next.toLowerCase()}`);

// ---- The schema -----------------------------------------------------------------------------------------------------------------------

class Schemas {
  constructor(private readonly root: JsonObject) {}

  /** `#`, `#/$defs/Name` and deeper. What lies outside of the schema is nothing. */
  private find(reference: string): JsonObject | undefined {
    if (reference === "#") return this.root;
    if (!reference.startsWith("#/") || reference.length > 500) return undefined;
    let now: Json | undefined = this.root;
    for (const part of reference.slice(2).split("/"))
      now = isObject(now) ? now[part.replaceAll("~1", "/").replaceAll("~0", "~")] : undefined;
    return isObject(now) ? now : undefined;
  }

  /** With its references followed and the parts of `allOf` put together. */
  resolve(from: Json | undefined, hops = 0): JsonObject | undefined {
    if (!isObject(from) || hops > mostHops) return undefined;
    if (typeof from.$ref === "string") {
      const { $ref, ...beside } = from;
      const target = this.resolve(this.find($ref as string), hops + 1);
      // A title or a default beside the reference counts before those of its target.
      return target && { ...target, ...beside };
    }
    if (!Array.isArray(from.allOf)) return from;
    const { allOf, ...rest } = from;
    let whole: JsonObject = {};
    for (const part of [...(allOf as readonly Json[]), rest]) {
      const one = this.resolve(part, hops + 1);
      if (!one) return undefined;
      whole = {
        ...whole,
        ...one,
        ...((whole.properties || one.properties) && {
          properties: { ...(whole.properties as JsonObject), ...(one.properties as JsonObject) },
        }),
        ...((whole.required || one.required) && { required: [...arrayIn(whole.required), ...arrayIn(one.required)] }),
      };
    }
    return whole;
  }

  /** The one type that is left without "nothing", and whether nothing is allowed. */
  typeOf(from: JsonObject): { schema: JsonObject; types: readonly string[]; isNullable: boolean } | undefined {
    let schema = from;
    let isNullable = false;
    for (const key of ["oneOf", "anyOf"] as const) {
      const branches = arrayIn(schema[key]);
      const others = branches.filter((one) => !(isObject(one) && one.type === "null"));
      if (branches.length !== 2 || others.length !== 1) continue;
      const inner = this.resolve(others[0]);
      if (!inner) return undefined;
      const { [key]: _, ...beside } = schema;
      schema = { ...inner, ...beside };
      isNullable = true;
      break;
    }
    let types = [schema.type ?? []].flat().map((one) => textIn(one as Json));
    if (types.includes("null")) isNullable = true;
    types = types.filter((one) => one !== "null" && one !== "");
    const choices = arrayIn(schema.enum);
    if (choices.includes(null)) isNullable = true;
    if (types.length === 0 && isObject(schema.properties)) types = ["object"];
    if (types.length === 0 && choices.length > 0 && choices.every((one) => one === null || typeof one === "string"))
      types = ["string"];
    return { schema, types, isNullable };
  }

  /** One row's schema with the definitions that it may refer to. */
  standalone(schema: JsonObject): JsonObject {
    const { $defs, definitions } = this.root;
    return { ...($defs !== undefined && { $defs }), ...(definitions !== undefined && { definitions }), ...schema };
  }
}

// ---- The fields -----------------------------------------------------------------------------------------------------------------------

export const timePattern = "^([01][0-9]|2[0-3]):[0-5][0-9]$";

const references: Readonly<Record<string, Reference>> = {
  ClinicNum: "clinic",
  TaskListNum: "taskList",
  PriorityDefNum: "taskPriority",
  TemplateNum: "template",
  JobNum: "job",
};
/** Of the catalog of settings, which names the kind of record itself. */
const named: Readonly<Record<string, Reference>> = {
  User: "user",
  Clinic: "clinic",
  TaskList: "taskList",
  "Definition:TaskPriorities": "taskPriority",
};
export const referenceOf = (name: string): Reference | undefined =>
  references[name] ?? (name.endsWith("UserNum") ? "user" : undefined);

const cantDraw = "This page can't show this setting. It is kept as it is.";
const isOther = "This setting isn't what its description says. It is kept as it is.";
const unknown = "This version doesn't know this setting. It is kept as it is.";

function textKind(schema: JsonObject): Kind {
  const format = textIn(schema.format);
  if (format === "date-time") return "moment";
  if (format === "date") return "date";
  if (format === "duration-hms") return "duration";
  if (schema.pattern === timePattern) return "time";
  return (numberIn(schema.maxLength) ?? 0) > 255 || schema["x-opms-multiline"] === true ? "lines" : "text";
}

const isEmpty = (now: Json | undefined): boolean =>
  now === undefined || now === null || (isObject(now) && Object.keys(now).length === 0);

const choicesOf = (schema: JsonObject): Field["choices"] => {
  const titles = isObject(schema["x-titles"]) ? schema["x-titles"] : {};
  return arrayIn(schema.enum)
    .filter((one): one is string => typeof one === "string" && one !== "")
    .map((value) => ({ value, text: textIn(titles[value]) || inWords(value) }));
};

/** The fields of a schema, each group before what is in it. */
export function fieldsOf(schema: JsonObject, value: JsonObject, startDepth = 0): readonly Field[] {
  const schemas = new Schemas(schema);
  const fields: Field[] = [];

  const raw = (field: Field, now: Json | undefined, why: string): Field => ({
    ...field,
    kind: "raw",
    isReadOnly: true,
    why,
    value: now ?? null,
  });

  function arrayField(field: Field, one: JsonObject, now: Json | undefined): Field {
    const resolved = schemas.resolve(one.items);
    const item = resolved && schemas.typeOf(resolved);
    const [type, ...others] = item?.types ?? [];
    if (!item || !type || others.length > 0 || item.isNullable) return raw(field, now, cantDraw);
    if (now !== undefined && now !== null && !Array.isArray(now)) return raw(field, now, isOther);
    if (type === "string" && Array.isArray(item.schema.enum))
      return { ...field, kind: "choices", choices: choicesOf(item.schema) };
    if (type === "string" || type === "integer") {
      const itemKind = type === "integer" ? "integer" : textKind(item.schema);
      return {
        ...field,
        kind: "list",
        itemKind: itemKind === "lines" ? "text" : itemKind,
        ...(itemKind === "text" && { pattern: textIn(item.schema.pattern) }),
        minimum: numberIn(item.schema.minimum),
        maximum: numberIn(item.schema.maximum),
      };
    }
    if (type === "object" && isObject(item.schema.properties) && field.depth < mostDepth)
      return arrayIn(field.value).every(isObject)
        ? { ...field, kind: "rows", itemSchema: schemas.standalone(item.schema) }
        : raw(field, now, isOther);
    return raw(field, now, cantDraw);
  }

  function add(
    name: string,
    from: Json | undefined,
    now: Json | undefined,
    path: readonly string[],
    isRequired: boolean,
  ) {
    if (fields.length >= mostFields) return;
    const depth = startDepth + path.length - 1;
    const resolved = schemas.resolve(from);
    const typed = resolved && schemas.typeOf(resolved);
    const one = typed?.schema ?? {};
    const reference = textIn(one["x-opms-reference"]);
    const field: Field = {
      path,
      title: textIn(one.title) || inWords(name),
      about: textIn(one.description),
      kind: "text",
      reference: reference ? named[reference] : referenceOf(name),
      isRequired,
      isNullable: typed?.isNullable ?? false,
      isReadOnly: one.readOnly === true,
      ...(textIn(one["x-why"]) && { why: textIn(one["x-why"]) }),
      depth,
      choices: [],
      minimum: numberIn(one.minimum),
      maximum: numberIn(one.maximum),
      minLength: numberIn(one.minLength),
      maxLength: numberIn(one.maxLength),
      pattern: textIn(one.pattern),
      value: now !== undefined ? now : (one.default ?? null),
    };
    const [type, ...others] = typed?.types ?? [];
    if (!type || others.length > 0) return void fields.push(raw(field, now, cantDraw));
    switch (type) {
      case "string":
        fields.push(
          Array.isArray(one.enum)
            ? { ...field, kind: "choice", choices: choicesOf(one) }
            : { ...field, kind: textKind(one) },
        );
        return;
      case "integer":
        fields.push({ ...field, kind: field.reference ? "reference" : "integer" });
        return;
      case "number":
        fields.push({ ...field, kind: "number" });
        return;
      case "boolean":
        fields.push({ ...field, kind: "yesNo" });
        return;
      case "array":
        fields.push(arrayField(field, one, now));
        return;
      case "object":
        // A kind of job without settings of its own.
        if (Object.keys(isObject(one.properties) ? one.properties : {}).length === 0 && isEmpty(now)) return;
        if (!isObject(one.properties) || Object.keys(one.properties).length === 0 || depth >= mostDepth)
          return void fields.push(raw(field, now, cantDraw));
        if (now !== undefined && now !== null && !isObject(now)) return void fields.push(raw(field, now, isOther));
        fields.push({ ...field, kind: "group" });
        addAll(one, isObject(now) ? now : {}, path);
        return;
      default:
        fields.push(raw(field, now, cantDraw));
    }
  }

  function addAll(from: JsonObject, now: JsonObject, path: readonly string[]) {
    const whole = schemas.resolve(from) ?? {};
    const properties = isObject(whole.properties) ? whole.properties : {};
    const required = new Set(arrayIn(whole.required));
    for (const [name, one] of Object.entries(properties))
      add(name, one, now[name], [...path, name], required.has(name));
    for (const [name, one] of Object.entries(now)) {
      if (name in properties || one === undefined || fields.length >= mostFields) continue;
      fields.push({
        path: [...path, name],
        title: inWords(name),
        about: "",
        kind: "raw",
        isRequired: false,
        isNullable: false,
        isReadOnly: true,
        why: unknown,
        depth: startDepth + path.length,
        choices: [],
        value: one,
      });
    }
  }

  addAll(schema, value, []);
  return fields;
}

export const canChange = ({ kind, isReadOnly }: Field): boolean => !isReadOnly && kind !== "group" && kind !== "raw";
/** What stands in the field now. */
export const nowIn = (field: Field, typed: Typed): Json => {
  const key = keyOf(field.path);
  return key in typed ? (typed[key] ?? null) : field.value;
};

// ---- What is typed --------------------------------------------------------------------------------------------------------------------

/** "72:00" as "72:00:00"; nothing for what is no duration. */
export function durationIn(text: string): string | undefined {
  const found = /^(\d{1,5}):([0-5]\d)(?::([0-5]\d))?$/.exec(text.trim());
  return found ? `${(found[1] ?? "").padStart(2, "0")}:${found[2]}:${found[3] ?? "00"}` : undefined;
}

const two = (number: number): string => String(number).padStart(2, "0");
/** "9:00", "9:00 AM" or "900" as "09:00". */
export function timeIn(text: string): string | undefined {
  const { value } = readTime(text.trim());
  return value === null || value === undefined ? undefined : `${two(Math.floor(value / 60))}:${two(value % 60)}`;
}

function fits(pattern: string, text: string): boolean {
  if (pattern.length > 500) return true;
  try {
    return new RegExp(pattern).test(text);
  } catch {
    // One that isn't for this browser: the server checks it.
    return true;
  }
}

type Read = { value: Json } | { fault: string };

function readOne(field: Field, kind: Kind, text: string): Read {
  const range = (value: number): Read => {
    if (field.minimum !== undefined && value < field.minimum) return { fault: `At least ${field.minimum}.` };
    if (field.maximum !== undefined && value > field.maximum) return { fault: `At most ${field.maximum}.` };
    return { value };
  };
  switch (kind) {
    case "integer":
      return /^-?\d{1,15}$/.test(text) ? range(Number(text)) : { fault: "A whole number is needed." };
    case "number":
      return /^-?\d{1,12}(\.\d+)?$/.test(text) ? range(Number(text)) : { fault: "A number is needed." };
    case "duration": {
      const value = durationIn(text);
      return value ? { value } : { fault: "A duration such as 72:00:00 (hours:minutes:seconds) is needed." };
    }
    case "time": {
      const value = timeIn(text);
      return value ? { value } : { fault: "A time of day such as 8:00 AM is needed." };
    }
    case "date":
      return /^\d{4}-\d\d-\d\d$/.test(text) && !Number.isNaN(Date.parse(text))
        ? { value: text }
        : { fault: "A date such as 2027-12-24 is needed." };
    default:
      if (field.minLength !== undefined && text.length < field.minLength)
        return { fault: `At least ${field.minLength} characters are needed.` };
      if (field.maxLength !== undefined && text.length > field.maxLength)
        return { fault: `At most ${field.maxLength} characters.` };
      if (field.pattern && !fits(field.pattern, text)) return { fault: "Not in the form that the server expects." };
      return { value: text };
  }
}

/** Nothing typed is `undefined`. */
function read(field: Field, now: Json): Read | undefined {
  switch (field.kind) {
    case "yesNo":
      return { value: now === true };
    case "choices": {
      const chosen = arrayIn(now);
      return { value: field.choices.map(({ value }) => value).filter((value) => chosen.includes(value)) };
    }
    case "rows":
      return { value: arrayIn(now) };
    case "list": {
      const values: Json[] = [];
      const lines = typeof now === "string" ? now.split("\n") : arrayIn(now).map(String);
      for (const line of lines.map((one) => one.trim()).filter(Boolean)) {
        const one = readOne(field, field.itemKind ?? "text", line);
        if ("fault" in one) return { fault: `"${line}": ${one.fault}` };
        values.push(one.value);
      }
      return { value: values };
    }
    case "reference":
      return typeof now === "number" ? { value: now } : undefined;
    case "choice":
      if (!textIn(now)) return undefined;
      return field.choices.some(({ value }) => value === now) ? { value: now } : { fault: "Not one of the choices." };
    default: {
      const text = (typeof now === "number" ? String(now) : textIn(now)).trim();
      return text ? readOne(field, field.kind, text) : undefined;
    }
  }
}

// ---- Back to a value ------------------------------------------------------------------------------------------------------------------

type Tree = Record<string, Json | undefined>;
const at = (value: JsonObject, path: readonly string[]): Json | undefined => {
  let now: Json | undefined = value;
  for (const name of path) now = isObject(now) ? now[name] : undefined;
  return now;
};
const has = (value: JsonObject, path: readonly string[]): boolean => {
  const last = path.at(-1);
  const around = path.length > 1 ? at(value, path.slice(0, -1)) : value;
  return last !== undefined && isObject(around) && last in around;
};
/** `undefined` takes it away. */
function put(value: JsonObject, path: readonly string[], now: Json | undefined): JsonObject {
  const [name = "", ...rest] = path;
  const copy: Tree = { ...value };
  if (rest.length > 0) {
    const inner = copy[name];
    if (!isObject(inner) && now === undefined) return value;
    copy[name] = put(isObject(inner) ? inner : {}, rest, now);
  } else if (now === undefined) delete copy[name];
  else copy[name] = now;
  return copy;
}

export interface Built {
  value: JsonObject;
  /** By the field's path. Nothing can be saved while there is one. */
  faults: Readonly<Record<string, string>>;
}

/** The whole value as it is now: what the form doesn't know stays in it. */
export function build(fields: readonly Field[], before: JsonObject, typed: Typed): Built {
  let value = before;
  const faults: Record<string, string> = {};
  const empty: Field[] = [];
  for (const field of fields.filter(canChange)) {
    const key = keyOf(field.path);
    const isChanged = key in typed;
    const now = read(field, nowIn(field, typed));
    if (now && "fault" in now) faults[key] = now.fault;
    else if (now) {
      // A default that shows and wasn't changed is left to the server.
      if (isChanged || has(before, field.path)) value = put(value, field.path, now.value);
    } else if (field.isRequired) empty.push(field);
    else if (isChanged && !field.isNullable && field.path.length === 1 && has(before, field.path)) {
      // A member of its own that is left out isn't sent, and the old one would stay without a word.
      if (field.kind === "text" || field.kind === "lines") value = put(value, field.path, "");
      else faults[key] = "It can't be empty.";
    } else if (isChanged) value = put(value, field.path, field.isNullable ? null : undefined);
  }
  // What is required is so only where its object is there: a group that is left out asks for nothing.
  for (const { path } of empty)
    if (path.length === 1 || isObject(at(value, path.slice(0, -1)))) faults[keyOf(path)] = "It is required.";
  return { value, faults };
}

/** What of it is sent: each member of the form's object in which something was changed, whole. */
export function changesIn({ value }: Built, typed: Typed): JsonObject {
  const names = new Set(Object.keys(typed).map((key) => key.split(".", 1)[0] ?? ""));
  return Object.fromEntries([...names].filter((name) => name in value).map((name) => [name, value[name]]));
}
