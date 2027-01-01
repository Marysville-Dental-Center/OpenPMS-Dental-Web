// SPDX-License-Identifier: AGPL-3.0-or-later
// Dictate at the group notes: where it is offered, where the words go, and when a dictation is done. Speaking itself is tested in app/dictation.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { DictationProps } from "../../../app/dictation/DictationPanel";
import { giveSizes } from "../../../ui/testing";
import { codes, makeChart, PatNum, procedure, today } from "../testing";
import { closeChart, openChart, TestServer } from "../testServer";

giveSizes();

/** In its place: a panel whose words are written out already. */
vi.mock("../../../app/dictation/DictationPanel", () => ({
  DictationPanel: ({ place, where, onInsert, onClose }: DictationProps) => (
    <aside aria-label="Dictation">
      <p>{`${place.Window} ${place.Keys?.ProcNum ?? "new"}: ${where}`}</p>
      <button
        type="button"
        onClick={() => {
          onInsert({ JobNum: 77, DraftKind: null, text: "opened at the front" });
          onClose();
        }}
      >
        Add to Note
      </button>
    </aside>
  ),
}));

const note = { ProcNoteNum: 501, EntryDateTime: "2026-05-04T10:00:00", UserNum: 1, Note: "One visit" };
const done = procedure(codes.filling, "C", { ToothNum: "3", Surf: "MO" }, { ObjectNum: 11 });
const group = procedure(
  codes.group,
  "EC",
  { GroupProcNums: [11], Notes: [note] },
  { ObjectNum: 14, Date: "2026-05-05" },
);
const groupWindow = (more = {}) => ({
  ...{ ProcNum: 14, PatNum, ProcNums: [11], ProcDate: "2026-05-05", ProvNum: 1, IsLocked: false, Note: "One visit" },
  ...{ ProcNoteNum: 501, UserNum: 1, EntryDateTime: "2026-05-05T10:00:00", IsSigned: false, IsSigned2: false },
  ...{ ETag: '"g1"', ProcStatus: "EC", DateEntryC: "2026-05-05" },
  Procedures: [{ ProcNum: 11, ProcStatus: "C" }],
  ...more,
});
const readNote = "GET /procedurelogs/14/GroupNote";
const saveNote = "POST /procedurelogs/14/Note";
const accepted = "POST /speech/jobs/77/Accept";

let server: TestServer;
beforeEach(() => {
  server = new TestServer();
  server.permissions = [
    ...["ProcedureNoteFull", "ProcedureNoteUser", "ProcCompleteNote", "ProcCompleteEdit", "ProcExistingEdit"],
    ...["ProcDelete", "GroupNoteEditSigned", "SpeechDictate"],
  ].map((PermType) => ({ PermType }) as (typeof server.permissions)[number]);
  server.chart = makeChart({ ProgressNotes: [done, group] });
  server.answer(readNote, { body: groupWindow() });
  server.answer(saveNote, { body: { Saved: true, ProcNote: null } });
  server.answer(accepted, { body: {} });
  server.answer("GET /settings/values", { body: { Part: "Speech", Values: { "Speech.Enabled": true } } });
  takes(true);
});
afterEach(closeChart);

const takes = (is: boolean) => {
  const resource = (Path: string, Features: string[]) => ({ Path, Since: "1.0", Features });
  const Resources = [
    resource("/procedurelogs", ["ProcedurePicks"]),
    ...(is ? [resource("/speech/recordings", ["TakesRecordings"])] : []),
  ];
  const Parts = [{ Name: "patient", Resources }];
  server.answer("GET /capabilities", { body: { TimeZone: "America/Los_Angeles", Parts } });
};
const panel = (name: string) => screen.findByRole("complementary", { name });
const press = (name: string, place: HTMLElement) => fireEvent.click(within(place).getByRole("button", { name }));
const openNote = async () => {
  await openChart(server);
  const list = screen.getByRole("treegrid", { name: "Progress Notes" });
  fireEvent.doubleClick(within(list).getByText("Group Note"));
  await screen.findByText("Procedures");
  return panel("Group Note");
};
const field = (place: HTMLElement) => within(place).getByRole("textbox", { name: "Notes" }) as HTMLTextAreaElement;
const sent = (what: string) => server.saves.filter(({ method, path }) => `${method} ${path}` === what);

