// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { build, changesIn, durationIn, fieldsOf, inWords, type JsonObject, timeIn } from "./form";

const kinds = (schema: JsonObject, value: JsonObject = {}) =>
  Object.fromEntries(fieldsOf(schema, value).map(({ path, kind }) => [path.join("."), kind]));
const object = (properties: JsonObject, more: JsonObject = {}): JsonObject => ({ type: "object", properties, ...more });

test("each type of a schema has its field", () => {
  expect(
    kinds(
      object({
        Name: { type: "string" },
        Long: { type: "string", maxLength: 1000 },
        Count: { type: "integer" },
        Share: { type: "number" },
        Is: { type: "boolean" },
        Mode: { type: "string", enum: ["A", "B"] },
        Days: { type: "array", items: { type: "string", enum: ["A"] } },
        Words: { type: "array", items: { type: "string" } },
        Wait: { type: "string", format: "duration-hms" },
        At: { type: "string", pattern: "^([01][0-9]|2[0-3]):[0-5][0-9]$" },
        On: { type: "string", format: "date" },
        From: { type: "string", format: "date-time" },
        Group: object({ TaskListNum: { type: ["integer", "null"] } }),
        Steps: { type: "array", items: object({ Name: { type: "string" } }) },
      }),
    ),
  ).toEqual({
    Name: "text",
    Long: "lines",
    Count: "integer",
    Share: "number",
    Is: "yesNo",
    Mode: "choice",
    Days: "choices",
    Words: "list",
    Wait: "duration",
    At: "time",
    On: "date",
    From: "moment",
    Group: "group",
    "Group.TaskListNum": "reference",
    Steps: "rows",
  });
});

test("references, allOf and a type or nothing are followed", () => {
  const schema = object(
    {
      Kind: { oneOf: [{ $ref: "#/$defs/Kind" }, { type: "null" }] },
      Both: { allOf: [object({ A: { type: "string" } }, { required: ["A"] }), object({ B: { type: "integer" } })] },
    },
    { $defs: { Kind: { type: "string", enum: ["One", "Two"] } } },
  );
  const [kind, , a] = fieldsOf(schema, {});
  expect(kind).toMatchObject({ kind: "choice", isNullable: true });
  expect(a).toMatchObject({ path: ["Both", "A"], isRequired: true, depth: 1 });
  expect(kinds(schema)["Both.B"]).toBe("integer");
});

test("a reference to itself ends, and what can't be drawn is kept", () => {
  const schema = object({
    Loop: { $ref: "#/properties/Loop" },
    Many: { type: ["string", "integer"] },
    Free: { type: "object" },
  });
  const value = { Many: 3, Free: { A: 1 }, Later: [1, 2] };
  const fields = fieldsOf(schema, value);
  expect(fields.map(({ kind }) => kind)).toEqual(["raw", "raw", "raw", "raw"]);
  expect(build(fields, value, {})).toEqual({ value, faults: {} });
});

test("settings that a kind of job doesn't have aren't spoken of", () => {
  const schema = object({ Name: { type: "string" }, Settings: { type: "object", properties: {} } });
  expect(fieldsOf(schema, { Name: "A", Settings: {} }).map(({ path }) => path)).toEqual([["Name"]]);
  expect(fieldsOf(schema, { Name: "A", Settings: { Old: 1 } })).toHaveLength(2);
});

test("only what was changed is sent, each member whole", () => {
  const schema = object({
    Name: { type: "string" },
    Settings: object({ A: { type: "integer" }, B: { type: "integer", default: 4 } }),
  });
  const value = { Name: "One", Settings: { A: 1, Other: "x" } };
  const fields = fieldsOf(schema, value);
  const typed = { "Settings.A": "2" };
  const built = build(fields, value, typed);
  // The default that nobody changed is the server's, and what the schema doesn't know stays.
  expect(changesIn(built, typed)).toEqual({ Settings: { A: 2, Other: "x" } });
});

test("what is emptied becomes nothing, or goes away", () => {
  const schema = object(
    { A: { type: ["string", "null"] }, B: { type: "string" }, C: { type: "string" } },
    { required: ["C"] },
  );
  const value = { A: "a", B: "b", C: "c" };
  const typed = { A: "", B: "", C: "" };
  const built = build(fieldsOf(schema, value), value, typed);
  // A text that may not be nothing is an empty one. It is sent: otherwise the old one would stay, and nobody would hear of it.
  expect(built.value).toEqual({ A: null, B: "", C: "c" });
  expect(built.faults).toEqual({ C: "It is required." });
  expect(changesIn(built, typed)).toMatchObject({ A: null, B: "" });
});

test("what can't be empty says so, and what was never there is left out", () => {
  const schema = object({
    Day: { type: "string", format: "date" },
    Number: { type: "integer" },
    Words: { type: "string" },
    Group: object({ Number: { type: "integer" }, Words: { type: "string" } }),
  });
  const value = { Day: "2027-01-05", Number: 4, Words: "w", Group: { Number: 5, Words: "g" } };
  const typed = { Day: "", Number: "", "Group.Number": "", "Group.Words": "" };
  const { faults, value: now } = build(fieldsOf(schema, value), value, typed);
  expect(faults).toEqual({ Day: "It can't be empty.", Number: "It can't be empty." });
  // A group is sent whole, so what is left out of it goes back to the server's own.
  expect(now.Group).toEqual({});
  expect(build(fieldsOf(schema, {}), {}, { Day: "", Words: "" })).toEqual({ value: {}, faults: {} });
});

test("what is required in a group counts only when the group is there", () => {
  const schema = object({
    Task: object({ List: { type: "string" }, Note: { type: "string" } }, { required: ["List"] }),
  });
  const fields = fieldsOf(schema, {});
  expect(build(fields, {}, {}).faults).toEqual({});
  expect(build(fields, {}, { "Task.Note": "x" }).faults).toEqual({ "Task.List": "It is required." });
});

test("what is typed is checked", () => {
  const schema = object({
    Count: { type: "integer", minimum: 1, maximum: 9 },
    Wait: { type: "string", format: "duration-hms" },
    Times: { type: "array", items: { type: "string", pattern: "^([01][0-9]|2[0-3]):[0-5][0-9]$" } },
    Code: { type: "string", pattern: "^[A-Z]+$", maxLength: 3 },
  });
  const check = (typed: Record<string, string>) => build(fieldsOf(schema, {}), {}, typed);
  expect(check({ Count: "x" }).faults.Count).toBe("A whole number is needed.");
  expect(check({ Count: "0" }).faults.Count).toBe("At least 1.");
  expect(check({ Count: "10" }).faults.Count).toBe("At most 9.");
  expect(check({ Wait: "soon" }).faults.Wait).toMatch(/duration/);
  expect(check({ Times: "9:00 AM\nnoonish" }).faults.Times).toMatch(/"noonish"/);
  expect(check({ Code: "ab" }).faults.Code).toMatch(/form/);
  expect(check({ Code: "ABCD" }).faults.Code).toBe("At most 3 characters.");
  expect(check({ Times: "9:00 AM\n\n5:30 PM", Wait: "1:30", Count: "9" })).toEqual({
    value: { Count: 9, Wait: "01:30:00", Times: ["09:00", "17:30"] },
    faults: {},
  });
});

test("durations, times and names", () => {
  expect(durationIn("72:00")).toBe("72:00:00");
  expect(durationIn("0:75")).toBeUndefined();
  expect(timeIn("5:30 pm")).toBe("17:30");
  expect(timeIn("")).toBeUndefined();
  expect(inWords("NoTextConsent")).toBe("No text consent");
});
