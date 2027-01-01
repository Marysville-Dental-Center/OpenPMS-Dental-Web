// SPDX-License-Identifier: AGPL-3.0-or-later
// What becomes of what was typed: saved at once, one save after the other, and never lost or written over.
import { expect, test, vi } from "vitest";
import { ApiError } from "../../api/client";
import type { Saved } from "../../app/saving";
import { numberAt, type Reading } from "./chart";
import { clicked, usualOptions } from "./entering";
import type { Exam } from "./exams";
import { exam, reading } from "./invented";
import { acted } from "./keys";
import { type Cell, cellOf } from "./places";
import { Keeper, type Sends } from "./saving";

const fault = (status: number, code: string) => ({
  ok: false as const,
  error: new ApiError({ type: "", title: code, status, code }, null),
});
const lost = { ok: false as const, error: new TypeError("Failed to fetch") };

/** A server with one patient's exams. `next` are answers that come instead of doing it; `hold` keeps the answers back. */
function server(exams: Exam[]) {
  const sent: { what: string; num: number; etag: string; body?: unknown }[] = [];
  const next: ({ ok: false; error: unknown } | "lostButDone")[] = [];
  let held: (() => void)[] | null = null;
  let version = 1;
  const store = (num: number, change: Partial<Exam>): Exam => {
    const at = exams.findIndex((one) => one.PerioExamNum === num);
    version += 1;
    const before = exams[at] ?? exam(num, "2026-12-31");
    const now = { ...before, ...change, ETag: `"${num}.${version}"` };
    now.DateTMeasureEdit = `2026-12-31T10:00:${String(version).padStart(2, "0")}-08:00`;
    if (at < 0) exams.push(now);
    else exams[at] = now;
    return now;
  };
  const merged = (old: readonly Reading[], fresh: readonly Reading[]) => [
    ...old.filter(
      (one) => !fresh.some((two) => two.SequenceType === one.SequenceType && two.IntTooth === one.IntTooth),
    ),
    ...fresh,
  ];
  async function answer<T>(
    what: string,
    num: number,
    etag: string,
    body: unknown,
    work: () => Exam | null,
  ): Promise<T> {
    sent.push({ what, num, etag, body });
    if (held) await new Promise<void>((go) => held?.push(go));
    const instead = next.shift();
    if (instead && instead !== "lostButDone") return instead as T;
    const own = exams.find((one) => one.PerioExamNum === num);
    if (what !== "exam" && !own) return fault(404, "not_found") as T;
    if (what !== "exam" && own?.ETag !== etag) return fault(412, "precondition_failed") as T;
    const data = work();
    return (instead ? lost : { ok: true, data, etag: data?.ETag ?? null }) as T;
  }
  const sends: Sends = {
    readings: (num, etag, readings) =>
      answer("readings", num, etag, readings, () =>
        store(num, { Measures: merged(exams.find((one) => one.PerioExamNum === num)?.Measures ?? [], readings) }),
      ),
    exam: (body) =>
      answer<Saved<"createPerioExam">>("exam", 99, "", body, () =>
        store(99, { ...(body as object), Measures: body.Measures ?? [], SkippedTeeth: body.SkippedTeeth ?? [] }),
      ),
    skips: (num, etag, teeth) => answer("skips", num, etag, teeth, () => store(num, { SkippedTeeth: teeth })),
    described: (num, etag, changes) => answer("described", num, etag, changes, () => store(num, changes)),
    deleted: (num, etag) =>
      answer("deleted", num, etag, null, () => {
        exams.splice(0, exams.length, ...exams.filter((one) => one.PerioExamNum !== num));
        return null;
      }),
    read: vi.fn(),
  };
  return {
    exams,
    sent,
    next,
    sends,
    store,
    hold: () => {
      held = [];
    },
    release: () => {
      const all = held ?? [];
      held = null;
      for (const go of all) go();
    },
  };
}
const settle = () => new Promise((go) => setTimeout(go));

