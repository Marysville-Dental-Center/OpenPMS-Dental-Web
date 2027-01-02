// SPDX-License-Identifier: AGPL-3.0-or-later
// What is entered of what was said, and above all what is not.
import { afterEach, expect, test, vi } from "vitest";
import { ApiError } from "../../../api/client";
import { rate } from "../../../app/dictation/sound";
import type { Saved } from "../../../app/saving";
import { chartOf, numberAt, type Reading } from "../chart";
import { clicked, typed, usualOptions, withOptions } from "../entering";
import type { Exam } from "../exams";
import { exam, reading } from "../invented";
import { type Cell, cellOf } from "../places";
import { Keeper, type Sends } from "../saving";
import type { Body } from "./onChart";
import { type Answer, type Parts, PerioVoice, replyIn, todayQuestion, words } from "./session";

const site = (Tooth: number, Surface: "DB" | "B" | "MB" | "L") => ({ Tooth, Surface, Row: "Probing" as const });
const nothing: Answer = {
  ...{ Memory: "", IsEntered: false, Actions: [], Position: null, Trust: "Known", Say: null, Reason: null, Text: null },
  ...{ IsAtEnd: false, IsPaused: false, Marks: [], SkippedTeethQuestion: null, Repeat: null },
};
/** As the API reads it: numbers go to the places from the cursor on, and none of a phrase begun before. */
function readAs({ Phrase, Cursor }: Body): Answer {
  const Memory = JSON.stringify(Phrase?.Text ?? "");
  if (!Phrase) return { ...nothing, Memory };
  if (Phrase.Text === null)
    return {
      ...nothing,
      Memory,
      Reason: "Lost",
      Text: "Did not catch that.",
      Trust: "None",
      Say: "Say the tooth and side",
    };
  if (Phrase.BegunBefore)
    return {
      ...nothing,
      Memory,
      Reason: "SpokenBeforeMove",
      Text: "Not entered: said before the position was changed.",
    };
  const surfaces = ["DB", "B", "MB"] as const;
  const Tooth = Cursor?.Tooth ?? 1;
  const Actions = [...Phrase.Text.matchAll(/\d+/g)].map(([number], at) => ({
    ...{ Kind: "Reading" as const, Site: site(Tooth, surfaces[at] ?? "DB"), Value: Number(number) },
  }));
  return { ...nothing, Memory, IsEntered: true, Actions, Position: site(Tooth + 1, "DB") };
}

const later = <T>() => {
  let done: (value: T) => void = () => {};
  let fail: (error: unknown) => void = () => {};
  const promise = new Promise<T>((yes, no) => {
    done = yes;
    fail = no;
  });
  return { promise, done, fail };
};
const settle = async () => {
  for (let at = 0; at < 40; at++) await Promise.resolve();
};

