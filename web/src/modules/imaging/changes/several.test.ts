// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { ApiError, type Session, setSession } from "../../../api/client";
import { choosing, lineOf, oneByOne, only, type Several, sortOut } from "./several";
import type { Whole } from "./whole";

const list = ["a", "b", "c", "d", "e"];
const all = ({ shown, others }: Several) => [shown, ...[...others].sort()];

test("Ctrl adds one and takes it away again, and one of them always shows", () => {
  let now = choosing(only("a"), "c", "add", list);
  expect(all(now)).toEqual(["c", "a"]);
  now = choosing(now, "e", "add", list);
  expect(all(now)).toEqual(["e", "a", "c"]);
  // One that doesn't show: what shows stays.
  expect(all(choosing(now, "a", "add", list))).toEqual(["e", "c"]);
  // The one that shows: the one before it shows then.
  now = choosing(now, "e", "add", list);
  expect(all(now)).toEqual(["c", "a"]);
  now = choosing(now, "c", "add", list);
  expect(all(now)).toEqual(["a"]);
  expect(all(choosing(now, "a", "add", list))).toEqual(["a"]);
  expect(all(choosing(null, "b", "add", list))).toEqual(["b"]);
});

test("Shift takes all from the last one that was chosen without it", () => {
  let now = choosing(only("b"), "d", "range", list);
  expect(all(now)).toEqual(["d", "b", "c"]);
  now = choosing(now, "a", "range", list);
  expect(all(now)).toEqual(["a", "b"]);
  // Its category is closed meanwhile.
  expect(all(choosing(now, "d", "range", ["c", "d", "e"]))).toEqual(["d"]);
});

const image = (DocNum: number, more: object = {}): Whole =>
  ({
    is: "image",
    row: { DocNum, DocCategory: 1, Description: `I${DocNum}`, DateCreated: "2026-05-14T09:00:00-07:00" },
    view: { Document: { DocNum, DateCreated: "2026-05-14T09:00:00-07:00" }, Pair: null, ...more },
  }) as Whole;

test("one after another, each refusal by itself, and nothing more after one that is in doubt", async () => {
  const sent: number[] = [];
  const no = new ApiError({ type: "", title: "On a sheet", status: 409, code: "on_a_sheet" }, null);
  const lost = new ApiError({ type: "", title: "", status: 503, code: "save_in_doubt" }, null);
  const came = await oneByOne(
    [1, 2, 3, 4, 5].map((number) => image(number)),
    async ({ row: { DocNum = 0 } }) => {
      sent.push(DocNum);
      return DocNum === 2 ? { ok: false, error: no } : DocNum === 4 ? { ok: false, error: lost } : { ok: true };
    },
  );
  expect(sent).toEqual([1, 2, 3, 4]);
  expect(came.gone.map(({ row }) => row.DocNum)).toEqual([1, 3]);
  expect(came.stays.map(({ row }) => row.DocNum)).toEqual([2]);
  expect(came.inDoubt?.DocNum).toBe(4);
  expect(came.notBegun.map((row) => row.DocNum)).toEqual([5]);
});

const signedIn = (SessionId: string) => ({ SessionId }) as Session;
test("the sign-in ends: nothing more is sent, neither refused nor in somebody else's name", async () => {
  const run = async (end: (docNum: number) => object) => {
    setSession(signedIn("one"));
    const sent: number[] = [];
    const came = await oneByOne([image(1), image(2), image(3), image(4)], async ({ row: { DocNum = 0 } }) => {
      sent.push(DocNum);
      return DocNum === 2 ? (end(DocNum) as { ok: true }) : { ok: true };
    });
    setSession(null);
    return [sent, came.gone.length, came.stays.map(({ row }) => row.DocNum), came.notBegun.map((row) => row.DocNum)];
  };
  const over = new ApiError({ type: "", title: "Signed out", status: 401, code: "session_ended" }, null);
  expect(await run(() => ({ ok: false, error: over }))).toEqual([[1, 2], 1, [2], [3, 4]]);
  // The answer to the second came, and then somebody else signed in.
  const another = () => {
    setSession(signedIn("two"));
    return { ok: true };
  };
  expect(await run(another)).toEqual([[1, 2], 2, [], [3, 4]]);
});

test("an answer that is everybody's ends it, and one that is for this image alone doesn't", async () => {
  const signed = image(2, { Document: { DocNum: 2, Signature: "x" } });
  const isEnd = async (problem: Partial<ApiError["problem"]>, second = image(2)) => {
    const error = new ApiError({ type: "", title: "", status: 403, code: "not_granted", ...problem }, null);
    const came = await oneByOne([image(1), second, image(3)], async ({ row }) =>
      row.DocNum === 2 ? { ok: false, error } : { ok: true },
    );
    expect(came.stays.map(({ row }) => row.DocNum)).toEqual([2]);
    return came.notBegun.length === 1;
  };
  expect(await isEnd({ status: 429, code: "too_many_requests" })).toBe(true);
  expect(await isEnd({ status: 503, code: "api_unreachable" })).toBe(true);
  expect(await isEnd({ status: 409, code: "on_a_sheet" })).toBe(false);
  expect(await isEnd({ Permissions: ["ImageDelete"] })).toBe(true);
  expect(await isEnd({ code: "csrf_failed" })).toBe(true);
  // Older than the day to which one may delete; signed.
  expect(await isEnd({ code: "date_limit", Permissions: ["ImageDelete"], DateLimit: "2026-05-20" })).toBe(false);
  expect(await isEnd({ Permissions: ["SignedImageEdit"] }, signed)).toBe(false);
  // An older API doesn't name the right.
  expect([await isEnd({}, signed), await isEnd({})]).toEqual([false, true]);
});

test("the other image of a pair goes with the first, and isn't asked for again", async () => {
  const sent: unknown[] = [];
  const pair = image(1, { Pair: { DocNum: 2, Is: "Original", IsGone: false } });
  const { gone } = await oneByOne([pair, image(2)], async ({ row }) => {
    sent.push(row.DocNum);
    return { ok: true };
  });
  expect([sent, gone.length]).toEqual([[1], 2]);
});

test("what can't go is known before the question", () => {
  const signed = image(2, { Document: { DocNum: 2, Signature: "x" } });
  const missing = (permission: string) => (permission === "SignedImageEdit" ? { why: "No." } : {});
  const { going, stays } = sortOut([image(1), signed], missing as never);
  expect(going.map(({ row }) => row.DocNum)).toEqual([1]);
  expect(stays.map(({ row, why }) => [row.DocNum, why])).toEqual([[2, "No."]]);
  expect(lineOf(signed)).toBe('"I2" of 05/14/2026 (signed)');
});
