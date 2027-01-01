// SPDX-License-Identifier: AGPL-3.0-or-later
// A commlog that saves itself, against an API that answers, refuses, or says nothing.
import { beforeEach, expect, test } from "vitest";
import { ApiError } from "../../api/client";
import { nowIn } from "../../app/clock";
import type { Draft } from "./draft";
import { Entry, type Wire } from "./entry";

const zone = (at: number | string) => nowIn("America/Los_Angeles", typeof at === "string" ? Date.parse(at) : at);
const draft: Draft = { day: "2027-01-12", minutes: 545, type: 2, mode: "Phone", way: "Received", note: "One" };
const write = (note: string): Draft => ({ ...draft, note });
const refused = (status: number, code: string) => new ApiError({ type: "", title: "", status, code }, null);
const lost = new TypeError("Failed to fetch");

/** What the next requests get in place of an answer. `arrives`: it was done all the same. */
let trouble: { error: unknown; arrives?: boolean }[];
let asked: [string, Record<string, unknown>][];
let table: Map<number, Record<string, unknown>>;
let version: number;

/** The API: creating the same again, because no answer came, makes one entry. */
const wire: Wire = {
  create: async (body) => {
    asked.push(["create", body]);
    const fault = trouble.shift();
    if (fault && !fault.arrives) return { ok: false, error: fault.error };
    const { Autosave: _, Drawn: drawn, ...row } = body;
    if (!table.has(7)) {
      version += 1;
      table.set(7, { ...row, CommlogNum: 7, Signature: drawn ? "x" : "", version });
    }
    return fault
      ? { ok: false, error: fault.error }
      : { ok: true, data: table.get(7) ?? {}, etag: String(table.get(7)?.version) };
  },
  update: async (number, body, etag) => {
    asked.push(["update", body]);
    const fault = trouble.shift();
    if (fault && !fault.arrives) return { ok: false, error: fault.error };
    const row = table.get(number);
    if (!row) return { ok: false, error: refused(404, "not_found") };
    if (etag !== String(row.version)) return { ok: false, error: refused(412, "precondition_failed") };
    version += 1;
    const { OfNewEntry: _, Drawn: drawn, ...fields } = body;
    table.set(number, { ...row, ...fields, ...(drawn && { Signature: "x" }), version });
    return fault
      ? { ok: false, error: fault.error }
      : { ok: true, data: table.get(number) ?? {}, etag: String(version) };
  },
  remove: async (number, reason) => {
    asked.push(["remove", { reason }]);
    const fault = trouble.shift();
    if (fault) return { ok: false, error: fault.error };
    table.delete(number);
    return { ok: true, data: undefined as never, etag: null };
  },
  read: async (number) => {
    const row = table.get(number);
    if (!row) throw refused(404, "not_found");
    return { commlog: row, etag: String(row.version) };
  },
};
const newOne = () => new Entry(wire, zone, { PatNum: 912 });
const notes = () => [...table.values()].map(({ Note }) => Note);

beforeEach(() => {
  trouble = [];
  asked = [];
  table = new Map();
  version = 0;
});

test("it is entered once, then changed, and Save says so even when nothing is new", async () => {
  const entry = newOne();
  await entry.save(write("One"), "Autosave");
  await entry.save(write("One"), "Autosave");
  await entry.save(write("One two"), "Autosave");
  expect(await entry.save(write("One two"), "Save")).toEqual({ ok: true });
  expect(asked.map(([what, body]) => [what, body.Autosave ?? body.OfNewEntry, body.Note])).toEqual([
    ["create", true, "One"],
    ["update", "Autosave", "One two"],
    ["update", "Save", "One two"],
  ]);
  expect(notes()).toEqual(["One two"]);
});

test("without saving itself Save enters it at once, with the signature", async () => {
  const Strokes = [[[1, 2]]];
  await newOne().save(draft, "Save", { drawn: { Strokes } });
  expect(asked).toHaveLength(1);
  expect(asked[0]?.[1]).toMatchObject({ Drawn: { Strokes } });
  expect(asked[0]?.[1]).not.toHaveProperty("Autosave");
});

test("after an answer that was lost the same goes again, and then what was written since", async () => {
  for (const arrives of [true, false]) {
    table.clear();
    asked = [];
    trouble = [{ error: lost, arrives }];
    const entry = newOne();
    expect((await entry.save(write("One"), "Autosave")).ok).toBe(false);
    expect(await entry.save(write("One two"), "Save")).toEqual({ ok: true });
    expect(asked.map(([what, { Note }]) => [what, Note])).toEqual([
      ["create", "One"],
      ["create", "One"],
      ["update", "One two"],
    ]);
    expect(notes()).toEqual(["One two"]);
  }
});

test("Save pressed again after a lost answer enters nothing twice", async () => {
  trouble = [{ error: lost, arrives: true }];
  const entry = newOne();
  await entry.save(draft, "Save");
  expect(await entry.save(draft, "Save")).toEqual({ ok: true });
  expect(asked.map(([what]) => what)).toEqual(["create", "create"]);
  expect(table.size).toBe(1);
});

