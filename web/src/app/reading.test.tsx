// SPDX-License-Identifier: AGPL-3.0-or-later
// Rights, the practice's clock, lists, saving, and what an event makes old.
import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ApiError } from "../api/client";
import { blockedText } from "../ui/Button";
import { noteServerTime, nowIn, timeAt } from "./clock";
import { leave, newMemory, takeChange, takePosition, useApi } from "./data";
import { defsOf, prefOf, useLists } from "./lists";
import { troubleOf } from "./problems";
import { missingAnyIn, missingIn } from "./rights";
import { questionOf, screenText, useSave } from "./saving";

const asked: { address: string; headers: Headers; body: string | undefined }[] = [];
let answerWith: (address: string) => Response | Promise<Response>;
const json = (body: unknown, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });

let memory: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={memory}>{children}</QueryClientProvider>
);
beforeEach(() => {
  asked.length = 0;
  memory = newMemory();
  vi.stubGlobal("fetch", async (address: string, { headers, body }: { headers: Headers; body?: string }) => {
    asked.push({ address, headers, body });
    return answerWith(address);
  });
});
afterEach(() => {
  cleanup();
  noteServerTime(new Date().toISOString());
  vi.unstubAllGlobals();
});

test("a missing permission is named as in the security window, a day too old with the day", () => {
  const granted = [
    { PermType: "PaymentEdit", DateLimit: "2027-01-05" },
    { PermType: "Reports", FKey: 7 },
  ];
  expect(missingIn(granted, "AppointmentMove")).toEqual({ needs: "Appointment Move" });
  expect(missingIn(granted, "PaymentEdit")).toEqual({});
  expect(missingIn(granted, "PaymentEdit", { day: "2027-01-06" })).toEqual({});
  expect(missingIn(granted, "PaymentEdit", { day: "2027-01-05" }).why).toContain("after 01/05/2027");
  expect(missingIn(granted, "Reports", { key: 7 })).toEqual({});
  expect(missingIn(granted, "Reports", { key: 8 }).needs).toBeTruthy();
});

test("where any of several is enough, what is missing names them all", () => {
  const granted = [{ PermType: "AccountModule" }, { PermType: "PaymentEdit", DateLimit: "2027-01-05" }];
  expect(missingAnyIn(granted, ["FamilyModule", "AccountModule"])).toEqual({});
  expect(blockedText(missingAnyIn(granted, ["FamilyModule", "ChartModule"]))).toBe(
    'You need the permission "Family Module" or "Chart Module".',
  );
  expect(missingAnyIn(granted, ["FamilyModule", "PaymentEdit"], { day: "2027-01-01" }).why).toContain(
    "after 01/05/2027",
  );
});

test("what the API refuses for a permission says which", () => {
  const problem = { type: "", title: "Forbidden", status: 403, code: "not_granted", Permissions: ["AppointmentMove"] };
  expect(troubleOf(new ApiError(problem, "81f3")).text).toBe('You need the permission "Appointment Move".');
  expect(troubleOf(new ApiError({ ...problem, DateLimit: "2027-01-05" }, null)).text).toContain("after 01/05/2027");
  expect(troubleOf(new ApiError({ ...problem, status: 412, code: "changed" }, null)).title).toContain("Someone else");
});

test("the practice's day and time, also across midnight and when this computer's clock is wrong", () => {
  const at = Date.parse("2027-01-12T07:30:00Z");
  expect(nowIn("America/Los_Angeles", at)).toEqual({ day: "2027-01-11", minutes: 23 * 60 + 30 });
  expect(nowIn("America/New_York", at)).toEqual({ day: "2027-01-12", minutes: 2 * 60 + 30 });
  expect(nowIn("America/Los_Angeles", at + 30 * 60_000)).toEqual({ day: "2027-01-12", minutes: 0 });
  expect(nowIn("No/Such", at).day).toMatch(/^2027-01-1[12]$/);
  noteServerTime("2030-06-01T19:00:00Z");
  expect(nowIn("America/Los_Angeles").day).toBe("2030-06-01");
});

