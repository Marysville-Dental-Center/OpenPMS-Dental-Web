// SPDX-License-Identifier: AGPL-3.0-or-later
import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { CaptureWay } from "../../../api/captures";
import { Decisions, isLost, LIST } from "./deciding";
import { waiting } from "./made-up/answers.mjs";

const [one, other] = waiting() as [ReturnType<typeof waiting>[0], ReturnType<typeof waiting>[0]];
const assign: CaptureWay = { way: "Assign", given: { To: "Slot" } };
const beside: CaptureWay = { way: "Assign", given: { To: "Beside" } };
const discard: CaptureWay = { way: "Discard", given: { Reason: "Made up" } };
const reassign = (PatNum: number): CaptureWay => ({
  way: "Reassign",
  given: { PatNum, Reason: "Made up", DocCategory: 102 },
});

let answers: (() => Response | Promise<Response>)[];
let sent: string[];
let decisions: Decisions;
let memory: QueryClient;
const say = (status: number, code: string) => () =>
  new Response(JSON.stringify({ type: "", title: "Made up", status, code, PatNum: 105, DocNum: 7 }), { status });
const filed = () => new Response(JSON.stringify({ DocNum: 5021, PatNum: 1204 }));
const lost = () => Promise.reject(new TypeError("Failed to fetch"));

beforeEach(() => {
  answers = [];
  sent = [];
  memory = new QueryClient();
  memory.setQueryData(LIST, { Captures: [one, other], Away: [] });
  decisions = new Decisions(memory);
  vi.stubGlobal("fetch", async (address: string) => {
    sent.push(address.split("/").at(-1) ?? "");
    return (answers.shift() ?? filed)();
  });
});
afterEach(() => vi.unstubAllGlobals());

const inList = () => memory.getQueryData<{ Captures: unknown[] }>(LIST)?.Captures.length;
const stateOf = () => decisions.now().get(one.Image)?.is;

test("what is filed leaves the list, and nothing of it is kept", async () => {
  expect(await decisions.decide(one, assign)).toEqual({ is: "Filed", DocNum: 5021, PatNum: 1204 });
  expect(inList()).toBe(1);
  expect(decisions.now().size).toBe(0);
});

test("while one decision is under way nothing else is sent, for this image or another", async () => {
  let go: (answer: Response) => void = () => {};
  answers = [() => new Promise((done) => (go = done))];
  const first = decisions.decide(one, assign);
  expect(stateOf()).toBe("Running");
  expect(await decisions.decide(one, assign)).toBeNull();
  expect(await decisions.decide(one, discard)).toBeNull();
  expect(await decisions.decide(other, discard)).toBeNull();
  go(filed());
  await first;
  expect(sent).toEqual(["Assign"]);
});

test("after a lost answer only the same is sent again, until it is done", async () => {
  answers = [lost, say(403, "permission_denied"), say(409, "plan_changed"), filed];
  expect(await decisions.decide(one, assign)).toEqual({ is: "Lost" });
  expect(inList()).toBe(2);
  expect(await decisions.decide(one, discard)).toBeNull();
  expect(await decisions.decide(one, reassign(105))).toBeNull();
  // No for this try alone: of the first one it says nothing.
  await decisions.decide(one, assign);
  expect(stateOf()).toBe("Lost");
  await decisions.decide(one, assign);
  expect(stateOf()).toBe("Lost");
  // Its own image may have taken the slot: beside it is still the same patient.
  await decisions.decide(one, beside);
  expect(stateOf()).toBeUndefined();
  expect(sent).toEqual(["Assign", "Assign", "Assign", "Assign"]);
});

test("to another patient again means to the same one again", async () => {
  answers = [lost];
  await decisions.decide(one, reassign(105));
  expect(await decisions.decide(one, reassign(912))).toBeNull();
  expect(await decisions.decide(one, reassign(105))).toMatchObject({ is: "Filed" });
});

test("a clear no of the server ends the doubt", async () => {
  answers = [lost, say(409, "patient_deleted")];
  await decisions.decide(one, assign);
  expect(await decisions.decide(one, assign)).toMatchObject({ is: "Refused" });
  expect(stateOf()).toBeUndefined();
});

test("gone is a word of its own, but after a lost answer it says nothing new", async () => {
  answers = [say(404, "no_capture"), lost, say(404, "no_capture")];
  expect(await decisions.decide(one, assign)).toEqual({ is: "Gone" });
  expect(stateOf()).toBeUndefined();
  await decisions.decide(one, assign);
  await decisions.decide(one, assign);
  expect(stateOf()).toBe("Lost");
  decisions.forget(one.Image);
  expect(stateOf()).toBeUndefined();
});

test("one that is in another chart already leaves the list and is told until somebody closes it", async () => {
  answers = [say(409, "filed_elsewhere")];
  expect(await decisions.decide(one, assign)).toEqual({ is: "Elsewhere", PatNum: 105, DocNum: 7 });
  expect(inList()).toBe(1);
  expect(decisions.now().get(one.Image)).toMatchObject({ is: "Elsewhere", place: { PatNum: 105, DocNum: 7 } });
});

test("the web server says of a lost answer that the API can't be reached: that is a doubt too", async () => {
  answers = [say(502, "api_unreachable")];
  expect(await decisions.decide(one, discard)).toEqual({ is: "Lost" });
  expect(isLost(new TypeError("Failed to fetch"))).toBe(true);
});