function begin({
  read = readAs,
  ...more
}: { read?: (body: Body) => Answer | Promise<Answer> } & Partial<Omit<Parts, "read">> = {}) {
  let stored: Exam = exam(2, "2026-12-31");
  const saved: Reading[][] = [];
  const ok = <T>(data: T, etag: string) => ({ ok: true, data, etag }) as never;
  const sends: Sends = {
    readings: async (_, __, readings) => {
      saved.push(readings);
      const { ETag: _e, ...rest } = stored;
      stored = { ...stored, ETag: `"${saved.length + 1}"`, Measures: readings };
      return ok(rest, stored.ETag);
    },
    exam: async () => ({ ok: false, error: new Error("not here") }) as Saved<"createPerioExam">,
    skips: async (_, __, SkippedTeeth) => ok({ ...stored, SkippedTeeth }, '"s"'),
    described: async () => ok(stored, '"d"'),
    deleted: async () => ok(undefined, ""),
    read: () => {},
  };
  const keeper = new Keeper(sends, () => true, usualOptions, true);
  keeper.take([stored]);
  let hear: (samples: Float32Array) => void = () => {};
  let lose = () => {};
  const closed = vi.fn();
  const bodies: Body[] = [];
  const texts: string[] = [];
  const tone = vi.fn();
  const hush = vi.fn();
  const voice = new PerioVoice(keeper, {
    listen: async (onSound, onLost) => {
      hear = onSound;
      lose = onLost;
      return { stop: closed };
    },
    microphoneTrouble: () => "No microphone was found.",
    transcribe: async () => texts.shift() ?? "",
    read: async (body) => {
      bodies.push(body);
      return await read(body);
    },
    transcriber: async () => "",
    skip: async (teeth) => (await keeper.skip(teeth))?.ok ?? false,
    addExam: async () => {
      keeper.added(exam(3, "2026-12-31"));
      return true;
    },
    today: () => null,
    showToday: async () => true,
    hush,
    say: async () => true,
    tone,
    seen: async () => {},
    isCovered: () => false,
    ...more,
  });
  const sound = (milliseconds: number, loud: number) => {
    const all = Float32Array.from(
      { length: (milliseconds * rate) / 1000 },
      (_, at) => (loud || 0.0005) * Math.sin(at / 11),
    );
    for (let at = 0; at < all.length; at += 128) hear(all.subarray(at, at + 128));
  };
  const cell = (tooth: number, surface: "DB" | "B" | "MB" | "L" = "DB") => cellOf("Probing", tooth, surface) as Cell;
  return {
    ...{ keeper, voice, bodies, texts, tone, hush, sound, closed, cell, saved },
    lose: () => lose(),
    /** A whole phrase, with its pause. */
    speak: async (text?: string) => {
      if (text !== undefined) texts.push(text);
      sound(300, 0);
      sound(400, 0.2);
      sound(700, 0);
      await settle();
    },
    number: (tooth: number, surface: "DB" | "B" | "MB" | "L" = "DB") => {
      const { entering } = keeper.now;
      return entering && numberAt(entering.chart, cell(tooth, surface));
    },
    theirs: (Measures: Reading[]) => keeper.take([exam(2, "2026-12-31", Measures, { ETag: '"theirs"' })]),
  };
}
const started = async (one: ReturnType<typeof begin>) => {
  void one.voice.start();
  await settle();
  // The own tone.
  one.sound(600, 0);
  expect(one.voice.shown.state).toBe("listening");
};
const live: PerioVoice[] = [];
const ready = async (more: Parameters<typeof begin>[0] = {}) => {
  const one = begin(more);
  live.push(one.voice);
  await started(one);
  return one;
};
afterEach(() => {
  for (const voice of live.splice(0)) voice.dispose();
  vi.useRealTimers();
});

test("numbers go to their places and are saved, the cursor goes on, and what was heard stays to be seen", async () => {
  const one = await ready();
  expect(one.bodies[0]).toMatchObject({ Events: [{ Kind: "Started" }], Phrase: null, Cursor: site(1, "DB") });
  await one.speak("3 2 12");
  expect([one.number(1, "DB"), one.number(1, "B"), one.number(1, "MB")]).toEqual([3, 2, 12]);
  expect(one.voice.shown).toMatchObject({ heard: "3 2 12", isEntered: true, notice: "", waiting: 0 });
  expect(one.voice.shown.written).toHaveLength(3);
  expect(one.saved.length).toBeGreaterThan(0);
  await one.speak("4 4 4");
  expect(one.number(2, "B")).toBe(4);
  // The memory of the last answer goes along, and the voice's own numbers are no event.
  expect(one.bodies.at(-1)).toMatchObject({ Memory: '"3 2 12"', Events: [] });
});

test("a phrase begun before somebody clicked another place is not entered, and it says so", async () => {
  const text = later<string>();
  const one = await ready({ transcribe: () => text.promise });
  await one.speak();
  one.keeper.do((now) => clicked(now, one.cell(14)));
  text.done("3 2 3");
  await settle();
  expect([one.number(1), one.number(14)]).toEqual([null, null]);
  const asked = one.bodies.find(({ Phrase }) => Phrase);
  expect(asked).toMatchObject({
    Events: [{ Kind: "PositionSet" }],
    Phrase: { Text: "3 2 3", BegunBefore: "Move", IsAcross: false },
  });
  expect(one.voice.shown.notice).toContain("before the position was changed");
});