test("a time of the practice as the API wants it, in winter, in summer, and on the day when the clock changes", () => {
  const zone = "America/Los_Angeles";
  expect(timeAt("2027-01-12", 535, zone)).toBe("2027-01-12T08:55:00-08:00");
  expect(timeAt("2027-07-12", 535, zone)).toBe("2027-07-12T08:55:00-07:00");
  // Summer time begins on March 14, 2027, at two.
  expect(timeAt("2027-03-14", 60, zone)).toBe("2027-03-14T01:00:00-08:00");
  expect(timeAt("2027-03-14", 240, zone)).toBe("2027-03-14T04:00:00-07:00");
});

const listsNow = (version: string) => (address: string) => {
  const names = new URL(address, "http://x").searchParams.get("Lists")?.split(",") ?? [];
  const have = new URL(address, "http://x").searchParams.get("Have")?.split(",") ?? [];
  const Rows = {
    Prefs: [{ PrefName: "AppointmentTimeIncrement", ValueString: version }],
    Defs: [
      { DefNum: 2, Category: "ApptConfirmed", ItemOrder: 1, ItemName: "Arrived", IsHidden: false },
      { DefNum: 1, Category: "ApptConfirmed", ItemOrder: 0, ItemName: "Not called", IsHidden: false },
      { DefNum: 3, Category: "ApptConfirmed", ItemOrder: 2, ItemName: "Old", IsHidden: true },
    ],
  } as Record<string, unknown[]>;
  return json({
    Items: names.map((Name) => ({
      Name,
      Version: version,
      ...(!have.includes(`${Name}:${version}`) && { Rows: Rows[Name] }),
    })),
    ServerDateTime: new Date().toISOString(),
  });
};
const change = (Type: string, more = {}) => ({ EventNum: 8, Type, ServerDateTime: "2027-01-12T10:00:00Z", ...more });

test("lists come in one request, and after an event only the one it names, with its version", async () => {
  answerWith = listsNow("1");
  const { result } = renderHook(() => [useLists("Prefs", "Defs"), useLists("Defs")] as const, { wrapper });
  expect(result.current[0].lists).toBeUndefined();
  await waitFor(() => expect(result.current[1].lists).toBeDefined());
  expect(asked.map(({ address }) => address)).toEqual(["/api/v1/referencedata?Lists=Prefs,Defs"]);
  const before = result.current[0].lists;
  expect(defsOf(before?.Defs ?? [], "ApptConfirmed").map((one) => one.ItemName)).toEqual(["Not called", "Arrived"]);

  answerWith = listsNow("2");
  await act(async () => takeChange(memory, change("preference.updated")));
  await waitFor(() => expect(prefOf(result.current[0].lists?.Prefs ?? [], "AppointmentTimeIncrement")).toBe("2"));
  expect(asked[1]?.address).toBe("/api/v1/referencedata?Lists=Prefs&Have=Prefs%3A1");
  expect(asked[1]?.headers.get("Openpms-Background")).toBe("true");
  expect(asked).toHaveLength(2);
  expect(result.current[0].lists?.Defs).toBe(before?.Defs);

  await act(async () => takeChange(memory, change("patient.updated", { PatNum: 912 })));
  expect(asked).toHaveLength(2);
  await act(async () => takeChange(memory, change("system.changes_unknown", { Types: ["definition.*"] })));
  await waitFor(() => expect(asked).toHaveLength(3));
  await act(async () => takeChange(memory, change("system.changes_unknown")));
  await waitFor(() => expect(asked.length).toBeGreaterThan(3));
});