function open(exams: Exam[], { autosave = true, mayEdit = true } = {}) {
  const api = server(exams);
  const keeper = new Keeper(
    api.sends,
    () => mayEdit,
    usualOptions,
    autosave,
    () => 1000,
  );
  keeper.take([...api.exams]);
  const type = (...digits: number[]) => {
    for (const digit of digits) keeper.do((now) => acted(now, { do: "number", key: { digit } }));
  };
  return { ...api, keeper, type };
}
const whats = (sent: readonly { what: string }[]) => sent.map(({ what }) => what);
const probing = (one: Exam | undefined, tooth: number) =>
  one?.Measures.find((reading) => reading.SequenceType === "Probing" && reading.IntTooth === tooth);

test("the last exam opens, and a patient without exams has none", () => {
  expect(open([exam(1, "2025-06-03"), exam(2, "2026-12-31")]).keeper.now.exam?.PerioExamNum).toBe(2);
  expect(open([]).keeper.now).toMatchObject({ exam: null, entering: null });
});

test("each number is saved, what is typed meanwhile goes together in the next save, with the new version", async () => {
  const { keeper, type, sent, exams, hold, release } = open([exam(1, "2026-12-31")]);
  hold();
  type(3);
  await settle();
  type(2, 4, 5);
  expect(keeper.now.isSaving).toBe(true);
  expect(sent).toHaveLength(1);
  release();
  await settle();
  expect(sent).toHaveLength(2);
  expect(sent[0]?.etag).toBe('"1.1"');
  expect(sent[1]?.etag).toBe('"1.2"');
  const second = (sent[1]?.body ?? []) as Reading[];
  expect(second.map((one) => `${one.SequenceType} ${one.IntTooth}`)).toEqual([
    "Probing 1",
    "BleedSupPlaqCalc 1",
    "Probing 2",
    "BleedSupPlaqCalc 2",
  ]);
  expect(probing(exams[0], 1)).toMatchObject({ DBvalue: 3, Bvalue: 2, MBvalue: 4 });
  expect(keeper.now).toMatchObject({ isSaving: false, savedAt: 1000, trouble: null });
  expect(keeper.isUnsaved).toBe(false);
});

test("where the practice has switched it off, it is saved when one leaves the exam", async () => {
  const { keeper, type, sent } = open([exam(1, "2025-06-03"), exam(2, "2026-12-31")], { autosave: false });
  type(3);
  await settle();
  expect(sent).toHaveLength(0);
  expect(keeper.isUnsaved).toBe(true);
  expect(await keeper.show(1)).toBe(true);
  expect(sent).toHaveLength(1);
  expect(keeper.now.exam?.PerioExamNum).toBe(1);
});

test("somebody else changed the exam: nothing of theirs is written over, all that is shown is a new exam", async () => {
  const { keeper, type, sent, exams, store } = open([
    exam(1, "2026-12-31", [reading("Probing", 8, 2, 2, 2)], { Note: "Made-up note", SkippedTeeth: [1] }),
  ]);
  store(1, { Measures: [reading("Probing", 8, 9, 9, 9)] });
  type(3);
  await settle();
  expect(whats(sent)).toEqual(["readings", "exam"]);
  expect(sent[1]?.body).toMatchObject({
    PatNum: 912,
    ExamDate: "2026-12-31",
    ProvNum: 7,
    Note: "Made-up note",
    Kind: "New",
    SkippedTeeth: [1],
  });
  expect(exams[1]?.Measures.map((one) => one.IntTooth)).toEqual([2, 8]);
  expect(probing(exams[0], 8)?.MBvalue).toBe(9);
  expect(keeper.now).toMatchObject({ isSavedAsNew: true, trouble: null, exam: { PerioExamNum: 99 } });
  // One goes on in the new one, at the same place.
  type(4);
  await settle();
  expect(sent.at(-1)).toMatchObject({ what: "readings", num: 99 });
  // A list from before it was made doesn't take it away.
  keeper.take([exam(1, "2026-12-31")]);
  expect(keeper.now.exam?.PerioExamNum).toBe(99);
});

test("a deleted exam comes back as a new one when something was typed; otherwise the last one shows", async () => {
  const typed = open([exam(1, "2026-06-15"), exam(2, "2026-12-31")]);
  typed.exams.pop();
  typed.type(3);
  await settle();
  expect(typed.keeper.now.exam?.PerioExamNum).toBe(99);
  const looked = open([exam(1, "2026-06-15"), exam(2, "2026-12-31")]);
  looked.keeper.take([exam(1, "2026-06-15")]);
  expect(looked.keeper.now.exam?.PerioExamNum).toBe(1);
});