test("one that was still going on at the click is told as such", async () => {
  const one = await ready();
  one.texts.push("3 2 3");
  one.sound(300, 0);
  one.sound(200, 0.2);
  one.keeper.do((now) => clicked(now, one.cell(14)));
  one.sound(300, 0.2);
  one.sound(700, 0);
  await settle();
  expect(one.bodies.find(({ Phrase }) => Phrase)?.Phrase).toMatchObject({ BegunBefore: "Move", IsAcross: true });
  expect(one.number(14)).toBeNull();
});

test("an answer that comes after a click, or after a colleague's change, is thrown away, and the phrase is one of before", async () => {
  for (const change of ["click", "colleague"] as const) {
    const first = later<Answer>();
    let asked = 0;
    const one = await ready({
      read: (body) => (body.Phrase && asked++ === 0 ? first.promise : readAs(body)),
    });
    await one.speak("3 2 3");
    const held = one.bodies.at(-1) as Body;
    if (change === "click") one.keeper.do((now) => clicked(now, one.cell(14)));
    else one.theirs([reading("Probing", 20, 5, 5, 5)]);
    first.done(readAs(held));
    await settle();
    expect([one.number(1), one.number(14)]).toEqual([null, null]);
    const again = one.bodies.filter(({ Phrase }) => Phrase);
    expect(again).toHaveLength(2);
    expect(again[1]?.Phrase?.BegunBefore).toBe("Move");
    expect(again[1]?.Events).toEqual([{ Kind: change === "click" ? "PositionSet" : "OptionChanged" }]);
    expect(again[1]?.Memory).toBe(again[0]?.Memory);
  }
});

test("after the end or a sign-out nothing is entered any more, and it says that words were lost", async () => {
  const text = later<string>();
  const one = await ready({ transcribe: () => text.promise });
  await one.speak();
  expect(one.voice.leave()).toBe(true);
  text.done("3 2 3");
  await settle();
  expect(one.number(1)).toBeNull();
  expect(one.bodies.some(({ Phrase }) => Phrase)).toBe(false);
  expect(one.voice.shown).toMatchObject({ state: "off", end: words.lastLost });
  expect(one.closed).toHaveBeenCalled();
});

test("what somebody types or changes by hand is told, a typed number with whether it left the side", async () => {
  const one = await ready();
  const last = () => one.bodies.at(-1)?.Events;
  one.keeper.do((now) => typed(now, { digit: 3 }));
  await settle();
  expect(last()).toEqual([{ Kind: "ValueTyped", IsOnAnotherSide: false }]);
  one.keeper.do((now) => typed(typed(now, { digit: 3 }), { digit: 2 }));
  await settle();
  expect(last()).toEqual([{ Kind: "ValueTyped", IsOnAnotherSide: true }]);
  one.keeper.do((now) => withOptions(now, { triplets: true }));
  await settle();
  expect(last()).toEqual([{ Kind: "OptionChanged" }]);
  expect(one.bodies.at(-1)?.IsTriplets).toBe(true);
});

test("the chart can't do what the answer says: it stops, and the next start begins without trust", async () => {
  const one = await ready({
    read: (body) =>
      body.Phrase
        ? {
            ...nothing,
            IsEntered: true,
            Actions: [{ Kind: "Reading", Site: { Tooth: 3, Surface: "L", Row: "MGJ" }, Value: 3 }],
          }
        : readAs(body),
  });
  await one.speak("3");
  expect(one.voice.shown).toMatchObject({ state: "off", end: words.disagree });
  void one.voice.start();
  await settle();
  expect(one.bodies.at(-1)?.Events).toEqual([{ Kind: "PositionLost", IsSkipPossible: false }, { Kind: "Started" }]);
});

test("a phrase that isn't caught is told as lost, and after three it stops", async () => {
  const late = () =>
    Promise.reject(new ApiError({ type: "", title: "Late", status: 503, code: "phrase_timeout" }, null));
  const one = await ready({ transcribe: late });
  await one.speak();
  expect(one.voice.shown).toMatchObject({ say: "Say the tooth and side", notice: "Did not catch that." });
  await one.speak();
  await one.speak();
  expect(one.voice.shown).toMatchObject({ state: "off", end: `${words.notCaught} ${words.lastLost}` });
});