test("what one save tells of several things is read once, and what one deletes oneself not at all", async () => {
  answerWith = listsNow("1");
  const { result } = renderHook(() => useLists("Prefs"), { wrapper });
  await waitFor(() => expect(result.current.lists).toBeDefined());
  await act(async () => {
    for (const EventNum of [11, 12, 13]) takeChange(memory, change("preference.updated", { EventNum }));
    await new Promise((done) => setTimeout(done, 300));
  });
  expect(asked).toHaveLength(2);
  const key = memory.getQueryCache().findAll({ type: "active" })[0]?.queryKey ?? [];
  leave(memory, key);
  await act(async () => {
    takeChange(memory, change("preference.updated", { EventNum: 14 }));
    await new Promise((done) => setTimeout(done, 300));
  });
  expect(asked).toHaveLength(2);
  // Whoever opens it again asks, and hears that it is gone.
  expect(memory.getQueryState(key)?.isInvalidated).toBe(true);
});

const period = { Query: { DateFrom: "2027-01-12", DateTo: "2027-01-12", OperatoryNums: [1, 2] } };
const day = (Body: unknown) => ({ Operation: "getAppointmentPeriod", Result: "There", ETag: '"b"', AsOf: "s.9", Body });
const confirm = { Path: { AptNum: 55 }, Body: { Confirmed: 21 } };

function useBook() {
  const book = useApi("getAppointmentPeriod", period, { shown: { Days: ["2027-01-12", "2027-01-12"] } });
  return { book, ...useSave("confirmAppointment") };
}
const confirmed = (address: string) => address.endsWith("/Confirm");

test("a save sends version, key and screen; the screen stands at once, and its own event reads nothing again", async () => {
  answerWith = (address) =>
    confirmed(address)
      ? json({ Screen: day({ DateFrom: "after" }) })
      : json({ DateFrom: "before" }, 200, { ETag: '"a"' });
  const { result } = renderHook(useBook, { wrapper });
  takePosition(memory, { Series: "s", EventNum: 7 });
  await waitFor(() => expect(result.current.book.data?.data.DateFrom).toBe("before"));
  const screens = [{ name: "getAppointmentPeriod", inputs: period }] as const;
  await act(async () => {
    const [one, other] = [0, 1].map(() => result.current.save(confirm, { etag: '"x"', screens }));
    expect((await one)?.ok).toBe(true);
    expect(await other).toBe(await one);
  });
  expect(asked).toHaveLength(2);
  expect(asked[1]?.headers.get("If-Match")).toBe('"x"');
  expect(asked[1]?.headers.get("Idempotency-Key")).toMatch(/^[0-9a-f-]{36}$/);
  expect(asked[1]?.headers.get("Openpms-Screen")).toBe(
    "getAppointmentPeriod?DateFrom=2027-01-12&DateTo=2027-01-12&OperatoryNums=1,2",
  );
  expect(result.current.book.data).toMatchObject({ data: { DateFrom: "after" }, etag: '"b"' });
  await act(async () => takeChange(memory, change("appointment.updated", { Days: ["2027-01-12"] })));
  expect(asked).toHaveLength(2);
  await act(async () => takeChange(memory, change("appointment.updated", { EventNum: 10, Days: ["2027-01-12"] })));
  await waitFor(() => expect(asked).toHaveLength(3));
});

test("the changes of one's own save come before its answer and read nothing; what comes close together is one read", async () => {
  let done: (answer: Response) => void = () => {};
  answerWith = (address) =>
    confirmed(address)
      ? new Promise<Response>((go) => {
          done = go;
        })
      : json({ DateFrom: "x" }, 200, { "Openpms-As-Of": "s.7" });
  const { result } = renderHook(useBook, { wrapper });
  takePosition(memory, { Series: "s", EventNum: 7 });
  await waitFor(() => expect(result.current.book.data).toBeTruthy());
  const say = (...numbers: number[]) =>
    act(async () => {
      for (const EventNum of numbers)
        takeChange(memory, change("appointment.updated", { EventNum, Days: ["2027-01-12"] }));
    });
  const wait = () => act(() => new Promise((go) => setTimeout(go, 700)));
  const screens = [{ name: "getAppointmentPeriod", inputs: period }] as const;
  let saving: Promise<unknown> | undefined;
  act(() => {
    saving = result.current.save(confirm, { screens });
  });
  await waitFor(() => expect(asked).toHaveLength(2));
  await say(8, 9);
  await wait();
  expect(asked).toHaveLength(2);
  done(json({ Screen: day({ DateFrom: "after" }) }));
  await act(async () => saving);
  await wait();
  expect(asked).toHaveLength(2);
  // Somebody else's are one read, and its answer has them all.
  answerWith = () => json({ DateFrom: "later" }, 200, { "Openpms-As-Of": "s.13" });
  await say(10, 11, 12, 13);
  await waitFor(() => expect(result.current.book.data?.data.DateFrom).toBe("later"));
  await wait();
  expect(asked).toHaveLength(3);
});

