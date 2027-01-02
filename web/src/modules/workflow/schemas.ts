// SPDX-License-Identifier: AGPL-3.0-or-later
// The forms of Workflow: a job with its own kind's settings, the quiet hours, the sending switch, a template (WorkflowSchemas of the Windows
// app), and the settings that come from the server's catalog.
import type { Schemas } from "../../api/types";
import { type Json, type JsonObject, timePattern } from "./form";

type JobType = Schemas["WorkflowJobType"];

const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const channels = ["Text", "Email", "Fax", "Voice", "Task"];
const time = { type: "string", pattern: timePattern };

export const calendarSchema: JsonObject = {
  type: "object",
  properties: {
    QuietHours: {
      type: "array",
      title: "Quiet hours",
      description:
        "Nothing is sent on the channels below during these hours; an item due then waits for their end. End before start runs past midnight.",
      items: {
        type: "object",
        required: ["DayOfWeek", "Start", "End"],
        properties: {
          DayOfWeek: { type: "string", title: "Day", enum: days },
          Start: { ...time, title: "From" },
          End: { ...time, title: "Until" },
        },
      },
    },
    Channels: {
      type: "array",
      title: "Channels they cover",
      // A task is no message, so it doesn't wait.
      items: { type: "string", enum: channels.filter((one) => one !== "Task") },
    },
    QuietDates: {
      type: "array",
      title: "Extra quiet days",
      description: "Whole days when nothing is sent, one per line, besides the office's closed dates.",
      items: { type: "string", format: "date" },
    },
  },
};

export const sendingSchema: JsonObject = {
  type: "object",
  properties: {
    Enabled: {
      type: "boolean",
      title: "Send messages",
      description:
        "The global send switch: off stops every outgoing workflow message at once; what is due meanwhile is skipped, not sent later.",
    },
    Mode: {
      type: "string",
      title: "Mode",
      enum: ["Live", "TestOnly"],
      description: "Test only sends to the test recipients alone.",
    },
    StopsManualMessages: { type: "boolean", title: "The switch also stops messages staff send by hand" },
    TestRecipients: {
      type: "array",
      title: "Test recipients",
      description: "Phone numbers (+1 and ten digits) and email addresses, one per line.",
      items: { type: "string" },
    },
    Reason: { type: ["string", "null"], maxLength: 255, title: "Reason for the last change" },
  },
};

export const templateSchema = (isNew: boolean): JsonObject => ({
  type: "object",
  // Without a language the server would keep the one before.
  required: ["Channel", "Body", ...(isNew ? [] : ["Language"])],
  properties: {
    Name: { type: "string", maxLength: 100, title: "Name" },
    Channel: { type: "string", title: "Channel", enum: channels, ...(!isNew && { readOnly: true }) },
    ...(isNew && {
      JobNum: { type: ["integer", "null"], title: "Job", description: "None: a shared template." },
      Step: { type: ["string", "null"], maxLength: 40, title: "Step" },
    }),
    Language: { type: "string", title: "Language", description: "A language tag such as en or es." },
    Subject: { type: ["string", "null"], maxLength: 255, title: "Subject (email)" },
    Body: {
      type: "string",
      title: "Text",
      "x-opms-multiline": true,
      description: "Variables in braces, such as {PatientFirstName}.",
    },
    BodyHtml: { type: ["string", "null"], title: "HTML text (email)", "x-opms-multiline": true },
  },
});

const isObject = (value: unknown): value is JsonObject =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The kinds that this type of job may have, a schedule in the practice's time, and the events that it knows. */
function triggerSchema({ Triggers, EventTypes = [] }: JobType): JsonObject {
  return {
    type: "object",
    title: "Trigger",
    required: ["Kind"],
    properties: {
      Kind: { type: "string", title: "Starts", enum: [...Triggers] },
      Schedule: {
        type: ["object", "null"],
        title: "Schedule",
        description: "In the practice's time.",
        properties: {
          Kind: { type: "string", title: "Repeats", enum: ["Interval", "Daily", "Weekly", "Monthly"] },
          Every: { type: ["string", "null"], format: "duration-hms", title: "Every" },
          WindowStart: { ...time, type: ["string", "null"], title: "From" },
          WindowEnd: { ...time, type: ["string", "null"], title: "Until" },
          Times: { type: "array", title: "At", description: "One time per line.", items: time },
          DaysOfWeek: { type: "array", title: "On days", items: { type: "string", enum: days } },
          DaysOfMonth: {
            type: "array",
            title: "On days of the month",
            description: "One per line.",
            items: { type: "integer", minimum: 1, maximum: 31 },
          },
          SkipClosedDates: { type: "boolean", title: "Not on the office's closed dates" },
        },
      },
      ...(EventTypes.length > 0 && {
        EventTypes: { type: "array", title: "On events", items: { type: "string", enum: [...EventTypes] } },
      }),
    },
  };
}