test("the transcription computer is away: it says so before anybody speaks, and no microphone opens", async () => {
  const one = begin({ transcriber: async () => words.offline });
  await one.voice.start();
  expect(one.voice.shown).toMatchObject({ state: "off", end: words.offline });
  const away = () =>
    Promise.reject(new ApiError({ type: "", title: "Away", status: 503, code: "transcriber_offline" }, null));
  const other = await ready({ transcribe: away });
  await other.speak();
  expect(other.voice.shown.end).toContain(words.offline);
});

test("a server that can't read phrases yet is said before anybody speaks", async () => {
  const unknown = () =>
    Promise.reject(new ApiError({ type: "", title: "", status: 404, code: "operation_not_allowed" }, null));
  const one = begin({ read: unknown });
  await one.voice.start();
  expect(one.voice.shown).toMatchObject({ state: "off", end: words.notServed });
  expect(one.tone).not.toHaveBeenCalled();
});

test("Undo is the word, after what was said before it; a click meanwhile drops the button", async () => {
  const text = later<string>();
  const one = await ready({ transcribe: () => text.promise });
  await one.speak();
  one.voice.press("undo");
  text.done("3 2 3");
  await settle();
  expect(one.bodies.flatMap(({ Phrase }) => (Phrase ? [Phrase.Text] : []))).toEqual(["3 2 3", "undo"]);
  // Pressed while somebody speaks, it still comes after that phrase.
  one.sound(300, 0);
  one.sound(200, 0.2);
  one.voice.press("back");
  one.sound(700, 0);
  await settle();
  expect(one.bodies.flatMap(({ Phrase }) => (Phrase ? [Phrase.Text] : [])).slice(2)).toEqual(["3 2 3", "back"]);
  one.sound(200, 0.2);
  one.voice.press("undo");
  one.keeper.do((now) => clicked(now, one.cell(20)));
  expect(one.voice.shown.notice).toBe(words.buttonDropped);
});

test("skipped teeth are saved at once, and Stop enters what was said before it", async () => {
  const one = await ready({
    read: (body) =>
      body.Phrase?.Text === "skip 1"
        ? { ...nothing, IsEntered: true, Actions: [{ Kind: "Skip", Tooth: 1, IsOn: true }], Position: site(2, "DB") }
        : readAs(body),
  });
  await one.speak("skip 1");
  expect(one.keeper.now.entering?.skipped).toEqual([1]);
  expect(one.keeper.now.entering?.cells).toEqual([one.cell(2)]);
  one.texts.push("5 5 5");
  one.sound(300, 0);
  one.sound(400, 0.2);
  one.voice.stop();
  await settle();
  expect(one.number(2, "B")).toBe(5);
  expect(one.bodies.at(-1)?.Events).toEqual([{ Kind: "Stopped" }]);
  // Neither is an event of somebody's hand.
  expect(one.bodies.flatMap(({ Events = [] }) => Events.map(({ Kind }) => Kind))).toEqual(["Started", "Stopped"]);
  expect(one.voice.shown).toMatchObject({ state: "off", end: "" });
  expect(one.tone.mock.calls.flat()).toEqual(["started", "ended"]);
});

test("marks stay until their reading is another one or somebody has looked; a new exam takes them away", async () => {
  const high = (body: Body): Answer => ({
    ...readAs(body),
    ...(body.Phrase && { Marks: [{ Kind: "High", Sites: [site(1, "MB")] }] }),
  });
  const one = await ready({
    read: (body) =>
      body.Phrase?.Text === "add exam"
        ? { ...nothing, IsEntered: true, Actions: [{ Kind: "Command", Command: "CreateExam" }] }
        : high(body),
  });
  await one.speak("3 2 12");
  expect(one.voice.shown.marks).toHaveLength(1);
  await one.speak("add exam");
  expect(one.voice.shown.marks).toHaveLength(0);
  expect(one.bodies.at(-1)).toMatchObject({ PerioExamNum: 3, Events: [{ Kind: "ExamChanged", IsNew: true }] });
  expect(chartOf(one.keeper.now.exam?.Measures ?? [])).toEqual(chartOf([]));
});

