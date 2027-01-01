// SPDX-License-Identifier: AGPL-3.0-or-later
// What goes to the API when something is done, what is asked before and said after, and that no save is sent twice.
import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, renderHook, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { newMemory } from "../../app/data";
import { NoticeProvider } from "../../app/notice";
import { AskProvider } from "../../ui/Dialog";
import type { Screen } from "./answers";
import { draftOf, rowDraftOf } from "./editing";
import { listsFor, planAnswer, plannedAnswer, savedAnswer, screenAnswer } from "./invented";
import { useDecide } from "./predetermination";
import { usePredeterminations, useScreen } from "./reading";
import { rowsOf } from "./rows";
import { useInStep, usePlanSaves, useRowSaves } from "./saves";
import { useSigning } from "./signing";

interface Sent {
  method: string;
  path: string;
  headers: Headers;
  body: Record<string, unknown> | undefined;
}
const sent: Sent[] = [];
type Reply = Response | Promise<Response>;
const json = (body: unknown, status = 200, headers = {}): Response =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });
const no = (status: number, code: string, more = {}) => json({ type: "", title: code, status, code, ...more }, status);

let shown: Screen;
let answer: (one: Sent) => Reply | undefined;
let memory: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={memory}>
    <NoticeProvider>
      <AskProvider>{children}</AskProvider>
    </NoticeProvider>
  </QueryClientProvider>
);
const planned = (...Priorities: (number | null)[]) =>
  planAnswer(2, "Active", "Now", {
    Rows: Priorities.map((Priority, at) => plannedAnswer(at + 1, { Priority, PatAmt: 10, ETag: `"p${at + 1}"` })),
  });