/** What of a trigger says something, by what was chosen before it. All others stay as they are. */
export function saysSomething(path: readonly string[], kind: Json | undefined, repeats: Json | undefined): boolean {
  const [top, name, inner] = path;
  if (top !== "Trigger" || name === "Kind" || name === undefined) return true;
  if (name === "EventTypes") return kind === "Event";
  if (kind !== "Schedule") return false;
  switch (inner) {
    case "Every":
    case "WindowStart":
    case "WindowEnd":
      return repeats === "Interval";
    case "Times":
      return repeats !== "Interval";
    case "DaysOfWeek":
      return repeats === "Weekly" || repeats === "Interval";
    case "DaysOfMonth":
      return repeats === "Monthly";
    default:
      return true;
  }
}

/** A trigger without what belongs to another way to start, or to another way to repeat. */
export function trimmed(trigger: JsonObject): JsonObject {
  const { Kind, Schedule } = trigger;
  const repeats = isObject(Schedule) ? Schedule.Kind : undefined;
  const says = (path: readonly string[]) => saysSomething(["Trigger", ...path], Kind, repeats);
  const kept = Object.entries(trigger).filter(([name]) => name === "Kind" || says([name]));
  return Object.fromEntries(
    kept.map(([name, one]) => [
      name,
      name === "Schedule" && isObject(one)
        ? Object.fromEntries(Object.entries(one).filter(([inner]) => says([name, inner])))
        : one,
    ]),
  );
}

function readOnly(schema: JsonObject, depth = 0): JsonObject {
  if (depth > 20) return schema;
  const { properties, items } = schema;
  return {
    ...schema,
    ...(depth > 0 && { readOnly: true }),
    ...(isObject(properties) && {
      properties: Object.fromEntries(
        Object.entries(properties).map(([name, one]) => [name, isObject(one) ? readOnly(one, depth + 1) : one]),
      ),
    }),
    ...(isObject(items) && { items: readOnly(items, depth + 1) }),
  };
}

export interface JobForm {
  schema: JsonObject;
  value: JsonObject;
}

/**
 * A job's form. `hasOwnTrigger` is false where the practice's setup says when it runs: then no schedule is drawn or sent. Settings that
 * there are none of aren't drawn either.
 */
export function jobForm(
  type: JobType,
  now: JsonObject,
  how: { hasClinics: boolean; isAdmin: boolean; areSettingsFixed: boolean; hasOwnTrigger: boolean },
): JobForm {
  const settings: JsonObject = isObject(type.SettingsSchema) ? (type.SettingsSchema as JsonObject) : {};
  const { $defs, definitions, ...own } = settings;
  const hasSettings =
    ["$ref", "allOf", "oneOf", "anyOf", "items", "additionalProperties"].some((name) => name in own) ||
    (isObject(own.properties) && Object.keys(own.properties).length > 0);
  const isEmpty = !isObject(now.Settings) || Object.keys(now.Settings).length === 0;
  const { Trigger, Settings, ...rest } = now;
  const schema: JsonObject = {
    type: "object",
    required: ["Name", ...(how.hasOwnTrigger ? ["Trigger"] : [])],
    ...($defs !== undefined && { $defs }),
    ...(definitions !== undefined && { definitions }),
    properties: {
      Name: { type: "string", minLength: 1, maxLength: 100, title: "Name" },
      Description: { type: "string", maxLength: 1000, title: "Description" },
      StartAt: {
        type: "string",
        format: "date-time",
        title: "Starts acting",
        description: "The job never acts on anything dated before this moment, so turning it on never sends a backlog.",
      },
      ...(how.hasOwnTrigger && { Trigger: triggerSchema(type) }),
      ...(how.hasClinics && {
        ClinicNum: { type: ["integer", "null"], title: "Clinic", description: "None: the whole practice." },
      }),
      ...(hasSettings && {
        Settings: { ...(how.areSettingsFixed ? readOnly(own) : own), title: "Settings" },
      }),
      ActsAsUserNum: {
        type: ["integer", "null"],
        title: "Acting user",
        description: "The user the job's tasks are entered under. Only a Security Admin changes it.",
        ...(!how.isAdmin && { readOnly: true }),
      },
    },
  };
  const value: JsonObject = {
    ...rest,
    ...(how.hasOwnTrigger && Trigger !== undefined && { Trigger }),
    ...((hasSettings || !isEmpty) && Settings !== undefined && { Settings }),
  };
  return { schema, value };
}