/** The API, which has no place any more once a new exam was said. */
const withNewExam = (body: Body): Answer =>
  /^(new perio|copy previous) exam$/.test(body.Phrase?.Text ?? "")
    ? {
        ...nothing,
        ...{ Memory: "forgotten", IsEntered: true, Say: "Say the tooth and side", Trust: "None" },
        Actions: [
          { Kind: "Command", Command: body.Phrase?.Text?.startsWith("new") ? "CreateExam" : "CopyPreviousExam" },
        ],
      }
    : readAs(body);
const asked = async (more: Parameters<typeof begin>[0] = {}) => {
  const addExam = vi.fn(async (_isCopy: boolean) => true);
  const showToday = vi.fn(async () => true);
  const say = vi.fn(async () => true);
  const today = () => ({ isEmpty: false, numbers: 84 });
  const one = await ready({ read: withNewExam, addExam, showToday, say, today, ...more });
  await one.speak("3 2 3");
  await one.speak("new perio exam");
  return { ...one, addExam, showToday, say };
};
const question = "There is an exam of today with 84 numbers. Go on with it, or begin a new one?";

test("a new exam beside one of today with numbers is asked about, aloud and in writing, and numbers go nowhere until then", async () => {
  const one = await asked();
  expect(one.voice.shown).toMatchObject({ question, state: "listening", say: null });
  expect(one.say).toHaveBeenCalledWith(question);
  expect(one.addExam).not.toHaveBeenCalled();
  const reads = one.bodies.length;
  await one.speak("4 4 4");
  expect(one.voice.shown).toMatchObject({ question, heard: "4 4 4", isEntered: false, notice: words.answerFirst });
  expect(one.number(2)).toBeNull();
  // Nor does a yes, or the same said once more, begin one.
  for (const text of ["yes", "no", "new perio exam"]) await one.speak(text);
  expect(one.voice.shown.question).toBe(question);
  one.voice.press("repeat");
  await settle();
  expect(one.say).toHaveBeenCalledTimes(2);
  // Nothing of it went to be read.
  expect(one.bodies).toHaveLength(reads);
  await one.speak("Go on.");
  expect(one.voice.shown.question).toBeNull();
  expect([one.addExam.mock.calls.length, one.showToday.mock.calls.length]).toEqual([0, 1]);
  // Who spoke may believe that the numbers are in the chart: so the place is said first.
  expect(one.bodies.at(-1)).toMatchObject({
    Memory: '"3 2 3"',
    Events: [{ Kind: "PositionLost", IsSkipPossible: true }],
  });
});

test("answered at once it goes on where it was; with the other answer there is a new one", async () => {
  const one = await asked();
  one.voice.reply("goOn");
  await settle();
  expect(one.hush).toHaveBeenCalled();
  expect(one.voice.shown).toMatchObject({ question: null, say: null, notice: "" });
  await one.speak("5 5 5");
  expect(one.bodies.at(-1)).toMatchObject({ Memory: '"3 2 3"', Events: [] });
  expect(one.number(2)).toBe(5);
  await one.speak("new perio exam");
  await one.speak("New one.");
  expect(one.addExam).toHaveBeenCalledWith(false);
  expect(one.voice.shown.question).toBeNull();
  // A second press finds no question.
  one.voice.reply("new");
  await settle();
  expect(one.addExam).toHaveBeenCalledTimes(1);
});

test("what was said before the question could be heard is no answer to it", async () => {
  const said = later<boolean>();
  const one = await asked({ say: () => said.promise });
  expect(one.voice.shown).toMatchObject({ question, state: "speaking" });
  // The microphone is closed while the question is said.
  await one.speak("new one");
  one.texts.length = 0;
  said.done(true);
  await settle();
  expect(one.addExam).not.toHaveBeenCalled();
  expect(one.voice.shown).toMatchObject({ question, state: "listening" });
  one.voice.stop();
  await settle();
  expect(one.voice.shown).toMatchObject({ question: null, state: "off" });
  expect(one.addExam).not.toHaveBeenCalled();
});

test("an empty exam of today is enough, and it says so; without one there is no question", async () => {
  const one = await asked({ today: () => ({ isEmpty: true, numbers: 0 }) });
  expect(one.voice.shown).toMatchObject({ question: null, notice: words.stillEmpty, say: null });
  expect([one.addExam.mock.calls.length, one.showToday.mock.calls.length]).toEqual([0, 1]);
  const other = await asked({ today: () => null });
  expect(other.addExam).toHaveBeenCalledWith(false);
});