test("a change whose answer was lost counts as saved when it is there", async () => {
  const entry = newOne();
  await entry.save(write("One"), "Autosave");
  trouble = [{ error: lost, arrives: true }];
  await entry.save(write("Two"), "Autosave");
  expect(await entry.save(write("Two"), "Save")).toEqual({ ok: true });
});

test("closed without Save it is deleted, also when one save is still on its way", async () => {
  const entry = newOne();
  void entry.save(write("One"), "Autosave");
  expect(await entry.discard()).toEqual({ ok: true });
  expect(asked.at(-1)).toEqual(["remove", { reason: "AutosaveDiscarded" }]);
  expect(table.size).toBe(0);
  asked = [];
  await entry.discard();
  expect(asked).toEqual([]);
});

test("what was saved by itself and got no answer goes once more by itself, as the very same, and then what was written since", async () => {
  for (const error of [lost, refused(504, "save_in_doubt"), refused(500, "internal")]) {
    for (const arrives of [true, false]) {
      table.clear();
      asked = [];
      trouble = [{ error, arrives }];
      const entry = newOne();
      const first = entry.save(write("One"), "Autosave");
      const waiting = entry.save(write("One two"), "Autosave");
      expect(await first).toEqual({ ok: false, error, goesAgain: true });
      expect(await waiting).toEqual({ ok: true });
      expect(asked[1]).toEqual(asked[0]);
      expect(asked.slice(2).map(([what, { Note, OfNewEntry }]) => [what, Note, OfNewEntry])).toEqual([
        ["update", "One two", "Autosave"],
      ]);
      expect(notes()).toEqual(["One two"]);
    }
  }
});

test("no answer to that one either: nothing goes by itself any more, until a person sends it again", async () => {
  const error = refused(504, "save_in_doubt");
  trouble = [{ error, arrives: true }, { error }];
  const entry = newOne();
  await entry.save(write("One"), "Autosave");
  expect(await entry.save(write("One two"), "Autosave")).toEqual({ ok: false, error, isOpen: true });
  expect(await entry.save(write("One two"), "Autosave")).toEqual({ ok: false, error, isOpen: true });
  expect(asked).toHaveLength(2);
  expect(entry.openAs).toBe("Autosave");
  // Retry: the same, then what was written since, and then by itself again, with a repeat of its own.
  expect(await entry.save(write("One two"), "Autosave", {}, true)).toEqual({ ok: true });
  expect(asked[1]).toEqual(asked[0]);
  expect(asked[2]).toEqual(asked[0]);
  trouble = [{ error }];
  expect(await entry.save(write("Three"), "Autosave")).toEqual({ ok: false, error, goesAgain: true });
  expect(await entry.save(write("Three"), "Autosave")).toEqual({ ok: true });
  expect(notes()).toEqual(["Three"]);
});

test("a change without an answer goes again as the very same too", async () => {
  const entry = newOne();
  await entry.save(write("One"), "Autosave");
  trouble = [{ error: lost }, { error: lost }, { error: lost }];
  await entry.save(write("Two"), "Autosave");
  expect(await entry.save(write("Three"), "Autosave")).toMatchObject({ isOpen: true });
  expect(asked).toHaveLength(3);
  // A person sends it, and no answer again: it still waits for a person.
  expect(await entry.save(write("Three"), "Autosave", {}, true)).toMatchObject({ isOpen: true });
  await entry.save(write("Three"), "Autosave");
  expect(asked).toHaveLength(4);
  expect(await entry.save(null, "Autosave", {}, true)).toEqual({ ok: true });
  expect(asked.slice(1).map(([, { Note }]) => Note)).toEqual(["Two", "Two", "Two", "Two"]);
  expect(entry.openAs).toBeNull();
  await entry.save(write("Three"), "Save");
  expect(notes()).toEqual(["Three"]);
});

test("what a person pressed never goes again by itself", async () => {
  trouble = [{ error: lost, arrives: true }];
  const entry = newOne();
  expect(await entry.save(write("One"), "Save")).toEqual({ ok: false, error: lost, isOpen: true });
  expect(await entry.save(write("One two"), "Autosave")).toEqual({ ok: false, error: lost, isOpen: true });
  expect(await entry.discard()).toEqual({ ok: false, error: lost, isOpen: true });
  expect(asked).toHaveLength(1);
});

test("a refusal doesn't stop it", async () => {
  trouble = [{ error: refused(422, "invalid") }];
  const entry = newOne();
  expect(await entry.save(write("One"), "Autosave")).not.toHaveProperty("isOpen");
  expect(await entry.save(write("One"), "Autosave")).toEqual({ ok: true });
});

test("without a way to the server nothing was done, so it goes on by itself", async () => {
  const entry = new Entry(wire, zone, { PatNum: 1 });
  trouble = [{ error: refused(502, "api_unreachable") }];
  const first = await entry.save(write("One"), "Autosave");
  expect(first).toMatchObject({ ok: false });
  expect(first).not.toHaveProperty("isOpen");
  expect(await entry.save(write("One, two"), "Autosave")).toEqual({ ok: true });
  expect(asked.map(([what]) => what)).toEqual(["create", "create"]);
  expect(table.get(7)).toMatchObject({ Note: "One, two" });
});

