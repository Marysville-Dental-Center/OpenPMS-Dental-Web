// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { NoReport, runReport } from "./run";

type Said = { status?: number; body?: object; after?: string };
let says: Said[];
const asked: { address: string; body: unknown }[] = [];

const run = (State: string, more: object = {}) => ({
  body: { RunId: "r1", State, Ahead: null, Error: null, Tables: [], ...more },
});
const table = (Rows: number[], RowsNext: number | null, Count: number) => ({
  Key: "Payments",
  Rows: Rows.map((one) => [one]),
  RowsNext,
  Count,
});
const refused = (status: number, code: string, after?: string): Said => ({
  status,
  body: { type: "", title: "", status, code },
  ...(after && { after }),
});

beforeEach(() => {
  asked.length = 0;
  vi.useFakeTimers();
  vi.stubGlobal("fetch", async (address: string, { body, signal }: { body?: string; signal?: AbortSignal }) => {
    signal?.throwIfAborted();
    asked.push({ address, body: body && JSON.parse(body) });
    const { status = 200, body: answer = {}, after } = says.shift() ?? {};
    return new Response(address.endsWith("/Cancel") ? null : JSON.stringify(answer), {
      status: address.endsWith("/Cancel") ? 204 : status,
      headers: { "Content-Type": "application/json", ...(after && { "Retry-After": after }) },
    });
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const start = (words: string[] = []) => {
  const control = new AbortController();
  const answer = runReport("Payments", { DateFrom: "2027-01-12" }, control.signal, (one) => words.push(one));
  answer.catch(() => {});
  return { answer, control };
};
const addresses = () => asked.map(({ address }) => address.replace("/api/v1", ""));

test("it waits for the run and fetches every page", async () => {
  const words: string[] = [];
  says = [
    run("Queued", { Ahead: 2 }),
    run("Running"),
    run("Succeeded", { Tables: [table([1, 2], 2, 5)] }),
    { body: { Rows: [[3], [4]], RowsNext: 4 } },
    { body: { Rows: [[5]], RowsNext: null } },
  ];
  const { answer } = start(words);
  await vi.runAllTimersAsync();
  expect((await answer).Tables[0]?.Rows).toEqual([[1], [2], [3], [4], [5]]);
  expect(asked[0]?.body).toEqual({ DateFrom: "2027-01-12", Wait: 2 });
  expect(addresses()).toEqual([
    "/reports/Payments/Run",
    "/reportruns/r1?Wait=2",
    "/reportruns/r1?Wait=2",
    "/reportruns/r1/Rows?Table=Payments&After=2",
    "/reportruns/r1/Rows?Table=Payments&After=4",
  ]);
  expect(words).toEqual([
    "Waiting for other reports to finish. Ahead of this one: 2",
    "Running the report",
    "Fetching the rows: 2 of 5",
    "Fetching the rows: 4 of 5",
  ]);
});

test("a run that is gone before its rows were here is made anew, three times at most", async () => {
  const first = run("Succeeded", { Tables: [table([1], 1, 2)] });
  says = [first, refused(404, "run_gone"), run("Succeeded", { Tables: [table([7, 8], null, 2)] })];
  expect((await start().answer).Tables[0]?.Rows).toEqual([[7], [8]]);
  says = [first, refused(404, "run_gone"), first, refused(404, "run_gone"), first, refused(404, "run_gone")];
  await expect(start().answer).rejects.toMatchObject({ code: "run_gone" });
  expect(says).toEqual([]);
});

test("with too many under way it asks again after the time that the server says", async () => {
  says = [refused(429, "too_many_runs", "3"), run("Succeeded")];
  const { answer } = start();
  await vi.advanceTimersByTimeAsync(2_900);
  expect(asked).toHaveLength(1);
  await vi.advanceTimersByTimeAsync(200);
  await answer;
  expect(asked).toHaveLength(2);
});

test("whoever gives up ends the run at the server", async () => {
  says = [run("Running"), run("Running"), {}];
  const { answer, control } = start();
  await vi.advanceTimersByTimeAsync(100);
  control.abort();
  await expect(answer).rejects.toMatchObject({ name: "AbortError" });
  expect(addresses().at(-1)).toBe("/reportruns/r1/Cancel");
});

test("what went wrong is said so that one can do something", async () => {
  const title = async (Code: string, RowCount: number | null = null) => {
    says = [run("Failed", { Error: { Code, RowCount } })];
    const error = await start().answer.catch((one: unknown) => one);
    expect(error).toBeInstanceOf(NoReport);
    return (error as NoReport).title;
  };
  expect(await title("timed_out")).toBe("The report took too long and was stopped");
  expect(await title("too_large", 240_000)).toBe("The report has too many rows (240,000)");
  expect(await title("something_new")).toBe("The report could not be made");
});

test("a page that doesn't go on ends it", async () => {
  says = [run("Succeeded", { Tables: [table([1], 1, 2)] }), { body: { Rows: [], RowsNext: 1 } }];
  await expect(start().answer).rejects.toThrow("don't go on");
});
