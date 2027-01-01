// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ApiError } from "../../../api/client";
import { madeUpFolder } from "./testing";
import { EACH, type Filed, NOT_DELETED, type Send, Watch } from "./watch";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const refused = (code: string, status = 409) => new ApiError({ type: "", title: "No", detail: "", status, code }, null);
const lost = () => refused("save_in_doubt", 0);

const begin = async (answer: (name: string, tries: number) => ReturnType<Send> | undefined = () => undefined) => {
  const made = madeUpFolder();
  made.put("old.jpg");
  const sent: string[] = [];
  const filed: string[] = [];
  const is = { over: false };
  const watch = new Watch(made.folder, {
    prepare: async (file) => {
      if (file.name.endsWith(".txt")) return { fault: "Only pictures." };
      const text = await file.text();
      let tries = 0;
      const send: Send = async () => {
        sent.push(`${file.name}: ${text}`);
        return (
          answer(file.name, ++tries) ?? { ok: true, data: { docNum: sent.length, place: "slot 1" } satisfies Filed }
        );
      };
      return { send };
    },
    onFiled: (_, name) => void filed.push(name),
    wordsFor: (error) => (error instanceof ApiError ? error.code : String(error)),
    isOver: () => is.over,
  });
  await watch.start();
  return { ...made, watch, sent, filed, is, left: () => watch.now().left.map(({ name }) => name) };
};
/** Time enough for a file to come, to settle, and to go. */
const pass = (ms = 3 * EACH) => vi.advanceTimersByTimeAsync(ms);

test("a new file is stored and then leaves the folder, and what lay there before stays", async () => {
  const { watch, put, files, sent, filed } = await begin();
  await pass();
  expect(sent).toEqual([]);
  put("b.jpg");
  put("a.jpg");
  await pass();
  // In the order in which they were made.
  expect(sent).toEqual(["b.jpg: b.jpg", "a.jpg: a.jpg"]);
  expect([...files.keys()]).toEqual(["old.jpg"]);
  expect(filed).toEqual(["b.jpg", "a.jpg"]);
  expect(watch.now()).toMatchObject({ before: 1, stored: 2, last: { name: "a.jpg" }, waiting: [], left: [] });
  // Under the name of one that is gone comes another one, as some cameras do it.
  put("a.jpg", "another");
  await pass();
  expect(sent.at(-1)).toBe("a.jpg: another");
});

test("a file that is still being written waits", async () => {
  const { put, sent } = await begin();
  put("big.jpg", "");
  await pass();
  for (const part of ["1", "12", "123"]) {
    put("big.jpg", part);
    await pass(900);
  }
  expect(sent).toEqual([]);
  await pass();
  expect(sent).toEqual(["big.jpg: 123"]);
});

test("nothing is deleted before the server has said that it is stored, and after a lost answer the same goes again", async () => {
  let isStored = false;
  const { watch, put, files, sent } = await begin(() =>
    isStored ? undefined : Promise.resolve({ ok: false, error: lost() }),
  );
  put("one.jpg");
  await pass();
  expect(sent.length).toBeGreaterThan(0);
  expect(files.has("one.jpg")).toBe(true);
  expect(watch.now()).toMatchObject({ ended: null, trouble: expect.stringContaining("doesn't answer") });
  isStored = true;
  await pass(30_000);
  expect(files.has("one.jpg")).toBe(false);
  expect(watch.now()).toMatchObject({ stored: 1, trouble: null });
});

test("ended while nobody knows whether it was stored, it stays, and that is said", async () => {
  const { watch, put, files } = await begin(() => Promise.resolve({ ok: false, error: lost() }));
  put("one.jpg");
  put("two.jpg");
  await pass();
  expect(watch.end("Stopped.")).toEqual([
    { name: "one.jpg", why: expect.stringContaining("may have been imported, or not") },
    { name: "two.jpg", why: "Not imported." },
  ]);
  await pass(60_000);
  expect([...files.keys()]).toEqual(["old.jpg", "one.jpg", "two.jpg"]);
  expect(watch.end("Once more.")).toEqual([]);
  expect(watch.now().ended).toBe("Stopped.");
});

test("one that was on its way when it ended leaves the folder too, once it is stored", async () => {
  let say = (_: Awaited<ReturnType<Send>>) => {};
  const { watch, put, files, left } = await begin(
    () =>
      new Promise((done) => {
        say = done;
      }),
  );
  put("one.jpg");
  await pass();
  watch.end("Stopped.");
  expect([left(), files.has("one.jpg")]).toEqual([["one.jpg"], true]);
  say({ ok: true, data: { docNum: 1, place: "" } });
  await pass();
  expect([left(), files.has("one.jpg"), watch.now().stored]).toEqual([[], false, 1]);
});

test("a clear no ends it, and the file stays", async () => {
  const { watch, put, files } = await begin(() => Promise.resolve({ ok: false, error: refused("patient_merged") }));
  put("one.jpg");
  await pass();
  expect(watch.now()).toMatchObject({
    ended: "Import Automatically was stopped. patient_merged",
    left: [{ name: "one.jpg", why: "Not imported." }],
  });
  put("two.jpg");
  await pass();
  expect(files.size).toBe(3);
});

test("what isn't taken stays and is named, and the others go on", async () => {
  const { watch, put, files, left } = await begin();
  put("list.txt");
  put("one.jpg");
  await pass();
  expect([left(), watch.now().stored]).toEqual([["list.txt"], 1]);
  expect(files.has("list.txt")).toBe(true);
});

test("one that can't be deleted is named, and isn't taken again", async () => {
  const { watch, put, held, files, sent } = await begin();
  held.add("one.jpg");
  put("one.jpg");
  await pass(20_000);
  expect([sent.length, files.has("one.jpg")]).toEqual([1, true]);
  expect(watch.now().left).toEqual([{ name: "one.jpg", why: NOT_DELETED }]);
});

test("another one that was written under its name meanwhile isn't deleted, and goes next", async () => {
  const { put, sent, files } = await begin((_, tries) => {
    if (sent.length === 1 && tries === 1) put("one.jpg", "second");
    return undefined;
  });
  put("one.jpg", "first");
  await pass(10_000);
  expect(sent).toEqual(["one.jpg: first", "one.jpg: second"]);
  expect(files.has("one.jpg")).toBe(false);
});

test("it ends with the sign-in, and when the folder is gone", async () => {
  const first = await begin();
  first.is.over = true;
  first.put("one.jpg");
  await pass();
  expect([first.watch.now().ended, first.sent]).toEqual(["Import Automatically ended with the sign-in.", []]);
  const second = await begin();
  second.now.isGone = true;
  await pass();
  expect(second.watch.now().ended).toContain("can't be read any more");
});