test("closed while an answer is missing: the entry goes once more, and what is there then is deleted", async () => {
  for (const arrives of [true, false]) {
    asked = [];
    trouble = [{ error: lost, arrives }];
    const entry = newOne();
    await entry.save(write("One"), "Autosave");
    expect(await entry.discard()).toEqual({ ok: true });
    expect(asked.map(([what]) => what)).toEqual(["create", "create", "remove"]);
    expect(asked[1]).toEqual(asked[0]);
    expect(table.size).toBe(0);
  }
});

test("closed while the answer to a change is missing: the entry is known, and deleted", async () => {
  const entry = newOne();
  await entry.save(write("One"), "Autosave");
  trouble = [{ error: lost, arrives: true }];
  await entry.save(write("Two"), "Autosave");
  expect(await entry.discard()).toEqual({ ok: true });
  expect(asked.map(([what]) => what)).toEqual(["create", "update", "remove"]);
  expect(table.size).toBe(0);
});

test("closed after the second loss, or with a second loss: nothing more is sent, and one is told", async () => {
  trouble = [{ error: lost, arrives: true }, { error: lost }];
  const waiting = newOne();
  await waiting.save(write("One"), "Autosave");
  await waiting.save(write("One"), "Autosave");
  expect(await waiting.discard()).toEqual({ ok: false, error: lost, isOpen: true });
  expect(asked).toHaveLength(2);
  trouble = [{ error: lost, arrives: true }, { error: lost }];
  const closed = newOne();
  await closed.save(write("One"), "Autosave");
  expect(await closed.discard()).toEqual({ ok: false, error: lost, isOpen: true });
  expect(asked).toHaveLength(4);
});

test("another signature than the one that got no answer goes after it", async () => {
  trouble = [{ error: lost, arrives: true }];
  const entry = newOne();
  await entry.save(draft, "Save", { drawn: { Strokes: [[[1, 2]]] } });
  const Strokes = [[[3, 4]]];
  expect(await entry.save(draft, "Save", { drawn: { Strokes } })).toEqual({ ok: true });
  expect(asked.at(-1)).toEqual(["update", { Drawn: { Strokes }, OfNewEntry: "Save" }]);
});

test("what was saved by Save, or was there before, is never taken back", async () => {
  const entry = newOne();
  void entry.save(draft, "Save");
  await entry.discard();
  expect(table.size).toBe(1);
  const before = new Entry(wire, zone, await wire.read(7));
  await before.save(write("Two"), "Save");
  await before.discard();
  expect(notes()).toEqual(["Two"]);
  expect(asked.at(-1)?.[1]).toEqual({ Note: "Two" });
});

test("nothing typed that was refused is taken for saved", async () => {
  const entry = newOne();
  trouble = [{ error: refused(422, "card_number") }];
  expect((await entry.save(draft, "Save")).ok).toBe(false);
  expect(entry.saved).toBeNull();
  await entry.discard();
  expect(asked.map(([what]) => what)).toEqual(["create"]);
});

test("open for longer than a day it is changed and deleted like any other", async () => {
  const entry = newOne();
  await entry.save(write("One"), "Autosave");
  trouble = [{ error: refused(403, "not_new") }];
  expect(await entry.save(write("Two"), "Autosave")).toEqual({ ok: true });
  expect(asked.at(-1)?.[1]).toEqual({ Note: "Two" });
  trouble = [{ error: refused(403, "not_new") }];
  await entry.discard();
  expect(asked.at(-1)).toEqual(["remove", { reason: "Deleted" }]);
});

test("somebody else's change is told, and the next save goes over it", async () => {
  table.set(7, {
    CommlogNum: 7,
    PatNum: 912,
    CommDateTime: "2027-01-12T17:05:00Z",
    CommType: 2,
    Note: "One",
    version: 1,
  });
  table.set(7, { ...table.get(7), Mode_: "Phone", SentOrReceived: "Received" });
  const entry = new Entry(wire, zone, await wire.read(7));
  table.set(7, { ...table.get(7), Note: "Theirs", version: 2 });
  version = 2;
  const outcome = await entry.save(write("Mine"), "Save");
  expect(outcome).toMatchObject({ ok: false, theirs: { note: "Theirs" } });
  expect(notes()).toEqual(["Theirs"]);
  await entry.save(write("Mine"), "Save");
  expect(notes()).toEqual(["Mine"]);
  const asked = entry.toDelete(write("Mine"));
  // While the question stands a colleague writes more in it: that isn't deleted with it.
  table.set(7, { ...table.get(7), Note: "Mine, and theirs", version: 9 });
  expect(await entry.remove(asked)).toMatchObject({ ok: false, error: { status: 412 } });
  expect(notes()).toEqual(["Mine, and theirs"]);
  entry.takes(await wire.read(7));
  const again = entry.toDelete(write("Mine, and theirs"));
  expect(await entry.remove(again)).toEqual({ ok: true });
  expect(await entry.remove(again)).toEqual({ ok: true });
});