// ---- The server's catalog of settings -------------------------------------------------------------------------------------------------

type Setting = Schemas["SystemSetting"];

const inWindows = "It is set in the Windows app, in Setup > Manage > Workflow.";

function settingSchema(one: Setting, isAllowed: boolean): JsonObject {
  const nullable = (type: string) => (one.IsNullable ? [type, "null"] : type);
  const unit = one.Unit ? ` (${one.Unit})` : "";
  const about = { title: `${one.Label}${unit}`, description: one.Description ?? "" };
  const fixed = one.Kind !== "Setting" || !isAllowed;
  const shared = {
    ...about,
    ...(fixed && { readOnly: true }),
    ...(one.Minimum !== null && one.Minimum !== undefined && { minimum: one.Minimum }),
    ...(one.Maximum !== null && one.Maximum !== undefined && { maximum: one.Maximum }),
    ...(one.MaxLength !== null && one.MaxLength !== undefined && { maxLength: one.MaxLength }),
  };
  switch (one.Type) {
    case "Integer":
      return { ...shared, type: nullable("integer") };
    case "Boolean":
      return { ...shared, type: "boolean" };
    case "Duration":
      return { ...shared, type: "string", format: "duration-hms", title: `${one.Label} (hours:minutes:seconds)` };
    case "Text":
      return { ...shared, type: nullable("string") };
    case "TextList":
      return { ...shared, type: "array", items: { type: "string" } };
    case "Weekdays":
      return { ...shared, type: "array", items: { type: "string", enum: days } };
    case "Choice":
      return {
        ...shared,
        type: "string",
        enum: (one.Choices ?? []).map(({ Value }) => Value),
        "x-titles": Object.fromEntries((one.Choices ?? []).map(({ Value, Label }) => [Value, Label])),
      };
    case "Reference": {
      const kind =
        one.ReferenceKind === "Definition" ? `Definition:${one.DefinitionCategory}` : (one.ReferenceKind ?? "");
      const isKnown = ["User", "Clinic", "TaskList", "Definition:TaskPriorities"].includes(kind);
      return {
        ...shared,
        type: nullable("integer"),
        "x-opms-reference": kind,
        ...(!isKnown && { readOnly: true, "x-why": inWindows }),
      };
    }
    default:
      // Lists of records and of procedure codes have windows of their own.
      return { ...about, type: "string", readOnly: true, "x-why": inWindows };
  }
}

const nameOf = (key: string): string => key.replaceAll(".", "_");
export const settingKey = (name: string, catalog: readonly Setting[]): string =>
  catalog.find(({ Key }) => nameOf(Key) === name)?.Key ?? name;

/** In groups, as the catalog has them. What is only the server's own fixed value isn't shown. */
export function settingsForm(
  catalog: readonly Setting[],
  values: Readonly<Record<string, unknown>>,
  may: (permission: string) => boolean,
): readonly { title: string; schema: JsonObject; value: JsonObject }[] {
  // What somebody may not read isn't in the answer. It is left out, as its default would stand there like its value.
  const shown = catalog
    .filter(({ Kind, Key, ReadPermission }) => {
      if (Kind === "Constant" || (ReadPermission && !may(ReadPermission))) return false;
      return Kind !== "Setting" || Key in values;
    })
    .toSorted((one, other) => one.Order - other.Order);
  return [...new Set(shown.map(({ Group }) => Group))].map((title) => {
    const own = shown.filter(({ Group }) => Group === title);
    const shownOf = (one: Setting): Json => {
      const now = one.Kind === "Setting" && one.Key in values ? values[one.Key] : (one.Value ?? one.Default ?? null);
      // Shown as it is where the type has no field here.
      return (["ReferenceList", "ProcedureCodeGroups"].includes(one.Type) ? "" : now) as Json;
    };
    return {
      title,
      schema: {
        type: "object",
        required: own
          .filter(({ IsNullable, Kind, Type }) => !IsNullable && Kind === "Setting" && Type !== "Text")
          .map(({ Key }) => nameOf(Key)),
        properties: Object.fromEntries(
          own.map((one) => [nameOf(one.Key), settingSchema(one, !one.Permission || may(one.Permission))]),
        ),
      },
      value: Object.fromEntries(own.map((one) => [nameOf(one.Key), shownOf(one)])),
    };
  });
}