test("in the panel: the words go in where the cursor was, and the dictation is done once the note is saved", async () => {
  const open = await openNote();
  const text = field(open);
  text.setSelectionRange(3, 3);
  fireEvent.select(text);
  press("Dictate", open);
  const dictation = await panel("Dictation");
  expect(dictation.textContent).toContain("FormProcGroup 14: Group note, 05/05/2026");
  press("Add to Note", dictation);
  const again = await panel("Group Note");
  expect(field(again).value).toBe("One opened at the front visit");
  expect(sent(accepted)).toEqual([]);
  press("Save Notes", again);
  await waitFor(() => expect(sent(accepted).map(({ body }) => body)).toEqual([{ DraftKind: null }]));
  expect(sent(saveNote).map(({ body }) => body)).toEqual([
    { Note: "One opened at the front visit", ProcNoteNumSeen: 501 },
  ]);
});

test("when a colleague's note is kept in place of mine, the dictation whose words are in no note waits on", async () => {
  const question = { code: "note_merge", text: "", choices: [] };
  const asks = { status: 409, body: { type: "", title: "", status: 409, code: "question", question } };
  server.answer(saveNote, asks, { body: { Saved: false, ProcNote: null } });
  const open = await openNote();
  press("Dictate", open);
  press("Add to Note", await panel("Dictation"));
  server.answer(readNote, { body: groupWindow({ Note: "Theirs, and quite another", ProcNoteNum: 502 }) });
  press("Save Notes", await panel("Group Note"));
  press("Keep Theirs", await panel("Procedure Note Merge"));
  await waitFor(() => expect(sent(saveNote)).toHaveLength(2));
  expect(sent(saveNote)[1]?.body).toMatchObject({ MergeChoice: "KeepTheirs" });
  await new Promise((go) => setTimeout(go, 50));
  expect(sent(accepted)).toEqual([]);
});

test("at a locked note they go into the addition, and its place is another one", async () => {
  server.answer(readNote, { body: groupWindow({ IsLocked: true }) });
  const open = await openNote();
  fireEvent.change(await within(open).findByRole("textbox", { name: "Appended Note" }), {
    target: { value: "Called." },
  });
  press("Dictate", open);
  const dictation = await panel("Dictation");
  expect(dictation.textContent).toContain("FormProcNoteAppend 14");
  press("Add to Note", dictation);
  const addition = within(await panel("Group Note")).getByRole("textbox", { name: "Appended Note" });
  expect((addition as HTMLTextAreaElement).value).toBe("Called. opened at the front");
});

test("with a server that takes no recordings there is no button, and nothing is asked for it", async () => {
  takes(false);
  const open = await openNote();
  expect(within(open).getByRole("button", { name: "Auto Note" })).toBeTruthy();
  expect(within(open).queryByRole("button", { name: "Dictate" })).toBeNull();
  expect(server.asked.some(({ path }) => path.startsWith("/settings") || path.startsWith("/speech"))).toBe(false);
});

test("who may not dictate finds the button closed, with the name of the right", async () => {
  server.permissions = server.permissions.filter(({ PermType }) => PermType !== "SpeechDictate");
  const open = await openNote();
  const button = within(open).getByRole("button", { name: "Dictate" });
  await waitFor(() => expect(button.getAttribute("aria-disabled")).toBe("true"));
  expect(screen.queryByRole("complementary", { name: "Dictation" })).toBeNull();
});

test("the Chart offers to record the visit of today that the practice records, and says what of dictation waits", async () => {
  const visit = (AptNum: number, AptDateTime: string, AppointmentTypeNum: number) => ({
    ...{ AptNum, AptDateTime, AppointmentTypeNum, AptStatus: "Scheduled" as const },
  });
  server.chart = makeChart({
    ProgressNotes: [done, group],
    Appointments: [visit(5, `${today}T09:00:00-08:00`, 2), visit(6, `${today}T10:00:00-08:00`, 3)],
  } as never);
  const Values = {
    ...{ "Speech.Enabled": true, "Speech.DraftsEnabled": true, "Speech.Ambient.Enabled": true },
    ...{ "Speech.Ambient.ConsentText": "Made up", "Speech.Ambient.Announcement": "Made up" },
    "Speech.Ambient.AppointmentTypes": [3],
  };
  server.answer("GET /settings/values", { body: { Part: "Speech", Values } });
  await openChart(server);
  const more = () => fireEvent.click(screen.getByRole("button", { name: "More for the Chart" }));
  await waitFor(() => {
    if (!screen.queryByRole("menu")) more();
    screen.getByRole("menuitem", { name: "Record Visit..." });
  });
  const waiting = screen.getByRole("menuitem", { name: /^Visit Summary/ });
  expect(waiting.textContent).toContain("This comes with a later version of the server.");
  fireEvent.click(screen.getByRole("menuitem", { name: "Record Visit..." }));
  await panel("Record Visit");
});