test("a copy of the last exam is asked about by the same words, beside an empty exam of today too", async () => {
  const one = await asked();
  one.voice.reply("goOn");
  await settle();
  await one.speak("copy previous exam");
  const copy = "Go on with it, or copy the last exam into a new one?";
  expect(one.voice.shown.question).toBe(`There is an exam of today with 84 numbers. ${copy}`);
  await one.speak("go on");
  expect(one.voice.shown.question).toBeNull();
  expect(one.addExam).not.toHaveBeenCalled();
  await one.speak("copy previous exam");
  await one.speak("new one");
  expect(one.addExam.mock.calls).toEqual([[true]]);
  const empty = await ready({ read: withNewExam, today: () => ({ isEmpty: true, numbers: 0 }) });
  await empty.speak("copy previous exam");
  expect(empty.voice.shown.question).toBe(`There is an exam of today, still empty. ${copy}`);
  const addExam = vi.fn(async (_isCopy: boolean) => true);
  const none = await ready({ read: withNewExam, addExam });
  await none.speak("copy previous exam");
  expect(none.voice.shown.question).toBeNull();
  expect(addExam.mock.calls).toEqual([[true]]);
});

test("no exam is added: what was said for it meanwhile doesn't go into the one that is there", async () => {
  // Asked first or not: a refusal and an answer that was lost are both no exam.
  for (const isAsked of [false, true]) {
    const added = later<boolean>();
    const one = await ready({
      read: withNewExam,
      addExam: () => added.promise,
      today: () => (isAsked ? { isEmpty: false, numbers: 84 } : null),
    });
    await one.speak("new perio exam");
    if (isAsked) await one.speak("new one");
    await one.speak("3 2 3");
    if (isAsked) added.fail(new Error("no answer"));
    else added.done(false);
    await settle();
    expect(one.saved).toHaveLength(0);
    expect(one.number(1)).toBeNull();
    expect(one.voice.shown).toMatchObject({ heard: "3 2 3", isEntered: false, notice: words.notAdded });
    const said = one.bodies.find(({ Phrase }) => Phrase?.Text === "3 2 3");
    expect(said?.Phrase?.BegunBefore).toBe("Move");
    expect(one.bodies.flatMap(({ Events = [] }) => Events)).toContainEqual({
      Kind: "PositionLost",
      IsSkipPossible: false,
    });
  }
});

test("today's exam can't be shown: what is said for it doesn't go into the one that shows", async () => {
  const shown = later<boolean>();
  const one = await asked({ showToday: () => shown.promise });
  one.voice.reply("goOn");
  await settle();
  await one.speak("4 4 4");
  shown.done(false);
  await settle();
  expect(one.number(2)).toBeNull();
  expect(one.bodies.at(-1)?.Phrase).toMatchObject({ Text: "4 4 4", BegunBefore: "Move" });
});

test("only whole replies count", () => {
  expect(["Go on.", "go on with today's", "Continue"].map(replyIn)).toEqual(["goOn", "goOn", "goOn"]);
  expect(["New one!", "begin a new one"].map(replyIn)).toEqual(["new", "new"]);
  for (const text of ["", "yes", "no", "two one", "go", "new perio exam", "go on 3 2 3"])
    expect(replyIn(text)).toBeNull();
  expect(todayQuestion({ isEmpty: false, numbers: 1 })).toContain("with 1 number.");
  expect(todayQuestion({ isEmpty: false, numbers: 0 })).toContain("with marks.");
});

test("the microphone is pulled out in the middle of a phrase: that one is lost, the one before is entered", async () => {
  const text = later<string>();
  const one = await ready({ transcribe: () => text.promise });
  await one.speak();
  one.sound(200, 0.2);
  one.lose();
  text.done("3 2 3");
  await settle();
  expect(one.number(1)).toBe(3);
  expect(one.bodies.at(-1)?.Events).toEqual([{ Kind: "PositionLost", IsSkipPossible: true }, { Kind: "Stopped" }]);
  expect(one.voice.shown.end).toContain(words.disconnected);
});
