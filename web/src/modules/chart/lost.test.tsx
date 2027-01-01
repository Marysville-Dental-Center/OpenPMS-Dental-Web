// SPDX-License-Identifier: AGPL-3.0-or-later
// Each save of the Chart when its answer is lost, or the first try is still running: nobody is told that nothing was saved, and the same once
// more goes with the same key, so that the API does it once.
import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { setSession } from "../../api/client";
import { newMemory } from "../../app/data";
import { NoticeProvider } from "../../app/notice";
import { AskProvider } from "../../ui/Dialog";
import { Today } from "../../ui/dates";
import { useActs } from "./acts/useActs";
import { useDrawings } from "./draw/useDrawings";
import { useEntering } from "./enter/useEntering";
import { moved } from "./marks/marks";
import { useToothMarks } from "./marks/useToothMarks";
import { useSignNotes } from "./note/signing";
import { type GroupWindow, useGroupNotes } from "./note/useGroupNotes";
import { useNoteSaves } from "./note/useNoteSaves";
import type { Planned, PlannedLine } from "./planned/planned";
import { usePlanned } from "./planned/usePlanned";
import { codes, linesOf, makeLists, other, PatNum, procedure, today } from "./testing";
import { TestServer } from "./testServer";
import { useViewSaves } from "./views/useViewSaves";
import { newView } from "./views/view";

// Every question is answered with Yes: here it is about what comes after.
vi.mock("../../ui/Dialog", async (original) => ({
  ...(await original<typeof import("../../ui/Dialog")>()),
  useAsk: () => () => Promise.resolve(true),
}));

const lists = makeLists();
const rows = linesOf([
  procedure(codes.crown, "TP", { ETag: '"a"' }, { ObjectNum: 21 }),
  procedure(codes.filling, "TP", { ETag: '"b"' }, { ObjectNum: 22 }),
]);
const only = (...all: Parameters<typeof other>) => linesOf([other(...all)]);
const first = <T,>(all: readonly T[]): T => all[0] as T;
const planned = (AptNum: number): Planned => ({
  AptNum,
  ItemOrder: AptNum,
  Pattern: "XX",
  Note: "",
  ProcDescript: "",
  Procs: [],
});
const all = [planned(1), planned(2)];
const line = { planned: planned(1), procedures: "first" } as PlannedLine;
const Signature = { Strokes: [[[1, 1]]], BoxWidth: 362, BoxHeight: 79 };
const window: GroupWindow = {
  ProcNum: 14,
  PatNum,
  ProcNums: [21],
  ProcDate: today,
  ProvNum: 1,
  Note: "One visit",
  ProcNoteNum: 501,
  ETag: '"g"',
} as unknown as GroupWindow;
const draft = { note: "Another", day: null, provider: null, procNums: [21] };

/** A hook with its saves, one of them, and where it goes. */
const saving = <T,>(name: string, path: string, hook: () => T, save: (acts: T) => Promise<unknown>) => ({
  name,
  path,
  hook: hook as () => unknown,
  save: save as (acts: unknown) => Promise<unknown>,
});
const wrappers = [
  saving(
    "Enter Treatment",
    "POST /procedurelogs/Batch",
    () => useEntering(PatNum, lists),
    (to) => to.enter([{ CodeNum: codes.crown, TeethSelected: ["14"] }] as never, { ProcStatus: "TP" } as never),
  ),
  saving("Set Complete", "POST /procedurelogs/ChangeStatus", useActs, (to) => to.setStatus(rows, "C", null, lists)),
  saving("an appointment complete", "POST /appointments/5/Complete", useActs, (to) =>
    to.completeAppointment(first(only("Appointment", { ObjectNum: 5 }))),
  ),
  saving("Task done", "POST /tasks/6/Done", useActs, (to) => to.finishTask(first(only("Task", { ObjectNum: 6 })))),
  saving("Delete", "POST /procedurelogs/Remove", useActs, (to) => to.remove(rows)),
  saving("Edit All", "POST /procedurelogs/EditAll", useActs, (to) =>
    to.editAll({ ProcNums: [21, 22], ProvNum: 2 } as never),
  ),
  saving("Group for Multiple Visits", "POST /procmultivisits/Group", useActs, (to) => to.groupVisits(rows)),
  saving("Ungroup", "POST /procmultivisits/Ungroup", useActs, (to) => to.ungroupVisits(rows, rows)),
  saving("a note", "POST /procedurelogs/14/Note", useNoteSaves, (to) => to.saveNote(14, "Changed", 501)),
  saving("an addition", "POST /procedurelogs/14/Note", useNoteSaves, (to) => to.append(14, "Called", 501, Signature)),
  saving("Sign Note", "POST /procedurelogs/SignNotes", useSignNotes, (to) => to.sign([21], Signature, null)),
  saving(
    "a new group note",
    "POST /procedurelogs/GroupNote",
    () => useGroupNotes(PatNum),
    (to) => to.create({ ...draft, joined: [] }, [21]),
  ),
  saving(
    "a group note",
    "POST /procedurelogs/14/GroupNote",
    () => useGroupNotes(PatNum),
    (to) => to.save(window, draft),
  ),
  saving(
    "a group note deleted",
    "DELETE /procedurelogs/14/GroupNote",
    () => useGroupNotes(PatNum),
    (to) => to.remove(window),
  ),
  saving(
    "a text on the teeth",
    "POST /toothinitials",
    () => useDrawings(PatNum),
    (to) => to.write("#000000", "look"),
  ),
  saving(
    "a stroke",
    "POST /toothinitials",
    () => useDrawings(PatNum),
    (to) =>
      to.draw("#000000", [
        { x: 1, y: 2 },
        { x: 3, y: 4 },
      ]),
  ),
  saving(
    "another color",
    "PUT /toothinitials/31",
    () => useDrawings(PatNum),
    (to) => to.recolor(31, "#c00000"),
  ),
  saving(
    "a drawing erased",
    "DELETE /toothinitials/31",
    () => useDrawings(PatNum),
    (to) => to.erase(31),
  ),
  saving("a prescription deleted", "DELETE /rxpats/41", useActs, (to) =>
    to.remove(only("Rx", { ObjectNum: 41, Rx: { RxType: "Rx", Drug: "Made up" } })),
  ),
  saving("a sheet deleted", "DELETE /sheets/42", useActs, (to) =>
    to.remove(only("Sheet", { ObjectNum: 42, Sheet: { Description: "Made up" } as never })),
  ),
  saving(
    "a movement",
    "POST /toothinitials/SetMarks",
    () => useToothMarks(PatNum),
    (to) => to.mark(moved(["3"], "ShiftM", 1)),
  ),
  saving(
    "a new planned appointment",
    "POST /appointments/Planned",
    () => usePlanned(PatNum, all),
    (to) => to.create([21], ""),
  ),
  saving(
    "a planned appointment deleted",
    "POST /appointments/Remove",
    () => usePlanned(PatNum, all),
    (to) => to.remove([line]),
  ),
  saving(
    "their order",
    "POST /appointments/Planned/Reorder",
    () => usePlanned(PatNum, all),
    (to) => to.move(1, 2),
  ),
  saving(
    "planned ones done",
    "POST /appointments/Planned/Done",
    () => usePlanned(PatNum, all),
    (to) => to.setDone(true),
  ),
  saving("a chart view", "POST /chartviews/Save", useViewSaves, (to) =>
    to.save({ ...newView(), name: "Made up" }, null),
  ),
];

