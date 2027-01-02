// SPDX-License-Identifier: AGPL-3.0-or-later
// Which reads the page makes, what each card shows meanwhile, and a task that is done: against a made-up web server.
import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { PracticeTime } from "../../app/clock";
import { newMemory, takeChange } from "../../app/data";
import { NoticeProvider } from "../../app/notice";
import type { Permission } from "../../app/rights";
import { Today } from "../../ui/dates";
import {
  accountAnswer,
  commlog,
  covered,
  formsAnswer,
  insuranceAnswer,
  listsAnswer,
  task,
  timesAnswer,
  today,
  visit,
  visitsAnswer,
} from "./invented";
import { type Overview, useOverview } from "./reading";
import { useFinish } from "./useFinish";

type Said = unknown | Response | Promise<Response>;
const all: readonly Permission[] = ["AccountModule", "AppointmentsModule", "ChartModule", "FamilyModule", "TPModule"];
let granted: readonly Permission[];
let answers: Record<string, Said>;
const asked: { method: string; path: string; query: URLSearchParams; headers: Headers }[] = [];

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const refused = (status: number, code: string, more = {}) =>
  json({ type: "", title: "No", status, code, ...more }, status);

const of = (path: string) => asked.filter((one) => one.path === path);
/** The reads that count as an opening of the patient: those of the modules, not marked as made by the page itself. */
const openings = () =>
  asked.filter(({ path, headers }) => /^\/\w+modules\//.test(path) && !headers.has("Openpms-Background"));

let memory: QueryClient;
beforeEach(() => {
  asked.length = 0;
  granted = all;
  memory = newMemory();
  memory.setDefaultOptions({ queries: { ...memory.getDefaultOptions().queries, retry: false } });
  answers = {
    "/patients/912/AppointmentsShown": visitsAnswer([visit(4)]),
    "/appointments/4": timesAnswer(4, { Confirmed: 21, DateTimeArrived: "2026-12-31T08:52:00-08:00" }),
    "/labcases": { Items: [{ LabCaseNum: 1, DateTimeRecd: "2026-12-28T10:00:00-08:00" }], Next: null },
    "/accountmodules/912": accountAnswer([]),
    "/familymodules/912": { PatNum: 912, DiscountPlanSub: {}, DiscountPlan: { Description: "Sample plan" } },
    "/patplans/Summary": insuranceAnswer(covered(1)),
    "/commlogs": { Items: [commlog(1, "2026-12-29T16:10:00-08:00", { Mode_: "Text" })], Next: null },
    "/forms/due": formsAnswer({ EFormDefNum: 1, Description: "Sample history", IsDue: true, Reason: "Once" }),
    "/tasks": { Items: [task(5)], Next: null },
    "/referencedata": listsAnswer(),
    "/capabilities": { TimeZone: "America/Los_Angeles" },
  };
  vi.stubGlobal("fetch", async (address: string, { method, headers }: { method: string; headers: Headers }) => {
    const url = new URL(address, "http://x");
    const path = url.pathname.replace("/api/v1", "");
    asked.push({ method, path, query: url.searchParams, headers });
    if (path === "/auth/me") return json({ Permissions: granted.map((PermType) => ({ PermType })) });
    const said = await answers[path];
    if (said === undefined) return refused(404, "not_found");
    return said instanceof Response ? said.clone() : json(said);
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const Around = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={memory}>
    <PracticeTime>
      <Today value={today}>
        <NoticeProvider>{children}</NoticeProvider>
      </Today>
    </PracticeTime>
  </QueryClientProvider>
);
const open = (PatNum = 912) =>
  renderHook(({ number }) => useOverview(number), { wrapper: Around, initialProps: { number: PatNum } });

const cards = ({ refusal: _, ...rest }: Overview) =>
  Object.fromEntries(Object.entries(rest).map(([name, card]) => [name, card?.is]));
const settled = (now: () => Overview) =>
  waitFor(() => {
    expect(Object.values(cards(now()))).not.toContain("Reading");
    const { activity } = now();
    if (activity.is === "There") expect(activity.facts.gaps.map(({ card }) => card.is)).not.toContain("Reading");
  });

test("everything is there, and the patient was opened once", async () => {
  const { result } = open();
  await settled(() => result.current);
  const { visit, status, lab, balance, insurance, activity, forms, tasks, family } = result.current;
  expect(visit).toMatchObject({ is: "There", facts: { next: { when: "Today, 9:00 AM" } } });
  expect(status).toEqual({ is: "There", facts: { text: "Arrived 8:52 AM", isWaiting: true } });
  expect(lab).toMatchObject({ is: "There", facts: [{ text: "Lab Received" }] });
  expect(balance).toMatchObject({ is: "There", facts: { balance: "$212.40" } });
  expect(insurance).toMatchObject({ is: "There", facts: { coverages: [{ order: "Primary" }], discountPlan: null } });
  expect(activity).toMatchObject({ is: "There", facts: { rows: [{ title: "Arrived" }, { title: "Text" }], gaps: [] } });
  expect(forms).toMatchObject({ is: "There", facts: [{ title: "Sample history" }] });
  expect(tasks).toMatchObject({ is: "There", facts: [{ TaskNum: 5 }] });
  expect(family).toMatchObject({ is: "There", facts: [{ name: "Jay Demo" }] });
  expect(openings().map(({ path }) => path)).toEqual(["/accountmodules/912"]);
  expect(of("/familymodules/912")).toHaveLength(0);
  expect(of("/accountmodules/912")[0]?.query.get("DateFrom")).toBe("2025-12-31");
  expect(of("/forms/due").map(({ query }) => query.get("AptNum"))).toEqual(["4"]);
});

test("a card that waits or fails holds up no other, and can be tried again", async () => {
  let answer: (said: Response) => void = () => {};
  answers["/patplans/Summary"] = new Promise<Response>((done) => {
    answer = done;
  });
  answers["/accountmodules/912"] = refused(500, "internal");
  const { result } = open();
  await waitFor(() => expect(result.current.balance.is).toBe("Failed"));
  await waitFor(() => expect(result.current.family.is).toBe("There"));
  expect(result.current.insurance?.is).toBe("Reading");
  const { activity, balance } = result.current;
  await waitFor(() => expect(result.current.activity.is).toBe("There"));
  expect(activity).toMatchObject({ facts: { gaps: [{ card: { is: "Failed" } }] } });
  act(() => answer(json(insuranceAnswer())));
  await waitFor(() => expect(result.current.insurance).toMatchObject({ is: "There", facts: { coverages: [] } }));
  answers["/accountmodules/912"] = accountAnswer([]);
  act(() => balance.is === "Failed" && balance.retry());
  await waitFor(() => expect(result.current.balance.is).toBe("There"));
});

test("without Account Module the card names it, nothing is asked for it, and Family opens the patient", async () => {
  granted = ["FamilyModule", "AppointmentsModule"];
  const { result } = open();
  await settled(() => result.current);
  expect(result.current.balance).toEqual({ is: "NotAllowed", needs: ["Account Module"] });
  expect(result.current.activity).toMatchObject({
    is: "There",
    facts: { gaps: [{ card: { is: "NotAllowed", needs: ["Account Module"] } }] },
  });
  expect(result.current.insurance).toMatchObject({ facts: { discountPlan: { name: "Sample plan" } } });
  expect(of("/accountmodules/912")).toHaveLength(0);
  expect(openings().map(({ path }) => path)).toEqual(["/familymodules/912"]);
});

test("without Account Module and Family Module the page is closed, and nothing of the patient is asked", async () => {
  for (const others of [["AppointmentsModule", "ChartModule", "TPModule", "ImagingModule"], []] as Permission[][]) {
    memory.clear();
    asked.length = 0;
    granted = others;
    const { result, unmount } = open();
    await waitFor(() => expect(result.current.refusal).not.toBeNull());
    expect(result.current.refusal).toEqual({
      title: "You may not do this",
      text: 'You need the permission "Account Module" or "Family Module".',
    });
    // The lists have come by then, and whatever would wait for them has had its turn.
    await waitFor(() => expect(memory.isFetching()).toBe(0));
    await act(async () => {});
    expect(new Set(Object.values(cards(result.current)))).toEqual(new Set(["Reading"]));
    expect(new Set(asked.map(({ path }) => path))).toEqual(new Set(["/auth/me", "/capabilities", "/referencedata"]));
    unmount();
  }
});

test("nothing of the patient is asked before the permissions are known", async () => {
  let answer: (said: Response) => void = () => {};
  const made = fetch;
  vi.stubGlobal("fetch", (address: string, options: { method: string; headers: Headers }) =>
    address.includes("/auth/me")
      ? new Promise<Response>((done) => {
          answer = done;
        })
      : made(address, options),
  );
  const { result } = open();
  await waitFor(() => expect(of("/referencedata").length).toBeGreaterThan(0));
  await act(async () => {});
  expect(result.current.refusal).toBeNull();
  expect(asked.filter(({ path }) => !/capab|refer/.test(path))).toEqual([]);
  act(() => answer(json({ Permissions: [{ PermType: "AccountModule" }] })));
  await waitFor(() => expect(of("/patients/912/AppointmentsShown")).toHaveLength(1));
});

test("where any one of several permissions is enough, all are named", async () => {
  granted = ["AccountModule"];
  const { result } = open();
  await settled(() => result.current);
  expect(cards(result.current)).toEqual({
    visit: "There",
    status: "NotAllowed",
    lab: "NotAllowed",
    balance: "There",
    insurance: "There",
    activity: "There",
    forms: "NotAllowed",
    tasks: "There",
    family: "There",
  });
  expect(result.current.status).toEqual({ is: "NotAllowed", needs: ["Appointments Module", "Chart Module"] });
  expect([...of("/appointments/4"), ...of("/labcases"), ...of("/forms/due")]).toHaveLength(0);
});

test("what the API refuses is not shown, whatever the page thought", async () => {
  answers["/commlogs"] = refused(403, "not_granted", { Permissions: ["ChartModule"] });
  const { result } = open();
  await settled(() => result.current);
  expect(result.current.activity).toMatchObject({
    facts: { rows: [{ title: "Arrived" }], gaps: [{ what: "Commlogs", card: { needs: ["Chart Module"] } }] },
  });
});

test("without a visit to come nothing is asked about one; when visits can't be read, forms still are", async () => {
  answers["/patients/912/AppointmentsShown"] = visitsAnswer([]);
  const { result, unmount } = open();
  await settled(() => result.current);
  expect(result.current.status).toEqual({ is: "There", facts: null });
  expect(result.current.lab).toEqual({ is: "There", facts: [] });
  expect([...of("/appointments/0"), ...of("/labcases")]).toHaveLength(0);
  expect(of("/forms/due").map(({ query }) => query.get("AptNum"))).toEqual([null]);
  unmount();
  memory.clear();
  asked.length = 0;
  answers["/patients/912/AppointmentsShown"] = refused(500, "internal");
  const again = open();
  await settled(() => again.result.current);
  expect(cards(again.result.current)).toMatchObject({ visit: "Failed", status: "Failed", forms: "There" });
  expect(of("/forms/due")).toHaveLength(1);
});

test("nobody is shown when the patient is archived, deleted or not there", async () => {
  const see = async (said: Said) => {
    memory.clear();
    answers["/patients/912/AppointmentsShown"] = said;
    const { result, unmount } = open();
    await waitFor(() => expect(result.current.refusal).not.toBeNull());
    const { refusal, balance, family } = result.current;
    unmount();
    expect([balance.is, family.is]).toEqual(["Reading", "Reading"]);
    return refusal;
  };
  expect((await see(refused(403, "patient_archived")))?.text).toContain("permission");
  expect((await see(refused(404, "not_found")))?.title).toBe("There is no such patient");
  const gone = visitsAnswer([]);
  expect((await see({ ...gone, Patient: { ...gone.Patient, PatStatus: "Deleted" } }))?.title).toBe(
    "This patient was deleted",
  );
});

test("another patient shows nothing of the one before", async () => {
  const { result, rerender } = open();
  await settled(() => result.current);
  answers["/patients/913/AppointmentsShown"] = new Promise<Response>(() => {});
  answers["/accountmodules/913"] = new Promise<Response>(() => {});
  answers["/patplans/Summary"] = new Promise<Response>(() => {});
  answers["/commlogs"] = new Promise<Response>(() => {});
  answers["/tasks"] = new Promise<Response>(() => {});
  rerender({ number: 913 });
  expect(new Set(Object.values(cards(result.current)))).toEqual(new Set(["Reading"]));
});

test("a colleague's commlog about this patient is read by itself, one about somebody else isn't", async () => {
  const { result } = open();
  await settled(() => result.current);
  const change = (Type: string, PatNum: number, EventNum: number) =>
    act(() =>
      takeChange(memory, { EventNum, Type, PatNum, DateTime: "2026-12-31T18:00:00Z" } as unknown as Parameters<
        typeof takeChange
      >[1]),
    );
  change("commlog.created", 500, 1);
  expect(of("/commlogs")).toHaveLength(1);
  change("commlog.created", 912, 2);
  await waitFor(() => expect(of("/commlogs")).toHaveLength(2));
  await waitFor(() => expect(of("/accountmodules/912")).toHaveLength(2));
  // Read by the page itself: no second opening, and nobody was active.
  expect(of("/commlogs")[1]?.headers.get("Openpms-Background")).toBe("true");
  expect(openings()).toHaveLength(1);
  expect(of("/patplans/Summary")).toHaveLength(1);
});

// ---- A task is done ------------------------------------------------------------------------------------------------------------------

function Tasks() {
  const { tasks } = useOverview(912);
  const { finish } = useFinish();
  if (tasks.is !== "There") return null;
  return tasks.facts.map((one) => (
    <button key={one.TaskNum} type="button" onClick={() => void finish(one)}>
      {one.title}
    </button>
  ));
}

test("a task is done with one click and can be opened again", async () => {
  answers["/tasks/5/Done"] = { TaskNum: 5, TaskStatus: "Done", NextTaskNum: null };
  answers["/tasks/5/Reopen"] = { TaskNum: 5, TaskStatus: "Viewed" };
  render(<Tasks />, { wrapper: Around });
  const button = await screen.findByRole("button", { name: "Copy the new insurance card" });
  answers["/tasks"] = { Items: [], Next: null };
  fireEvent.click(button);
  await screen.findByText("Copy the new insurance card: done");
  await waitFor(() => expect(screen.queryByRole("button", { name: "Copy the new insurance card" })).toBeNull());
  expect(of("/tasks/5/Done")[0]?.headers.get("Idempotency-Key")).toBeTruthy();
  answers["/tasks"] = { Items: [task(5)], Next: null };
  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  await screen.findByText("Copy the new insurance card: open again");
  expect(of("/tasks/5/Reopen")).toHaveLength(1);
  await screen.findByRole("button", { name: "Copy the new insurance card" });
});

test("a repeating reminder has no way back, and a refusal says why", async () => {
  answers["/tasks/5/Done"] = { TaskNum: 5, TaskStatus: "Done", NextTaskNum: 6 };
  render(<Tasks />, { wrapper: Around });
  const button = await screen.findByRole("button", { name: "Copy the new insurance card" });
  fireEvent.click(button);
  await screen.findByText("Copy the new insurance card: done");
  expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  answers["/tasks/5/Done"] = refused(403, "task_read_only", { Permissions: ["EditReadOnlyTasks"] });
  fireEvent.click(button);
  await screen.findByText(/You may not do this/);
});