beforeEach(() => {
  sent.length = 0;
  memory = newMemory();
  answer = () => undefined;
  shown = screenAnswer(912, {
    TreatPlans: [planned(11, null)],
    ETags: [
      { Resource: "treatplans", Key: 2, ETag: '"t2"' },
      { Resource: "proctps", Key: 50, ETag: '"r50"' },
    ],
  });
  vi.stubGlobal(
    "fetch",
    async (
      address: string,
      { method = "GET", headers, body }: { method?: string; headers: Headers; body?: string },
    ) => {
      const path = address.replace("/api/v1", "").split("?")[0] ?? "";
      const one = { method, path, headers, body: body ? JSON.parse(body) : undefined };
      sent.push(one);
      return (
        (await answer(one)) ?? (path === "/treatplanmodules/912" ? json(shown, 200, { ETag: '"s"' }) : no(404, "x"))
      );
    },
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const saves = () => sent.filter((one) => one.method !== "GET");
const reads = () => sent.filter((one) => one.path === "/treatplanmodules/912");

/** The page's own read, and what is tried beside it. */
async function onPage<T>(use: () => T) {
  const { result } = renderHook(() => ({ reading: useScreen(912, null), use: use() }), { wrapper });
  await waitFor(() => expect(result.current.reading.screen).toBeTruthy());
  return result;
}
const how = { isLimited: true, hasTaxColumn: false, hasBothFees: false };
const plan = () => shown.TreatPlans[0] as Screen["TreatPlans"][number];
const rows = () => rowsOf(shown, plan(), listsFor(), how, false);
const withScreen = (body: object, after: Screen) =>
  json({ ...body, Screen: { Operation: "getTreatPlanModule", Result: "There", ETag: '"after"', Body: after } });

test("a priority is saved at once with the page's screen, and Undo gives each its own again", async () => {
  const result = await onPage(() => useRowSaves(912));
  const after = { ...shown, TreatPlans: [planned(12, 12)] };
  answer = ({ path }) => (path === "/treatplans/Priorities" ? withScreen({}, after) : undefined);
  await act(() => result.current.use.setPriority(plan(), rows(), 12, "2"));
  expect(saves()).toHaveLength(1);
  const [save] = saves();
  expect(save?.body).toEqual({ PatNum: 912, Priority: 12, Plans: [{ TreatPlanNum: 2, ProcNums: [1, 2] }] });
  expect(save?.headers.get("Idempotency-Key")).toBeTruthy();
  expect(save?.headers.get("Openpms-Screen")).toBe("getTreatPlanModule?PatNum=912&Parts=Summary,PreAuths,SavedRows");
  // The screen that came with the save stands, and nothing is read again.
  expect(result.current.reading.screen?.TreatPlans[0]?.Rows?.[0]?.Priority).toBe(12);
  expect(reads()).toHaveLength(1);

  expect(screen.getByText("2 procedures: 2")).toBeTruthy();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Undo" })));
  await waitFor(() => expect(saves()).toHaveLength(3));
  expect(
    saves()
      .slice(1)
      .map(({ body }) => [body?.Priority, body?.Plans]),
  ).toEqual([
    [11, [{ TreatPlanNum: 2, ProcNums: [1] }]],
    [null, [{ TreatPlanNum: 2, ProcNums: [2] }]],
  ]);
});

test("nothing to change sends nothing", async () => {
  const result = await onPage(() => ({ rows: useRowSaves(912), plans: usePlanSaves(912) }));
  const { rows: ofRows, plans } = result.current.use;
  await act(() => ofRows.setPriority(plan(), rows().slice(0, 1), 11, "1"));
  const same = draftOf({ TreatPlan: null, HasDiscountPlan: false });
  expect(await plans.saveNote(2, { before: "Same", text: "Same", etag: null })).toEqual({ is: "nothing" });
  expect(await plans.saveDraft(2, same, same)).toEqual({ is: "nothing" });
  expect(
    await plans.saveSaved(
      { data: { TreatPlanNum: 5, Heading: "A" }, etag: null },
      {
        DateTP: null,
        Heading: "A",
        Note: "",
        ResponsParty: null,
        UserNumPresenter: null,
        clearsSignatures: false,
        detachesDocument: false,
      },
    ),
  ).toEqual({ is: "nothing" });
  expect(saves()).toEqual([]);
});

test("whether a discount is overwritten the API asks, and the answer goes along", async () => {
  const result = await onPage(() => useRowSaves(912));
  const question = {
    code: "discount_exists",
    text: "This will overwrite current discount values.",
    choices: [
      { value: "Yes", label: "Yes" },
      { value: "No", label: "No" },
    ],
  };
  answer = ({ path, body }) =>
    path !== "/procedurelogs/Discount"
      ? undefined
      : (body as { Answers?: Record<string, string> }).Answers?.discount_exists
        ? json({ Items: [], Warnings: ["1 procedure of an ortho case was skipped."] })
        : no(409, "question", { question });
  let done: Promise<unknown> | undefined;
  act(() => {
    done = result.current.use.discount(plan(), rows(), "10");
  });
  fireEvent.click(await screen.findByRole("button", { name: "Yes" }));
  await act(async () => void (await done));
  expect(saves().map(({ body }) => body?.Answers)).toEqual([{}, { discount_exists: "Yes" }]);
  expect(saves()[1]?.body).toMatchObject({ ProcNums: [1, 2], Percent: 10, ETags: { 1: '"p1"', 2: '"p2"' } });
  expect(screen.getByText(/ortho case was skipped/)).toBeTruthy();
});

test("a save without an answer is not sent again: it says so, and what there is now is read", async () => {
  const result = await onPage(() => useRowSaves(912));
  for (const lost of [() => Promise.reject(new TypeError("Failed to fetch")), () => no(502, "save_in_doubt")]) {
    sent.length = 0;
    answer = ({ path }) => (path === "/treatplans/2/Save" ? lost() : undefined);
    const done = await act(() => result.current.use.savePlan(plan(), rows(), "Now"));
    expect(done).toMatchObject({
      is: "inDoubt",
      title: "It may have been saved",
      text: "The answer was lost. Look whether the saved plan is there before you save again.",
    });
    await waitFor(() => expect(reads()).toHaveLength(1));
    expect(saves()).toHaveLength(1);
  }
});

test("after a lost answer the same goes out as it was, with its key and version, until the API says what became of it", async () => {
  const Body = { Patient: { Strokes: [[[1, 2]]], BoxWidth: 360, BoxHeight: 76 }, ExpectedPatAmt: 0 };
  const window = (Heading: string, version: string, ProcNums: number[] = []) => ({
    PatNum: 912,
    TreatPlan: { TreatPlanNum: 2, TPStatus: "Inactive", Heading, Note: "", TPType: "Insurance" },
    TreatPlanETag: version,
    TreatPlanNumUnassigned: null,
    HasDiscountPlan: false,
    Procedures: ProcNums.map((ProcNum) => ({ ProcNum, TreatPlanNums: [2] })),
  });
  const opened = draftOf(window("Now", '"1"') as never);
  const draft = { ...opened, Heading: "Later" };
  let read = window("Now", '"1"');
  const result = await onPage(() => ({ sign: useSigning(912, []).sign, ...usePlanSaves(912) }));
  const tries: [name: string, run: (at: number) => Promise<unknown>][] = [
    ["a signature", (at) => result.current.use.sign(4, Body, { etag: `"t${at}"` })],
    ["a plan", () => result.current.use.saveDraft(2, opened, draft)],
    ["a new plan", () => result.current.use.createPlan(draft)],
  ];
  for (const [name, run] of tries) {
    sent.length = 0;
    const replies = [
      () => Promise.reject(new TypeError("Failed to fetch")),
      () => no(409, "idempotency_in_progress"),
      () => no(403, "permission_denied"),
      () => json({ TreatPlanNum: 9, DeclinedTreatPlanNums: [] }),
      () => json({ TreatPlanNum: 10, DeclinedTreatPlanNums: [] }),
    ];
    const all = [...replies];
    read = window("Now", '"1"');
    answer = ({ method, path }) =>
      method !== "GET" ? replies.shift()?.() : path.endsWith("/TreatPlanEdit") ? json(read) : undefined;
    const outcomes: unknown[] = [];
    for (const at of all.keys()) {
      outcomes.push(((await act(() => run(at))) as { is: string }).is);
      // What the page reads meanwhile is as the first try has left it.
      if (at === 0) read = window("Later", '"2"', [7]);
      if (at === 3) read = window("Now", '"3"');
    }
    expect([name, outcomes]).toEqual([name, ["inDoubt", "inDoubt", "refused", "done", "done"]]);
    const [first, ...others] = saves().map(({ headers, body }) => ({
      key: headers.get("Idempotency-Key"),
      version: headers.get("If-Match"),
      body,
    }));
    expect(others.slice(0, 3)).toEqual([first, first, first]);
    expect(others[3]?.key).not.toBe(first?.key);
  }
});

test("when the amounts have changed nothing is saved, and the new ones are read", async () => {
  const result = await onPage(() => useRowSaves(912));
  answer = ({ path }) => (path === "/treatplans/2/Save" ? no(409, "plan_changed") : undefined);
  const done = await act(() => result.current.use.savePlan(plan(), rows(), "Now"));
  expect(done).toMatchObject({ is: "refused", code: "plan_changed", title: "The amounts have changed" });
  expect(saves()[0]?.body).toEqual({ Heading: "Now", ProcNums: [1, 2], ExpectedPatAmt: 20 });
  await waitFor(() => expect(reads()).toHaveLength(2));
  answer = ({ path }) => (path === "/treatplans/2/Save" ? json({ TreatPlanNum: 9 }) : undefined);
  expect(await act(() => result.current.use.savePlan(plan(), rows(), "Now"))).toMatchObject({ is: "done", data: 9 });
});

test("deleting asks first, sends the versions that were shown, and says what was left and why", async () => {
  const result = await onPage(() => useRowSaves(912));
  answer = ({ path }) =>
    path === "/procedurelogs/Remove"
      ? json({ Deleted: [1], Skipped: [{ ProcNum: 2, Reason: "Payments", Detail: "" }], AptNumsDeleted: [] })
      : undefined;
  const press = async (name: string) => {
    let done: Promise<boolean> | undefined;
    act(() => {
      done = result.current.use.deleteProcedures(plan(), rows());
    });
    fireEvent.click(await screen.findByRole("button", { name }));
    return act(async () => done);
  };
  expect(await press("Cancel")).toBe(false);
  expect(saves()).toEqual([]);
  expect(await press("Delete")).toBe(true);
  expect(saves()[0]?.body).toEqual({
    ProcNums: [1, 2],
    Source: "TreatmentPlan",
    ETags: { 1: '"p1"', 2: '"p2"' },
  });
  expect(screen.getByText(/with payments attached. 1 item/)).toBeTruthy();
});

test("rows of a saved plan go one by one with their versions, and the first refusal ends it", async () => {
  const result = await onPage(() => useRowSaves(912));
  answer = ({ path }) => (path === "/proctps/50" ? no(409, "plan_signed") : undefined);
  let done: Promise<boolean> | undefined;
  act(() => {
    done = result.current.use.deleteRows(shown, [{ key: 50 }, { key: 51 }]);
  });
  fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
  expect(await act(async () => done)).toBe(false);
  expect(saves().map(({ method, path, headers }) => [method, path, headers.get("If-Match")])).toEqual([
    ["DELETE", "/proctps/50", '"r50"'],
  ]);
  expect(screen.getByText(/The plan is signed. Nothing is saved/)).toBeTruthy();
});

test("rows that were saved without a number each have a key of their own, and nothing is ever sent for one", async () => {
  const bare = (Descript: string, more = {}) => {
    const { ProcTPNum: _, ...row } = savedAnswer(1, { Descript });
    return { ...row, ...more } as ReturnType<typeof savedAnswer>;
  };
  const SavedRows = [bare("One"), bare("Two", { ProcTPNum: 0 }), savedAnswer(50)];
  const keys = rowsOf(shown, planAnswer(4, "Saved", "Old", { SavedRows }), listsFor(), how, false).map(
    (row) => row.key,
  );
  expect(keys).toEqual([-1, -2, 50]);
  const result = await onPage(() => ({ ...useRowSaves(912), ...usePlanSaves(912) }));
  let done: Promise<boolean> | undefined;
  act(() => {
    done = result.current.use.deleteRows(shown, [{ key: 50 }, { key: -1 }]);
  });
  fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
  expect(await act(async () => done)).toBe(false);
  const [first] = SavedRows;
  const changed = { ...rowDraftOf(first as (typeof SavedRows)[number]), Descript: "Another" };
  expect(
    await act(() => result.current.use.saveRow(shown, first as (typeof SavedRows)[number], changed)),
  ).toMatchObject({
    is: "refused",
    title: "This row can't be changed",
  });
  expect(saves()).toEqual([]);
});

test("updating fees is asked first, and shows today", async () => {
  const result = await onPage(() => useRowSaves(912));
  answer = ({ path }) => (path === "/procedurelogs/UpdateFees" ? json({ Items: [], Warnings: [] }) : undefined);
  const onToday = vi.fn();
  let done: Promise<void> | undefined;
  act(() => {
    done = result.current.use.updateFees(plan(), onToday);
  });
  expect(onToday).not.toHaveBeenCalled();
  fireEvent.click(await screen.findByRole("button", { name: "Update Fees" }));
  await act(async () => done);
  expect(onToday).toHaveBeenCalledOnce();
  expect(saves()[0]?.body).toEqual({ PatNum: 912, TreatPlanNum: 2 });
});

test("the note: what somebody else changed beside it stays, and two notes are both shown", async () => {
  const result = await onPage(() => usePlanSaves(912));
  let stored: object = { TreatPlanNum: 2, Heading: "Renamed", Note: "Old" };
  answer = ({ method, headers }) =>
    method === "PUT"
      ? headers.get("If-Match") === '"now"'
        ? json(stored)
        : no(412, "precondition_failed")
      : sent.at(-1)?.path === "/treatplans/2"
        ? json(stored, 200, { ETag: '"now"' })
        : undefined;
  const save = () => act(() => result.current.use.saveNote(2, { before: "Old", text: "Mine", etag: '"t2"' }));
  expect(await save()).toMatchObject({ is: "done" });
  expect(saves().map(({ headers, body }) => [headers.get("If-Match"), body])).toEqual([
    ['"t2"', { Note: "Mine" }],
    ['"now"', { Note: "Mine" }],
  ]);

  sent.length = 0;
  stored = { TreatPlanNum: 2, Note: "Theirs" };
  expect(await save()).toEqual({ is: "conflict", theirs: "Theirs", etag: '"now"' });
  expect(saves()).toHaveLength(1);
  stored = { TreatPlanNum: 2, Note: "Mine" };
  expect(await save()).toEqual({ is: "nothing" });
  stored = { TreatPlanNum: 2, Note: "Old", Signature: "made up" };
  expect(await save()).toMatchObject({ is: "refused", code: "plan_signed" });
});

test("a current plan is read right before it is saved, and when that can't be done nothing is sent", async () => {
  const result = await onPage(() => usePlanSaves(912));
  const window = {
    PatNum: 912,
    TreatPlan: { TreatPlanNum: 2, TPStatus: "Inactive", Heading: "Now", Note: "", TPType: "Insurance" },
    TreatPlanETag: '"edit"',
    TreatPlanNumUnassigned: null,
    HasDiscountPlan: false,
    Procedures: [],
  };
  answer = ({ path }) =>
    path === "/treatplans/2/Edit" ? json({}) : path.endsWith("/TreatPlanEdit") ? json(window) : undefined;
  const opened = draftOf(window as never);
  const draft = { ...opened, Heading: "Later" };
  expect(await act(() => result.current.use.saveDraft(2, opened, draft))).toMatchObject({ is: "done" });
  expect(saves().map(({ headers, body }) => [headers.get("If-Match"), body])).toEqual([
    ['"edit"', { Heading: "Later", ProcNums: [] }],
  ]);
  sent.length = 0;
  answer = ({ path }) =>
    path.endsWith("/TreatPlanEdit") ? Promise.reject(new TypeError("Failed to fetch")) : undefined;
  expect(await act(() => result.current.use.saveDraft(2, opened, draft))).toMatchObject({ is: "refused" });
  expect(saves()).toEqual([]);
});

test("the plans are brought in step once for an opening, and only as of today", async () => {
  shown = { ...shown, IsInStep: false };
  answer = ({ path }) =>
    path === "/treatplans/Synchronize"
      ? withScreen({ Changed: true, EstimatesProblem: "No estimate." }, shown)
      : undefined;
  const { rerender, result } = renderHook(({ today }) => useInStep(912, useScreen(912, null).screen, today), {
    wrapper,
    initialProps: { today: "2026-12-30" },
  });
  await waitFor(() => expect(reads()).toHaveLength(1));
  expect(saves()).toEqual([]);
  rerender({ today: "2026-12-31" });
  await waitFor(() => expect(saves()).toHaveLength(1));
  expect(saves()[0]?.body).toEqual({ PatNum: 912, StoreEstimates: true });
  await waitFor(() => expect(result.current).toBe("No estimate."));
  // It still says that it isn't in step: it is not tried again and again.
  await act(async () => rerender({ today: "2026-12-31" }));
  expect(saves()).toHaveLength(1);
});

const state = (ProcNum: number, State: string) => ({ ProcNum, PatNum: 912, State, Decision: "Yes" });

test("what was decided stands at once; what went out meanwhile is read again", async () => {
  const list = (...Items: object[]) => json({ Items, Next: null, ServerDateTime: new Date().toISOString() });
  answer = ({ path }) =>
    path.endsWith("/Decide")
      ? list(state(2, "Waiting"))
      : path === "/workflow/predeterminations"
        ? list(state(1, "Sent"))
        : undefined;
  const result = await onPage(() => ({ list: usePredeterminations(912), ...useDecide(912) }));
  await waitFor(() => expect(result.current.use.list.states?.size).toBe(1));
  await act(async () => void (await result.current.use.decide("Yes", [2])));
  expect(saves()[0]?.body).toEqual({ PatNum: 912, ProcNums: [2], Decision: "Yes" });
  // The API refuses this save when it is asked for a screen.
  expect(saves()[0]?.headers.get("Openpms-Screen")).toBeNull();
  await waitFor(() => expect([...(result.current.use.list.states?.keys() ?? [])]).toEqual([1, 2]));
  const asked = () => sent.filter((one) => one.path === "/workflow/predeterminations").length;
  expect(asked()).toBe(1);
  answer = ({ path }) =>
    path.endsWith("/Decide")
      ? no(409, "already_sent")
      : path === "/workflow/predeterminations"
        ? list(state(2, "Sent"))
        : undefined;
  await act(async () => void (await result.current.use.decide("No", [2])));
  await waitFor(() => expect(asked()).toBe(2));
});

test("a signature goes with the version that was read, and says what it did to the other plans", async () => {
  const saved = planAnswer(5, "Saved", "Filling on 14", { SavedRows: [savedAnswer(50)] });
  shown = { ...shown, TreatPlans: [planned(), saved] };
  const result = await onPage(() => useSigning(912, shown.TreatPlans));
  answer = ({ path }) => (path === "/treatplans/4/Sign" ? json({ DeclinedTreatPlanNums: [5] }) : undefined);
  let said: unknown;
  const Body = { Patient: { Strokes: [[[1, 2]]], BoxWidth: 360, BoxHeight: 76 }, ExpectedPatAmt: 0 };
  await act(
    async () =>
      void (await result.current.use.sign(4, Body, { etag: '"t4"' }).then((done) => {
        said = done;
      })),
  );
  expect(saves()[0]?.headers.get("If-Match")).toBe('"t4"');
  expect(saves()[0]?.body).toEqual(Body);
  expect(said).toMatchObject({ is: "done", data: { kind: "done", lines: ["Signed", "Declined: Filling on 14"] } });
  answer = ({ path }) => (path === "/treatplans/4/Sign" ? no(409, "signature_changed") : undefined);
  expect(await act(() => result.current.use.sign(4, Body, { etag: '"t4"' }))).toMatchObject({
    is: "refused",
    title: "Someone else signed or changed this plan just now",
  });
});

test("a missing permission is named when only the API knew of it", async () => {
  const result = await onPage(() => usePlanSaves(912));
  answer = ({ method }) =>
    method === "DELETE" ? no(403, "not_granted", { Permissions: ["TreatPlanEdit"] }) : undefined;
  let done: ReturnType<typeof result.current.use.deletePlan> | undefined;
  act(() => {
    done = result.current.use.deletePlan(planAnswer(5, "Saved", "Shown"), '"t5"');
  });
  expect(await screen.findByText(/Nothing brings the plan back/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
  expect(await act(async () => done)).toMatchObject({
    is: "refused",
    text: 'You need the permission "Edit Treatment Plan".',
  });
});