test("a refusal keeps what was typed, and the next number or Save tries again", async () => {
  const { keeper, type, sent, next, exams } = open([exam(1, "2026-12-31")]);
  next.push(fault(502, "api_unreachable"));
  type(3);
  await settle();
  expect(keeper.now.trouble?.is).toBe("refused");
  expect(keeper.isUnsaved).toBe(true);
  next.push(fault(403, "not_granted"));
  expect(await keeper.save()).toBe(false);
  expect(await keeper.show(2)).toBe(false);
  type(2);
  await settle();
  expect(sent).toHaveLength(4);
  expect(probing(exams[0], 1)).toMatchObject({ DBvalue: 3, Bvalue: 2 });
  expect(keeper.now.trouble).toBeNull();
});

test("another save on the same record: it waits its turn, twice", async () => {
  const good = open([exam(1, "2026-12-31")]);
  good.next.push(fault(409, "record_busy"), fault(409, "record_busy"));
  good.type(3);
  await settle();
  expect([good.sent.length, good.keeper.now.trouble]).toEqual([3, null]);
  const bad = open([exam(1, "2026-12-31")]);
  bad.next.push(...Array.from({ length: 3 }, () => fault(409, "record_busy")));
  bad.type(3);
  await settle();
  expect([bad.sent.length, bad.keeper.now.trouble?.is]).toEqual([3, "refused"]);
});

test("a lost answer is never sent again by itself: the chart is read, and was it saved, it goes on", async () => {
  const { keeper, type, sent, next, sends, exams } = open([exam(1, "2026-12-31")]);
  next.push("lostButDone");
  type(3);
  await settle();
  expect(keeper.now.trouble).toEqual({ is: "doubt" });
  expect(sends.read).toHaveBeenCalledOnce();
  type(2);
  expect(await keeper.save()).toBe(false);
  expect(sent).toHaveLength(1);
  keeper.take([...exams]);
  expect(keeper.now).toMatchObject({ trouble: null, entering: { changed: ["Probing 1"] } });
  expect(await keeper.save()).toBe(true);
  expect(sent.at(-1)?.etag).toBe('"1.2"');
  expect(probing(exams[0], 1)).toMatchObject({ DBvalue: 3, Bvalue: 2 });
});

test("a lost answer and nothing saved: it says so, and only a person saves again", async () => {
  const { keeper, type, sent, next, exams } = open([exam(1, "2026-12-31")]);
  next.push(fault(504, "save_in_doubt"));
  type(3);
  await settle();
  keeper.take([...exams]);
  expect(keeper.now.trouble).toEqual({ is: "notSaved" });
  type(2);
  await settle();
  expect(sent).toHaveLength(1);
  expect(await keeper.save()).toBe(true);
  expect(probing(exams[0], 1)).toMatchObject({ DBvalue: 3, Bvalue: 2 });
});

test("a new exam whose answer was lost is found by its readings, and not made twice", async () => {
  const { keeper, type, sent, next, exams, store } = open([exam(1, "2026-12-31")]);
  store(1, {});
  next.push(fault(412, "precondition_failed"), "lostButDone");
  type(3);
  await settle();
  expect(keeper.now.trouble).toEqual({ is: "doubt" });
  keeper.take([...exams]);
  expect(keeper.now).toMatchObject({ trouble: null, isSavedAsNew: true, exam: { PerioExamNum: 99 } });
  expect(whats(sent)).toEqual(["readings", "exam"]);
  expect(keeper.isUnsaved).toBe(false);
});