test("without the screen in the answer it is read again", async () => {
  answerWith = (address) => (confirmed(address) ? json({}) : json({ DateFrom: "x" }));
  const { result } = renderHook(useBook, { wrapper });
  await waitFor(() => expect(result.current.book.data).toBeTruthy());
  await act(() => result.current.save(confirm, { screens: [{ name: "getAppointmentPeriod", inputs: period }] }));
  await waitFor(() => expect(asked).toHaveLength(3));
});

test("a screen that the save can't bring along isn't named, as the API would refuse the whole save; it is read again", async () => {
  answerWith = (address) =>
    confirmed(address) ? json({ Screen: day({ DateFrom: "after" }) }) : json({ DateFrom: "x" });
  const { result } = renderHook(useBook, { wrapper });
  await waitFor(() => expect(result.current.book.data).toBeTruthy());
  const unknown = { name: "getPatient", inputs: { Path: { PatNum: 912 } } } as const;
  const known = { name: "getAppointmentPeriod", inputs: period } as const;
  await act(() => result.current.save(confirm, { screens: [unknown, known] }));
  expect(asked[1]?.headers.get("Openpms-Screen")).toMatch(/^getAppointmentPeriod\?/);
  await act(() => result.current.save(confirm, { screens: [unknown] }));
  expect(asked[2]?.headers.has("Openpms-Screen")).toBe(false);
});

test("the same save after a lost answer has the same key, once it is done or with other words another", async () => {
  const keyOf = (at: number) => asked[at]?.headers.get("Idempotency-Key");
  const { result } = renderHook(() => useSave("confirmAppointment"), { wrapper });
  const save = (inputs = confirm) => act(() => result.current.save(inputs));
  answerWith = () => Promise.reject(new TypeError("Failed to fetch"));
  await save();
  answerWith = () => json({ code: "save_in_doubt", title: "", status: 502 }, 502);
  await save();
  expect(keyOf(1)).toBe(keyOf(0));
  const question = { code: "sure", text: "Sure?", choices: [{ value: "Yes", label: "Yes" }] };
  answerWith = () => json({ code: "question", title: "", status: 409, question }, 409);
  const answer = (await save()) as Awaited<ReturnType<typeof result.current.save>>;
  expect(answer.ok === false && questionOf(answer.error)).toEqual(question);
  expect(keyOf(2)).toBe(keyOf(0));
  // A no may be for that try alone: what was lost once is the same save until it is done.
  await save();
  expect(keyOf(3)).toBe(keyOf(0));
  answerWith = () => json({});
  await save();
  expect(keyOf(4)).toBe(keyOf(0));
  await save();
  expect(keyOf(5)).not.toBe(keyOf(0));
  // Another person who signs makes it another save, but not the same one who has signed in again.
  const by = (SignerId: string, UserNum: number) => ({
    signers: [{ SignerId, User: { UserNum, UserName: "x" } }] as const,
  });
  answerWith = () => Promise.reject(new TypeError("Failed to fetch"));
  for (const signer of [by("1", 7), by("2", 7), by("3", 8)]) await act(() => result.current.save(confirm, signer));
  expect(keyOf(7)).toBe(keyOf(6));
  expect(keyOf(8)).not.toBe(keyOf(6));
  expect(result.current.isSaving).toBe(false);
});

