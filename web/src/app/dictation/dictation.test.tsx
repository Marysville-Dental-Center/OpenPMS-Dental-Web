// SPDX-License-Identifier: AGPL-3.0-or-later
// The panels of dictation against made-up answers: from the button at a note to the note, the visit with its consent, and what waits.
import { createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../api/client";
import { Button } from "../../ui/Button";
import { AskProvider } from "../../ui/Dialog";
import { Panel } from "../../ui/Panel";
import { expectNoAxeFaults } from "../../ui/testing";
import { PracticeTime } from "../clock";
import { NoticeProvider } from "../notice";
import { SidePanelProvider, useSidePanel } from "../panel";
import { PatientProvider } from "../patient";
import { SessionGate } from "../session";
import { ConsentLine, consentOf } from "./Consent";
import { brokenOf, brokenWords, Interrupted } from "./Interrupted";
import { fitted, notePlace } from "./jobs";
import { recording } from "./recording";
import { RecordingSign } from "./Sign";
import { rate } from "./sound";
import { useDictation } from "./useDictation";
import { VisitPanel } from "./VisitPanel";
import { DictationsPanel } from "./Waiting";

let sound: (samples: Float32Array) => void = () => {};
const microphone = vi.hoisted(() => ({ isOn: false, asked: 0 }));
vi.mock("./microphone", () => ({
  microphoneTrouble: () => "No microphone",
  listen: async (onSound: typeof sound) => {
    sound = onSound;
    microphone.isOn = true;
    microphone.asked += 1;
    return {
      stop: () => {
        microphone.isOn = false;
      },
    };
  },
}));

const session = {
  ...{ SessionId: "s1", CsrfToken: "c", User: { UserNum: 1, UserName: "Fran Dummy" }, EndsAt: "", IdleMinutes: 20 },
  ...{ Workstation: { Name: "", IsShared: false, HasHelper: false }, Version: "0" },
};
const transcript = "The filling on three has opened at the front.";
const jobOf = (more = {}) => ({
  ...{ JobNum: 77, Kind: "Note", State: "Ready", PatNum: 912, AuthorUserNum: 1, Transcript: transcript, Drafts: [] },
  Place: notePlace("GroupNote", 7),
  ...{ DateTimeCreated: "2026-12-31T18:00:00Z", DateTimeExpires: "2099-01-01T00:00:00Z" },
  ...more,
});
type Reply = { status?: number; body?: unknown };
interface Asked {
  method: string;
  path: string;
  body: unknown;
}
const asked: Asked[] = [];
let replies: Record<string, unknown> = {};
let features = ["TakesRecordings"];
let values: Record<string, unknown> = {};
const sent = (path: string) => asked.filter((one) => one.path === path && one.method !== "GET");

function answer({ method, path }: Asked): Reply {
  const own = replies[`${method} ${path}`];
  if (own) return (typeof own === "function" ? own() : { body: own }) as Reply;
  if (path === "/app/session") return { body: session };
  if (path.startsWith("/app/")) return { status: 204 };
  if (path === "/capabilities")
    return {
      body: {
        TimeZone: "America/Los_Angeles",
        Parts: [{ Name: "speech", Resources: [{ Path: "/speech/recordings", Since: "1.1", Features: features }] }],
      },
    };
  if (path === "/auth/me") return { body: { Permissions: [{ PermType: "SpeechDictate" }] } };
  if (path === "/settings/values") return { body: { Part: "Speech", Values: values } };
  if (path === "/settings/catalog") return { body: { Items: [{ Key: "Speech.Ambient.ConsentVersion", Value: 2 }] } };
  if (path === "/patients/Search")
    return { body: { Items: [{ PatNum: 912, LName: "Demo", FName: "Ines", PatStatus: "Patient" }], HasMore: false } };
  if (path === "/referencedata")
    return {
      body: {
        Items: ["Providers", "Userods", "Prefs", "AutoNotes", "AutoNoteControls", "Defs"].map((Name) => ({
          ...{ Name, Version: "1" },
          Rows: Name === "Userods" ? [{ UserNum: 1, UserName: "Fran Dummy", ProvNum: null }] : [],
        })),
      },
    };
  // An earlier server has no such read.
  if (path === "/speech/recordings" && method === "GET")
    return { status: 404, body: { type: "", title: "", status: 404, code: "operation_not_allowed" } };
  if (path === "/speech/recordings")
    return {
      body: {
        ...{ RecordingNum: 5, MaxSeconds: 1800, MaxPieceBytes: 400_000, NextPiece: 0 },
        DateTimeExpires: "2099-01-01T00:00:00Z",
      },
    };
  const piece = /Pieces\/(\d+)$/.exec(path)?.[1];
  if (piece) return { body: { NextPiece: Number(piece) + 1 } };
  if (path === "/speech/jobs" && method === "POST") return { body: jobOf({ State: "Waiting", Transcript: null }) };
  return { status: 404, body: { type: "", title: "", status: 404, code: "not_found" } };
}

beforeEach(() => {
  asked.length = 0;
  microphone.asked = 0;
  replies = {};
  features = ["TakesRecordings"];
  values = {
    "Speech.Enabled": true,
    "Speech.DraftsEnabled": true,
    "Speech.Ambient.Enabled": true,
    "Speech.Ambient.AppointmentTypes": [3],
    "Speech.Ambient.ConsentText": "May we record?",
    "Speech.Ambient.Announcement": "We are recording this visit.",
  };
  vi.stubGlobal("fetch", async (address: string, init: { method?: string; body?: unknown }) => {
    const one = {
      method: init.method ?? "GET",
      path: address.replace("/api/v1", "").split("?")[0] ?? "",
      body: typeof init.body === "string" ? JSON.parse(init.body) : init.body,
    };
    asked.push(one);
    const { status = 200, body } = answer(one);
    return new Response(body === undefined ? null : JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  });
});
afterEach(() => {
  recording.keeps(false);
  recording.cancel();
  recording.clear();
  cleanup();
  setSession(null);
  vi.unstubAllGlobals();
});

function Note() {
  const [text, setText] = useState("Exam.");
  const dictation = useDictation({
    ...{ PatNum: 912, place: notePlace("GroupNote", 7), where: "Group note, 12/31/2026", patient: "Demo, Ines", text },
    onInsert: (words) => setText(text + fitted(text, text.length, words)),
  });
  return (
    <>
      <p>{`The note: ${text}`}</p>
      <button type="button" aria-disabled={Boolean(dictation.button.why)} onClick={dictation.button.onPress}>
        Dictate
      </button>
      <span>{dictation.button.why}</span>
      <button type="button" onClick={() => dictation.saved(text)}>
        Save the note
      </button>
    </>
  );
}
/** A note that stands in a panel itself, with something typed that isn't saved. */
function NoteInPanel() {
  const [text, setText] = useState("Typed.");
  const dictation = useDictation({
    ...{ PatNum: 912, place: notePlace("GroupNote", 8), where: "Another note", patient: "Demo, Ines", text },
    onInsert: (words) => setText(text + fitted(text, text.length, words)),
    isInPanel: true,
  });
  if (dictation.panel) return dictation.panel;
  return (
    <Panel title="A note" onClose={() => {}}>
      <p>{`Here: ${text}`}</p>
      <button type="button" onClick={() => setText(`${text} More.`)}>
        Type
      </button>
      {dictation.isOffered && <Button {...dictation.button}>Dictate here</Button>}
    </Panel>
  );
}
const appointment = { AptNum: 801, PatNum: 912, AppointmentTypeNum: 3, AptStatus: "Scheduled", isToday: true };
function Page() {
  const { panel, open, close } = useSidePanel();
  const [isOpen, setOpen] = useState(true);
  return (
    <main>
      <h1>A page</h1>
      {isOpen && <Note />}
      <button type="button" onClick={() => setOpen(!isOpen)}>
        {isOpen ? "Close the note" : "Open it again"}
      </button>
      <button type="button" onClick={() => void open(<DictationsPanel onClose={close} />)}>
        Dictations
      </button>
      <button
        type="button"
        onClick={() => void open(<VisitPanel appointment={appointment} patient="Demo, Ines" onClose={close} />)}
      >
        Record Visit
      </button>
      <button type="button" onClick={() => void open(<NoteInPanel />)}>
        Open the note
      </button>
      <ConsentLine PatNum={912} patient="Demo, Ines" />
      {panel}
      <RecordingSign PatNum={912} />
      <Interrupted />
    </main>
  );
}
async function start() {
  const root = createRootRoute({
    component: () => (
      <NoticeProvider>
        <SidePanelProvider>
          <PatientProvider>
            <Page />
          </PatientProvider>
        </SidePanelProvider>
      </NoticeProvider>
    ),
    notFoundComponent: () => null,
  });
  render(
    <SessionGate>
      <AskProvider>
        <PracticeTime>
          <RouterProvider router={createRouter({ routeTree: root }) as never} />
        </PracticeTime>
      </AskProvider>
    </SessionGate>,
  );
  await screen.findByRole("heading", { name: "A page" });
}
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const inPanel = (name: string) => within(screen.getByRole("complementary", { name }));
const speak = (seconds = 2) => act(() => sound(new Float32Array(rate * seconds).fill(0.2)));
const isReady = async () => waitFor(() => expect(screen.queryByText(/later version of the server/)).toBeNull());

test("without the server's feature the button is closed, and nobody is asked for the microphone", async () => {
  features = [];
  await start();
  await screen.findByText("This comes with a later version of the server.");
  expect(microphone.asked).toBe(0);
});

test("one speaks, reads the text, adds it, and when the note is saved the dictation is done", async () => {
  await start();
  await isReady();
  press("Dictate");
  await screen.findByRole("button", { name: "Stop and Send" });
  await waitFor(() => expect(microphone.isOn).toBe(true));
  const panel = inPanel("Dictation");
  expect(panel.getByText("In the note already")).toBeTruthy();
  expect(panel.getByText(/thrown away when you leave or lock this page/)).toBeTruthy();
  // The sign over the page, beside the panel.
  expect(screen.getByRole("region", { name: "Recording" }).textContent).toContain("Group note, 12/31/2026, Demo, Ines");
  await expectNoAxeFaults();
  speak();
  replies["GET /speech/jobs/77"] = jobOf();
  press("Stop and Send");
  const text = (await screen.findByLabelText("Text")) as HTMLTextAreaElement;
  expect(microphone.isOn).toBe(false);
  expect(screen.queryByRole("region", { name: "Recording" })).toBeNull();
  expect(sent("/speech/jobs")[0]?.body).toEqual({
    ...{ Kind: "Note", PatNum: 912, Place: notePlace("GroupNote", 7) },
    ...{ RecordingNum: 5, Pieces: 1 },
  });
  // Nothing is in the note before it is added.
  expect(screen.getByText("The note: Exam.")).toBeTruthy();
  fireEvent.change(text, { target: { value: "The filling on 3 has opened at the front." } });
  await expectNoAxeFaults();
  press("Add to Note");
  await screen.findByText("The note: Exam. The filling on 3 has opened at the front.");
  expect(sent("/speech/jobs/77/Accept")).toEqual([]);
  press("Save the note");
  await waitFor(() => expect(sent("/speech/jobs/77/Accept")[0]?.body).toEqual({ DraftKind: null }));
});

/** Nothing of it went anywhere: it is in the panel, which says why, and can be copied. */
const isStillThere = async (text: string) => {
  await screen.findByText(/isn't open on this page/);
  expect((screen.getByLabelText("Text") as HTMLTextAreaElement).value).toBe(text);
  expect(screen.getByRole("button", { name: /^Add to Note/ }).getAttribute("aria-disabled")).toBe("true");
  expect(screen.getByRole("button", { name: "Copy Text" })).toBeTruthy();
};

test("a note that was closed while one dictated: the text stays in the panel, and goes into the note once it is open again", async () => {
  await start();
  await isReady();
  press("Dictate");
  await waitFor(() => expect(microphone.isOn).toBe(true));
  speak();
  replies["GET /speech/jobs/77"] = jobOf();
  press("Stop and Send");
  fireEvent.change(await screen.findByLabelText("Text"), { target: { value: "Filling 3 has opened." } });
  press("Close the note");
  await isStillThere("Filling 3 has opened.");
  press("Open it again");
  await waitFor(() =>
    expect(screen.getByRole("button", { name: /^Add to Note/ }).getAttribute("aria-disabled")).toBe(null),
  );
  press("Add to Note");
  await screen.findByText("The note: Exam. Filling 3 has opened.");
  press("Save the note");
  await waitFor(() => expect(sent("/speech/jobs/77/Accept")[0]?.body).toEqual({ DraftKind: null }));
});

test("a note that closes during the question about marked places: after Yes the text is still in the panel", async () => {
  replies["GET /speech/jobs"] = { Items: [jobOf()] };
  replies["GET /speech/jobs/77"] = jobOf();
  replies["POST /speech/jobs/77/Drafts"] = {
    Kind: "Summary",
    Content: { Note: "", Questions: [], Sentences: [{ Text: "No pain.", Verified: false }] },
  };
  await start();
  await isReady();
  press("Dictations");
  fireEvent.click(await screen.findByRole("button", { name: "Open" }));
  fireEvent.click(await screen.findByRole("radio", { name: "Summary" }));
  await waitFor(() => expect((screen.getByLabelText("Text") as HTMLTextAreaElement).value).toBe("No pain."));
  press("Add to Note");
  const question = within(await screen.findByRole("dialog"));
  // As when a live change takes its row away.
  fireEvent.click(screen.getByText("Close the note"));
  fireEvent.click(question.getByRole("button", { name: "Add to Note" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBe(null));
  await isStillThere("No pain.");
});

test("a note in a panel gives its place to the dictation, and is there again with all that was typed", async () => {
  await start();
  await isReady();
  press("Open the note");
  await screen.findByRole("complementary", { name: "A note" });
  press("Type");
  press("Dictate here");
  await waitFor(() => expect(microphone.isOn).toBe(true));
  expect(screen.queryByRole("complementary", { name: "A note" })).toBeNull();
  speak();
  replies["GET /speech/jobs/77"] = jobOf({ Place: notePlace("GroupNote", 8) });
  press("Stop and Send");
  await screen.findByLabelText("Text");
  press("Add to Note");
  await screen.findByText(`Here: Typed. More. ${transcript}`);
});

test("with a server that takes no recordings a page with a note shows no button, and asks nothing for it", async () => {
  features = [];
  await start();
  press("Open the note");
  await screen.findByText("Here: Typed.");
  await waitFor(() => expect(asked.some(({ path }) => path === "/capabilities")).toBe(true));
  expect(screen.queryByRole("button", { name: "Dictate here" })).toBeNull();
});

test("a summary is made when one asks for it; what wasn't found is marked, and adding it asks once", async () => {
  replies["GET /speech/jobs"] = { Items: [jobOf()] };
  replies["GET /speech/jobs/77"] = jobOf();
  replies["POST /speech/jobs/77/Drafts"] = {
    Kind: "Summary",
    Content: {
      ...{ Note: "", Questions: ["Which surface?"] },
      Sentences: [
        { Text: "Filling 3 opened.", Verified: true, Quotes: [{ Verified: true, Offset: 4, Length: 7, Start: 1 }] },
        { Text: "No pain.", Verified: false },
      ],
    },
  };
  await start();
  await isReady();
  press("Dictations");
  fireEvent.click(await screen.findByRole("button", { name: "Open" }));
  fireEvent.click(await screen.findByRole("radio", { name: "Summary" }));
  const panel = () => inPanel("Dictation");
  await waitFor(() =>
    expect((panel().getByLabelText("Text") as HTMLTextAreaElement).value).toBe("Filling 3 opened. No pain."),
  );
  expect(sent("/speech/jobs/77/Drafts").map(({ body }) => body)).toEqual([
    { Kind: "Summary", Context: { ToothNumbering: "Universal" } },
  ]);
  expect(panel().getByText("Not found in what was said: check")).toBeTruthy();
  expect(panel().getByText("Which surface?")).toBeTruthy();
  await expectNoAxeFaults();
  // The note is open on the page, so it finds it.
  fireEvent.click(panel().getByRole("button", { name: "Add to Note" }));
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Add to Note" }));
  await screen.findByText("The note: Exam. Filling 3 opened. No pain.");
});

test("a dictation whose note isn't open can be copied, and nothing else", async () => {
  replies["GET /speech/jobs"] = { Items: [jobOf({ Place: notePlace("ProcedureNote", 9) })] };
  replies["GET /speech/jobs/77"] = jobOf({ Place: notePlace("ProcedureNote", 9) });
  await start();
  press("Dictations");
  expect(await screen.findByText(/Procedure note, 12\/31\/2026/)).toBeTruthy();
  press("Open");
  await screen.findByText(/isn't open on this page/);
  expect(screen.getByRole("button", { name: /^Add to Note/ }).getAttribute("aria-disabled")).toBe("true");
  expect(screen.getByRole("button", { name: "Copy Text" })).toBeTruthy();
});

test("what failed says why, and is tried again or thrown away after a question", async () => {
  const failed = jobOf({ State: "Failed", Failure: { Reason: "lease_lapsed" }, Transcript: null });
  replies["GET /speech/jobs"] = { Items: [failed, jobOf({ JobNum: 78, AuthorUserNum: 9 })] };
  replies["POST /speech/jobs/77/Retry"] = jobOf({ State: "Waiting" });
  replies["POST /speech/jobs/77/Discard"] = jobOf({ State: "Discarded" });
  await start();
  press("Dictations");
  await screen.findByText(/could not finish it/);
  // Another author's isn't one's own.
  expect(screen.getAllByRole("button", { name: "Open" })).toHaveLength(1);
  await expectNoAxeFaults();
  press("Retry");
  await waitFor(() => expect(sent("/speech/jobs/77/Retry")).toHaveLength(1));
  press(/^Throw Away/);
  expect(sent("/speech/jobs/77/Discard")).toEqual([]);
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Throw Away" }));
  await waitFor(() => expect(sent("/speech/jobs/77/Discard")).toHaveLength(1));
});

const answerOf = (more = {}) => ({
  ...{ ConsentNum: 1, PatNum: 912, Agreed: true, ConsentTextVersion: 2, UserNum: 1 },
  DateTimeRecorded: "2026-12-21T17:41:00Z",
  ...more,
});

test("the newest answer counts, a yes only for the text it was given to, and nobody else's", () => {
  const no = answerOf({ ConsentNum: 2, Agreed: false });
  expect(consentOf([], 912, 2).is).toBe("missing");
  expect(consentOf([answerOf()], 912, 2).is).toBe("agreed");
  expect(consentOf([answerOf()], 912, 3).is).toBe("textChanged");
  expect(consentOf([answerOf()], 912, null).is).toBe("textChanged");
  expect(consentOf([answerOf(), no], 912, 2).is).toBe("declined");
  expect(consentOf([answerOf({ PatNum: 913 })], 912, 2).is).toBe("unusable");
});

test("a visit: the patient is asked once, everybody each time, and only then something is sent", async () => {
  replies["GET /speech/consents"] = { Items: [] };
  replies["POST /speech/consents"] = () => {
    replies["GET /speech/consents"] = { Items: [answerOf()] };
    return { body: answerOf() };
  };
  await start();
  await isReady();
  press("Record Visit");
  await screen.findByText("May we record?");
  expect(microphone.asked).toBe(0);
  await expectNoAxeFaults();
  press("Agreed");
  await waitFor(() =>
    expect(sent("/speech/consents")[0]?.body).toEqual({ PatNum: 912, Agreed: true, ConsentTextVersion: 2 }),
  );
  fireEvent.click(await screen.findByRole("button", { name: "Start Recording" }));
  await screen.findByText("We are recording this visit.");
  speak(25);
  expect(sent("/speech/recordings")).toEqual([]);
  await expectNoAxeFaults();
  press("Yes, Everyone Agreed");
  await waitFor(() =>
    expect(sent("/speech/recordings")[0]?.body).toMatchObject({ Kind: "Ambient", EveryoneAgreed: true }),
  );
  expect(await screen.findByRole("button", { name: "Stop and Delete" })).toBeTruthy();
  expect(screen.getByRole("region", { name: "Recording" }).textContent).toContain("Recording this visit: Demo, Ines");
  fireEvent.click(inPanel("Record Visit").getByRole("button", { name: "Stop" }));
  await screen.findByRole("button", { name: "Review Note" });
  expect(sent("/speech/jobs")[0]?.body).toMatchObject({
    Place: { Window: "VisitRecording", Field: "Note", Keys: { AptNum: 801, DateTimeRecorded: expect.any(Number) } },
  });
});

test("No, and nothing was ever sent; who declined isn't offered it", async () => {
  replies["GET /speech/consents"] = { Items: [answerOf()] };
  await start();
  await isReady();
  press("Record Visit");
  fireEvent.click(await screen.findByRole("button", { name: "Start Recording" }));
  await screen.findByText("We are recording this visit.");
  speak(12);
  press("No, Stop and Delete");
  expect(microphone.isOn).toBe(false);
  expect(screen.getAllByText("The recording was thrown away. Nothing of it was sent.").length).toBeGreaterThan(0);
  expect(asked.filter(({ path, method }) => path.startsWith("/speech/recordings") && method !== "GET")).toEqual([]);
  cleanup();
  setSession(null);
  recording.clear();
  replies["GET /speech/consents"] = { Items: [answerOf({ Agreed: false })] };
  await start();
  await isReady();
  press("Record Visit");
  await screen.findByText(/This patient has declined, 12\/21\/2026, asked by Fran Dummy/);
  expect(screen.queryByRole("button", { name: "Start Recording" })).toBeNull();
  expect(screen.getByText(/Recording visits: declined/)).toBeTruthy();
});

test("the review of a visit: each section its tick, the marked one after a question, and then into the group note", async () => {
  const draft = {
    Kind: "AmbientNote",
    Content: {
      ...{ Complaint: null, History: null, FindingsDiscussed: null, PlanDiscussed: null, PatientQuestions: [] },
      Sentences: [
        {
          Section: "Complaint",
          Text: "Filling 3 opened.",
          Verified: true,
          Quotes: [{ Verified: true, Offset: 4, Length: 16, Start: 65 }],
        },
        { Section: "PlanDiscussed", Text: "Crown on 14.", Verified: false },
      ],
      Questions: ["Was the blood pressure taken?"],
    },
  };
  const visit = jobOf({ Kind: "Ambient", Place: { Window: "VisitRecording" }, Drafts: [draft] });
  replies["GET /speech/jobs"] = { Items: [visit] };
  replies["GET /speech/jobs/77"] = visit;
  await start();
  press("Dictations");
  await screen.findAllByText(/Recorded visit/);
  press("Open");
  const panel = () => inPanel("Review Visit Note");
  await waitFor(() => panel().getByRole("region", { name: "Chief complaint" }));
  // The draft that the job has is not made again.
  expect(sent("/speech/jobs/77/Drafts")).toEqual([]);
  const add = () => panel().getByRole("button", { name: /^Add to Note/ });
  expect(add().getAttribute("aria-disabled")).toBe("true");
  await expectNoAxeFaults();
  fireEvent.click(panel().getByRole("button", { name: "Filling 3 opened." }));
  expect(document.querySelector("mark")?.textContent).toBe("filling on three");
  expect(panel().getByText(/1:05/)).toBeTruthy();
  press("Tick What Is Not Marked");
  expect((panel().getByRole("checkbox", { name: "Chief complaint" }) as HTMLInputElement).checked).toBe(true);
  expect((panel().getByRole("checkbox", { name: "Plan discussed" }) as HTMLInputElement).checked).toBe(false);
  fireEvent.click(panel().getByRole("checkbox", { name: "Plan discussed" }));
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "It Is Right" }));
  await waitFor(() => expect(add().getAttribute("aria-disabled")).toBeNull());
  fireEvent.click(add());
  await screen.findByText(/The note: Exam\.\s*Chief complaint:\s*Filling 3 opened\.\s*Plan discussed:\s*Crown on 14\./);
  expect(screen.getByText(/reviewed by Fran Dummy/)).toBeTruthy();
});

test("while another patient is open the sign asks, and without an answer the visit is paused", async () => {
  vi.useFakeTimers();
  try {
    const pause = vi.fn();
    const state = {
      ...recording.now(),
      ...{ phase: "on" as const, seconds: 61 },
      aim: {
        ending: { Kind: "Ambient" as const, PatNum: 912, Place: { Window: "V" } },
        ...{ where: "", patient: "Demo, Ines", visit: { agreeSeconds: 1, maxSeconds: 1, resumeLine: "" } },
      },
    };
    const own = { ...recording, now: () => state, watch: () => () => {}, showSign: () => () => {}, pause } as never;
    const { rerender } = render(<RecordingSign PatNum={912} otherPatientSeconds={30} recording={own} />);
    act(() => vi.advanceTimersByTime(40_000));
    expect(pause).not.toHaveBeenCalled();
    rerender(<RecordingSign PatNum={913} otherPatientSeconds={30} recording={own} />);
    expect(screen.getByText(/Another patient is open now/)).toBeTruthy();
    press("Keep Recording");
    act(() => vi.advanceTimersByTime(40_000));
    expect(pause).not.toHaveBeenCalled();
    rerender(<RecordingSign PatNum={914} otherPatientSeconds={30} recording={own} />);
    act(() => vi.advanceTimersByTime(40_000));
    expect(pause).toHaveBeenCalledWith("otherPatient");
  } finally {
    vi.useRealTimers();
  }
});

// ---- Interrupted -------------------------------------------------------------------------------------------------------------------------

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
/** As the server has it: the last piece came four minutes ago, so it is there for almost 26 more. */
const unfinished = (more = {}) => ({
  ...{ RecordingNum: 9, Kind: "Note", PatNum: 912, AptNum: null, MaxSeconds: 1800, MaxPieceBytes: 400_000 },
  ...{ NextPiece: 13, Seconds: 130, DateTimeBegun: ago(7.1), DateTimeExpires: ago(-25.9) },
  ...more,
});
const keeps = (...Items: object[]) => {
  replies["GET /speech/recordings"] = { Items, Next: null, ServerDateTime: "" };
};
const line = async () => within(await screen.findByRole("region", { name: "Interrupted recording" }));

test("one's own that broke off: whose, when, how long and for how long; thrown away only after a question", async () => {
  keeps(unfinished());
  await start();
  const own = await line();
  await waitFor(() =>
    own.getByText(/A dictation for Demo, Ines was interrupted 4 minutes ago, 2:10 long\. 25 minutes left\./),
  );
  await expectNoAxeFaults();
  replies["DELETE /speech/recordings/9"] = () => ({ status: 204 });
  fireEvent.click(own.getByRole("button", { name: "Throw Away" }));
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(sent("/speech/recordings/9")).toEqual([]);
  fireEvent.click(own.getByRole("button", { name: "Throw Away" }));
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Throw Away" }));
  await waitFor(() => expect(screen.queryByRole("region", { name: "Interrupted recording" })).toBeNull());
  expect(sent("/speech/recordings/9").map(({ method }) => method)).toEqual(["DELETE"]);
});

test("Go On takes the recording up where the server has the last piece", async () => {
  keeps(unfinished());
  await start();
  replies["POST /speech/recordings"] = unfinished();
  fireEvent.click((await line()).getByRole("button", { name: "Go On" }));
  await waitFor(() => expect(microphone.isOn).toBe(true));
  expect(sent("/speech/recordings")[0]?.body).toEqual({ Kind: "Note", PatNum: 912, RecordingNum: 9 });
  expect(screen.getByRole("region", { name: "Recording" }).textContent).toContain("2:10");
  expect(screen.queryByRole("region", { name: "Interrupted recording" })).toBeNull();
  speak(3);
  press("Stop");
  await screen.findByText(/It was sent\. Its text waits for you in Dictations/);
  expect(asked.filter(({ path }) => path.includes("/Pieces/")).map(({ path }) => path)).toEqual([
    "/speech/recordings/9/Pieces/13",
  ]);
  expect(sent("/speech/jobs")[0]?.body).toMatchObject({ RecordingNum: 9, Pieces: 14, Kind: "Note", PatNum: 912 });
});

test("a visit goes on only after everybody was asked once more, whatever the server would let through", async () => {
  const one = unfinished({ Kind: "Ambient", AptNum: 801, MaxSeconds: 3600 });
  keeps(one);
  await start();
  replies["POST /speech/recordings"] = one;
  const own = await line();
  await own.findByText(/The recording of a visit with Demo, Ines/);
  fireEvent.click(own.getByRole("button", { name: "Go On" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Does everyone agree once more?" }));
  fireEvent.click(dialog.getByRole("button", { name: "Not Now" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(sent("/speech/recordings")).toEqual([]);
  expect(microphone.asked).toBe(0);
  fireEvent.click(own.getByRole("button", { name: "Go On" }));
  fireEvent.click(await screen.findByRole("button", { name: "Yes, Everyone Agreed" }));
  await waitFor(() => expect(microphone.isOn).toBe(true));
  expect(sent("/speech/recordings")[0]?.body).toMatchObject({ EveryoneAgreed: true, RecordingNum: 9, AptNum: 801 });
});

test("one that is over on the server meanwhile is said so and goes from the page", async () => {
  keeps(unfinished());
  await start();
  const own = await line();
  keeps();
  fireEvent.click(own.getByRole("button", { name: "Finish with What Is There" }));
  await screen.findByText(/It isn't there any more/);
  expect(screen.queryByRole("region", { name: "Interrupted recording" })).toBeNull();
  expect(sent("/speech/jobs")).toEqual([]);
});

test("locked while one dictates: nothing of it on the cover, and the line comes after the sign-in", async () => {
  keeps();
  await start();
  await isReady();
  await waitFor(() => expect(recording.now().canKeep).toBe(true));
  press("Dictate");
  await waitFor(() => expect(microphone.isOn).toBe(true));
  expect(screen.getByText(/is kept on the practice's server for 30 minutes, for you alone/)).toBeTruthy();
  speak(4);
  act(() => setSession(null));
  const cover = await screen.findByRole("dialog", { name: "Sign in" });
  expect(microphone.isOn).toBe(false);
  expect(cover.textContent).not.toMatch(/recording|dictation|Ines/i);
  expect(sent("/speech/recordings/5")).toEqual([]);
  act(() => setSession({ ...session, SessionId: "s2" }));
  await (await line()).findByText(/A dictation for Demo, Ines was interrupted less than a minute ago, 0:04 long/);
});

test("with a server that keeps none there is no line, and the page says that it is thrown away", async () => {
  await start();
  await isReady();
  press("Dictate");
  await waitFor(() => expect(microphone.isOn).toBe(true));
  expect(screen.getByText(/This recording is thrown away when you leave or lock this page/)).toBeTruthy();
  expect(screen.queryByRole("region", { name: "Interrupted recording" })).toBeNull();
});

test("the line shows what broke off, and not what is recorded just now here or elsewhere", () => {
  const now = Date.now();
  const all = [
    unfinished(),
    unfinished({ RecordingNum: 10 }),
    // A piece of it came nine seconds ago.
    unfinished({ RecordingNum: 11, DateTimeExpires: new Date(now + 30 * 60_000 - 9000).toISOString() }),
    unfinished({ RecordingNum: 12, DateTimeExpires: ago(1) }),
  ] as Parameters<typeof brokenOf>[0];
  const found = brokenOf(all, [], new Set([10]), now);
  expect(found.map(({ RecordingNum }) => RecordingNum)).toEqual([9]);
  const [one] = found;
  expect(one && brokenWords({ ...one, at: null }, "Demo, Ines", now)).toContain("that began 7 minutes ago");
});