test("a new exam that may still come is sent again as it was, and what was typed since goes after it", async () => {
  const { keeper, type, sent, next, exams, store } = open([exam(1, "2026-12-31")]);
  store(1, { Note: "theirs" });
  next.push(fault(412, "precondition_failed"), fault(409, "idempotency_in_progress"));
  type(3);
  await settle();
  expect(keeper.now.trouble).toEqual({ is: "doubt" });
  keeper.take([...exams]);
  expect(keeper.now.trouble).toEqual({ is: "notSaved" });
  type(2);
  expect(await keeper.save()).toBe(true);
  const made = sent.filter((one) => one.what === "exam").map((one) => one.body);
  expect(made).toHaveLength(2);
  expect(made[1]).toEqual(made[0]);
  expect(sent.at(-1)).toMatchObject({ what: "readings", num: 99 });
  expect(probing(exams.at(-1), 1)).toMatchObject({ DBvalue: 3, Bvalue: 2 });
});

test("after a fault of the server a new exam may be there already: the very same goes again, and never another", async () => {
  const { keeper, type, sent, next, exams, store } = open([exam(1, "2026-12-31")]);
  store(1, { Note: "theirs" });
  next.push(fault(412, "precondition_failed"), fault(500, "internal"));
  type(3);
  await settle();
  expect(keeper.now.trouble).toEqual({ is: "doubt" });
  // Typing on sends nothing in its place.
  type(2);
  await settle();
  const made = () => sent.filter((one) => one.what === "exam").map((one) => one.body);
  expect(made()).toHaveLength(1);
  keeper.take([...exams]);
  expect(await keeper.save()).toBe(true);
  expect(made()).toHaveLength(2);
  expect(made()[1]).toEqual(made()[0]);
  expect(probing(exams.at(-1), 1)).toMatchObject({ DBvalue: 3, Bvalue: 2 });
});

test("numbers that were saved before the server had a fault are found in the chart, and make no new exam", async () => {
  const { keeper, type, sent, next, exams, store } = open([exam(1, "2026-12-31")]);
  next.push(fault(500, "internal"));
  type(3);
  await settle();
  expect(keeper.now.trouble).toEqual({ is: "doubt" });
  store(1, { Measures: (sent[0]?.body as Reading[]) ?? [] });
  keeper.take([...exams]);
  expect(keeper.now.trouble).toBeNull();
  type(2);
  await settle();
  expect(whats(sent)).toEqual(["readings", "readings"]);
  expect(keeper.now.isSavedAsNew).toBe(false);
});

test("a colleague's numbers show while nothing of one's own waits, and the cursor stays", async () => {
  const { keeper, exams, store, type, hold, release } = open([exam(1, "2026-12-31")]);
  const cell = cellOf("Probing", 8, "B") as Cell;
  keeper.do((now) => clicked(now, cell));
  store(1, { Measures: [reading("Probing", 9, 3, 3, 3)] });
  keeper.take([...exams]);
  const shown = (tooth: number) =>
    numberAt(keeper.now.entering?.chart ?? { numbers: {}, marks: {} }, cellOf("Probing", tooth, "B") as Cell);
  expect([shown(9), keeper.now.entering?.cells]).toEqual([3, [cell]]);
  // An answer that is older than one's own last save changes nothing.
  const old = [...exams];
  type(5);
  await settle();
  keeper.take(old);
  expect(shown(8)).toBe(5);
  // Nor does one that comes while something is on its way.
  hold();
  type(4);
  await settle();
  keeper.take(old);
  expect(shown(8)).toBe(5);
  release();
  await settle();
  expect(keeper.now.trouble).toBeNull();
});

/** With what the form of an exam begins that has neither a provider nor a note. */
const asNew = { ExamDate: "2026-12-31", ProvNum: null, Note: "" };

test("an answer from before one's own note, of the same second, changes nothing", async () => {
  const { keeper, exams } = open([exam(1, "2026-12-31")]);
  const old = [...exams];
  await keeper.describe(1, { Note: "Made-up note" }, asNew);
  const time = keeper.now.exam?.DateTMeasureEdit ?? null;
  keeper.take(old.map((one) => ({ ...one, DateTMeasureEdit: time })));
  expect(keeper.now.exam?.Note).toBe("Made-up note");
});