test("two saves alike are one, and two when they say that they are two acts", async () => {
  answerWith = () => json({ AptNum: 55 });
  const { result } = renderHook(() => useSave("confirmAppointment"), { wrapper });
  const { save } = result.current;
  await act(async () => void (await Promise.all([save(confirm), save(confirm)])));
  expect(asked).toHaveLength(1);
  await act(async () => void (await Promise.all([save(confirm, { act: 1 }), save(confirm, { act: 2 })])));
  expect(asked).toHaveLength(3);
  const keys = asked.map(({ headers }) => headers.get("Idempotency-Key"));
  expect(new Set(keys).size).toBe(3);
  // After a lost answer the same act has the same key, and another one doesn't.
  answerWith = () => {
    throw new TypeError("Failed to fetch");
  };
  await act(async () => void (await save(confirm, { act: 3 })));
  answerWith = () => json({ AptNum: 55 });
  await act(async () => void (await save(confirm, { act: 4 })));
  await act(async () => void (await save(confirm, { act: 3 })));
  const [lost, other, again] = asked.slice(3).map(({ headers }) => headers.get("Idempotency-Key"));
  expect(again).toBe(lost);
  expect(other).not.toBe(lost);
});

test("a screen is written as a query, and nothing is added to it", () => {
  expect(screenText({ name: "getAppointmentEdit", inputs: { Path: { AptNum: 55 } } as never })).toBe(
    "getAppointmentEdit?AptNum=55",
  );
  expect(screenText({ name: "getWaitingRoom", inputs: {} })).toBe("getWaitingRoom");
});

test("when the stream begins, only what is older is read again", async () => {
  answerWith = () => json({ DateFrom: "x" }, 200, { "Openpms-As-Of": "s.7" });
  const { result } = renderHook(useBook, { wrapper });
  await waitFor(() => expect(result.current.book.data).toBeTruthy());
  await act(async () => takePosition(memory, { Series: "s", EventNum: 7 }));
  expect(asked).toHaveLength(1);
  await act(async () => takePosition(memory, { Series: "s", EventNum: 8 }));
  await waitFor(() => expect(asked).toHaveLength(2));
});

test("an answer that was on its way when a colleague saved is read again", async () => {
  let give = (_: Response) => {};
  answerWith = () =>
    new Promise<Response>((done) => {
      give = done;
    });
  takePosition(memory, { Series: "s", EventNum: 7 });
  const { result } = renderHook(useBook, { wrapper });
  await waitFor(() => expect(asked).toHaveLength(1));
  await act(async () => takeChange(memory, change("appointment.updated", { Days: ["2027-01-12"] })));
  answerWith = () => json({ DateFrom: "new" }, 200, { "Openpms-As-Of": "s.8" });
  await act(async () => give(json({ DateFrom: "old" }, 200, { "Openpms-As-Of": "s.7" })));
  await waitFor(() => expect(result.current.book.data?.data.DateFrom).toBe("new"), { timeout: 2000 });
  expect(asked).toHaveLength(2);
});