let server: TestServer;
beforeEach(() => {
  server = new TestServer();
  // The version is read right before.
  for (const one of ["toothinitials/31", "rxpats/41", "sheets/42", "appointments/5"])
    server.answer(`GET /${one}`, { body: {}, etag: '"v1"' });
  memory = newMemory();
  vi.stubGlobal("fetch", server.fetch);
  setSession({ CsrfToken: "secret" } as never);
});
afterEach(() => {
  cleanup();
  setSession(null);
  vi.unstubAllGlobals();
});

let memory: QueryClient;
function Around({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={memory}>
      <Today value={today}>
        <NoticeProvider>
          <AskProvider>{children}</AskProvider>
        </NoticeProvider>
      </Today>
    </QueryClientProvider>
  );
}
const open = <T,>(hook: () => T) => renderHook(hook, { wrapper: Around });
const keys = () => server.saves.map(({ headers }) => headers.get("Idempotency-Key"));
const said = () => screen.getAllByRole("status")[0]?.textContent ?? "";

describe.each(wrappers)("$name", ({ path, hook, save }) => {
  test.each([
    ["the answer is lost", "lost" as const],
    ["the first try is still running", "idempotency_in_progress"],
  ])("%s", async (_, what) => {
    server.answer(path, what === "lost" ? "lost" : server.refuse(what), { status: 404, body: { code: "not_found" } });
    const { result } = open(hook);
    await act(async () => void (await save(result.current)));
    const isDeletion = path.startsWith("DELETE ");
    // One that is done says so, or its line is gone.
    if (!isDeletion) await waitFor(() => expect(said()).not.toBe(""));
    expect(said()).not.toMatch(/nothing was saved/i);
    expect(said()).not.toContain("undefined");
    // What became of a deletion the page has found out by itself by then, with the very same request.
    if (!isDeletion) await act(async () => void (await save(result.current)));
    await waitFor(() => expect(server.saves).toHaveLength(2));
    expect(server.saves.map((one) => `${one.method} ${one.path}`)).toEqual([path, path]);
    expect(keys()[0]).toBeTruthy();
    expect(keys()[1]).toBe(keys()[0]);
  });
});

test("an addition is the same one, though the note has another number since it was read again", async () => {
  const path = "POST /procedurelogs/14/Note";
  server.answer(path, "lost", { body: { Saved: true } }, { body: { Saved: true } });
  const { result } = open(useNoteSaves);
  await act(async () => void (await result.current.append(14, "Called", 501)));
  await act(async () => void (await result.current.append(14, "Called", 502)));
  expect(keys()[1]).toBe(keys()[0]);
  // It is done. The same words once more are another addition.
  await act(async () => void (await result.current.append(14, "Called", 502)));
  expect(keys()[2]).not.toBe(keys()[0]);
});

test("what was said to a question goes along, and nobody is asked again", async () => {
  const path = "POST /procedurelogs/ChangeStatus";
  const choices = [
    { value: "Yes", label: "Yes" },
    { value: "No", label: "No" },
  ];
  const question = server.refuse("question", { question: { code: "made_up", text: "Made up?", choices } });
  server.answer(path, question, "lost", { body: { Items: [], Warnings: [] } });
  const { result } = open(useActs);
  // Answered with Yes, and then the answer of the save is lost.
  await act(async () => void (await result.current.setStatus(rows, "C", null, lists)));
  await act(async () => void (await result.current.setStatus(rows, "C", null, lists)));
  expect(server.saves.map(({ body }) => (body as { Answers: object }).Answers)).toEqual([
    {},
    { made_up: "Yes" },
    { made_up: "Yes" },
  ]);
  expect(keys()[1]).not.toBe(keys()[0]);
  expect(keys()[2]).toBe(keys()[1]);
});