test("the exam's other saves wait for the numbers, so none of them looks like somebody else's", async () => {
  const { keeper, type, sent, exams } = open([exam(1, "2026-12-31")]);
  type(3);
  const note = keeper.describe(1, { Note: "Made-up note" }, asNew);
  type(2);
  const skip = keeper.skip([1]);
  expect([(await note)?.ok, (await skip)?.ok]).toEqual([true, true]);
  type(4);
  await settle();
  expect(whats(sent)).toEqual(["readings", "described", "skips", "readings"]);
  expect(exams).toHaveLength(1);
  expect(exams[0]).toMatchObject({ Note: "Made-up note", SkippedTeeth: [1] });
  expect(probing(exams[0], 1)).toMatchObject({ DBvalue: 3, Bvalue: 2 });
  expect(keeper.now).toMatchObject({ isSavedAsNew: false, entering: { skipped: [1] } });
});

test("a note that is saved after one has gone to another exam goes to its own", async () => {
  const { keeper, exams } = open([exam(1, "2026-06-15"), exam(2, "2026-12-31")]);
  const { opening } = keeper.now;
  await keeper.show(1);
  expect(keeper.now.opening).toBe(opening + 1);
  await keeper.describe(2, { Note: "Made-up note" }, asNew);
  expect(exams.map((one) => one.Note)).toEqual(["", "Made-up note"]);
  expect(keeper.now.exam).toMatchObject({ PerioExamNum: 1, Note: "" });
});

test("teeth can't be skipped while the numbers can't be saved", async () => {
  const { keeper, type, sent, next } = open([exam(1, "2026-12-31")]);
  next.push(fault(403, "not_granted"), fault(403, "not_granted"));
  type(3);
  await settle();
  expect(await keeper.skip([1])).toBeNull();
  expect(whats(sent)).toEqual(["readings", "readings"]);
});

test("Delete takes the exam with what was typed, and the one in its place shows", async () => {
  const { keeper, exams } = open([exam(1, "2025-06-03"), exam(2, "2025-12-12"), exam(3, "2026-12-31")], {
    autosave: false,
  });
  await keeper.show(2);
  keeper.do((now) => acted(now, { do: "number", key: { digit: 3 } }));
  expect((await keeper.delete())?.ok).toBe(true);
  expect(exams.map((one) => one.PerioExamNum)).toEqual([1, 3]);
  expect(keeper.now.exam?.PerioExamNum).toBe(3);
  expect(keeper.isUnsaved).toBe(false);
});

test("an exam one may not edit takes no numbers, and the choices go along to the next exam", async () => {
  const closed = open([exam(1, "2026-12-31")], { mayEdit: false });
  closed.type(3);
  await settle();
  expect(closed.sent).toEqual([]);
  const { keeper } = open([exam(1, "2026-06-15"), exam(2, "2026-12-31")]);
  keeper.do((now) => ({ ...now, options: { ...now.options, triplets: true } }));
  await keeper.show(1);
  expect(keeper.now.entering?.options.triplets).toBe(true);
});

test("a note and teeth that a colleague has changed are not written over, though theirs was read meanwhile", async () => {
  const { keeper, sent, exams } = open([exam(1, "2026-12-31")]);
  const theirs = exams.map((one) => ({ ...one, Note: "Theirs", SkippedTeeth: [5], ETag: '"1.9"' }));
  keeper.take(theirs);
  expect(keeper.now.exam?.Note).toBe("Theirs");
  expect(await keeper.describe(1, { Note: "Mine" }, asNew)).toMatchObject({ ok: false, error: { status: 412 } });
  expect(sent).toHaveLength(0);
  // What they changed beside mine stands in no one's way.
  const date = await keeper.describe(1, { ExamDate: "2026-12-30" }, asNew);
  expect(date?.ok === false && (date.error as { status?: number }).status).not.toBe(undefined);
});

test("teeth: the list is sent whole, so not when it was made of another one", async () => {
  const { keeper, type, sent, exams } = open([exam(1, "2026-12-31")]);
  type(3);
  const skip = keeper.skip([1]);
  keeper.take(
    exams.map((one) => ({ ...one, SkippedTeeth: [5], ETag: '"1.9"', DateTMeasureEdit: "2030-01-01T00:00:00Z" })),
  );
  await settle();
  expect(await skip).toMatchObject({ ok: false, error: { status: 412 } });
  expect(whats(sent)).toEqual(["readings"]);
});