test("each time that somebody opens a patient the API hears of it, and of nothing else as an opening", async () => {
  const isMarked = () => asked.map(({ headers }) => headers.has("Openpms-Background"));
  let last = 7;
  answerWith = (address) => {
    const PatNum = Number(/treatplanmodules\/(\d+)/.exec(address)?.[1]);
    const isHeld = asked.at(-1)?.headers.get("If-None-Match") === `"${PatNum}"`;
    const headers = { ETag: `"${PatNum}"`, "Openpms-As-Of": `s.${last}` };
    return isHeld ? new Response(null, { status: 304, headers }) : json({ PatNum, TreatPlans: [] }, 200, headers);
  };
  const open = () =>
    renderHook(
      ({ PatNum, AsOf }: { PatNum: number; AsOf?: string }) =>
        useApi(
          "getTreatPlanModule",
          { Path: { PatNum }, Query: AsOf ? { AsOf } : {} },
          { shown: { PatNums: [PatNum] }, opens: PatNum, keepsLast: true },
        ),
      { wrapper, initialProps: { PatNum: 912 } as { PatNum: number; AsOf?: string } },
    );
  takePosition(memory, { Series: "s", EventNum: 7 });
  const first = open();
  await waitFor(() => expect(first.result.current.data?.data.PatNum).toBe(912));
  expect(isMarked()).toEqual([false]);
  first.unmount();

  // Away and back within a minute: the old answer shows at once, and it is asked all the same, with its version.
  const { result, rerender } = open();
  expect(result.current.data?.data.PatNum).toBe(912);
  await waitFor(() => expect(result.current.isFetching).toBe(false));
  expect(isMarked()).toEqual([false, false]);
  expect(asked[1]?.headers.get("If-None-Match")).toBe('"912"');

  // Another day of the same patient, and a colleague's change.
  rerender({ PatNum: 912, AsOf: "2027-01-05" });
  await waitFor(() => expect(asked).toHaveLength(3));
  await waitFor(() => expect(result.current.isFetching).toBe(false));
  last = 8;
  await act(async () => takeChange(memory, change("treatplan.updated", { PatNum: 912 })));
  await waitFor(() => expect(asked).toHaveLength(4));
  await waitFor(() => expect(result.current.isFetching).toBe(false));
  expect(isMarked()).toEqual([false, false, true, true]);

  // Somebody else, and the first one again.
  rerender({ PatNum: 913 });
  await waitFor(() => expect(asked).toHaveLength(5));
  await waitFor(() => expect(result.current.isFetching).toBe(false));
  rerender({ PatNum: 912 });
  await waitFor(() => expect(asked).toHaveLength(6));
  await waitFor(() => expect(result.current.isFetching).toBe(false));
  expect(isMarked().slice(4)).toEqual([false, false]);
});

test("an opening that failed on its way is still one when it is tried again", async () => {
  answerWith = () =>
    asked.length === 1 ? json({ code: "unavailable", title: "", status: 503 }, 503) : json({ PatNum: 912 });
  const { result } = renderHook(
    () => useApi("getTreatPlanModule", { Path: { PatNum: 912 }, Query: {} }, { opens: 912 }),
    { wrapper },
  );
  await waitFor(() => expect(result.current.data).toBeTruthy());
  expect(asked.map(({ headers }) => headers.has("Openpms-Background"))).toEqual([false, false]);
});

test("whom an answer covers stands in a list, or in an object with that list", async () => {
  for (const Covers of [[912, 913], { PatNums: [912, 913] }]) {
    const operation = "getTreatPlanModule";
    asked.length = 0;
    memory = newMemory();
    answerWith = () => json({ Covers });
    const { result, unmount } = renderHook(() => useApi(operation, { Path: { PatNum: 912 } }), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const change = (PatNum: number) =>
      act(async () => takeChange(memory, { EventNum: 1, Type: "procedure.updated", PatNum } as never));
    await change(500);
    expect(asked).toHaveLength(1);
    await change(913);
    await waitFor(() => expect(asked).toHaveLength(2));
    unmount();
  }
});

test("a read whose operation doesn't say what makes it old goes by what the page says", async () => {
  answerWith = () => json({});
  renderHook(() => useApi("getCapabilities", {}, { old: { types: ["claim.*"], PatNum: 912 } }), { wrapper });
  await waitFor(() => expect(asked).toHaveLength(1));
  await act(async () => takeChange(memory, change("claim.updated", { PatNum: 7 })));
  await act(async () => takeChange(memory, change("payment.updated", { PatNum: 912 })));
  expect(asked).toHaveLength(1);
  await act(async () => takeChange(memory, change("claim.updated", { PatNum: 912 })));
  await waitFor(() => expect(asked).toHaveLength(2));
});
