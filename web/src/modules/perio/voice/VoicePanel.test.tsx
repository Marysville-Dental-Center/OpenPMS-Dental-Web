// SPDX-License-Identifier: AGPL-3.0-or-later
// Voice Charting on its page: the button, what one sees while one speaks, and what it says where it can't be.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../../api/client";
import { Frame } from "../../../app/Frame";
import { expectNoAxeFaults } from "../../../ui/testing";
import { begin, known, problem, saves, serve } from "../testServer";

let hear: (samples: Float32Array) => void = () => {};
const stopped = vi.fn();
vi.mock("../../../app/dictation/microphone", () => ({
  listen: async (onSound: typeof hear) => {
    hear = onSound;
    return { stop: stopped };
  },
  microphoneTrouble: () => "No microphone was found.",
}));

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const now = { state: "Ready", isOn: true, texts: [] as string[], events: [] as { Kind: string }[] };
const nothing = {
  ...{
    Memory: "m",
    IsEntered: false,
    Actions: [],
    Position: null,
    Trust: "Known",
    Say: null,
    Reason: null,
    Text: null,
  },
  ...{ IsAtEnd: false, IsPaused: false, Marks: [], SkippedTeethQuestion: null, Repeat: null },
};
const at = (Tooth: number, Surface: string) => ({ Tooth, Surface, Row: "Probing" });
const answers: Record<string, object> = {
  "three two twelve": {
    IsEntered: true,
    Actions: [
      { Kind: "Reading", Site: at(1, "DB"), Value: 3 },
      { Kind: "Reading", Site: at(1, "B"), Value: 2 },
      { Kind: "Reading", Site: at(1, "MB"), Value: 12 },
    ],
    Position: at(2, "DB"),
    Marks: [{ Kind: "High", Sites: [at(1, "MB")] }],
  },
  mumble: { Reason: "NotUnderstood", Text: "Not understood.", Say: "Say the tooth and side" },
  undo: {
    IsEntered: true,
    Actions: [
      { Kind: "Clear", Site: at(1, "MB") },
      { Kind: "Command", Command: "Undo" },
    ],
    Position: at(1, "MB"),
  },
};
beforeEach(() => {
  begin();
  known.granted = [...known.granted, { PermType: "SpeechDictate" }];
  Object.assign(now, { state: "Ready", isOn: true, texts: [], events: [] });
  vi.stubGlobal("fetch", async (address: string, request: RequestInit) => {
    if (address.includes("/speech/transcriber")) return json({ State: now.state });
    if (address.includes("/speech/phrases/ReadPerio")) {
      const { Phrase, Events } = JSON.parse(String(request.body));
      now.events.push(...Events);
      const before = { Reason: "SpokenBeforeMove", Text: "Not entered: said before the position was changed." };
      return json({ ...nothing, ...(Phrase?.BegunBefore ? before : answers[Phrase?.Text ?? ""]) });
    }
    if (address.includes("/speech/phrases")) return json({ Text: now.texts.shift() ?? "", ElapsedMs: 1 });
    if (/[?&]Part=Speech/.test(address)) return json({ Values: { "Speech.Enabled": now.isOn } });
    return await serve(address, request);
  });
  vi.stubGlobal(
    "EventSource",
    class extends EventTarget {
      close() {}
    },
  );
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  delete document.documentElement.dataset.density;
  setSession(null);
  vi.unstubAllGlobals();
});

const open = async () => {
  history.replaceState(null, "", "/patients/912/perio");
  render(<Frame />);
  return await screen.findByRole("grid", { name: "Perio chart" });
};
const start = async () => {
  await act(async () => void fireEvent.click(await screen.findByRole("button", { name: "Voice Charting" })));
  const panel = await screen.findByRole("region", { name: "Voice Charting" });
  return within(panel);
};
const speak = async (text: string) => {
  now.texts.push(text);
  await act(async () => {
    for (const [milliseconds, loud] of [
      [900, 0.0005],
      [400, 0.2],
      [700, 0.0005],
    ] as const)
      hear(Float32Array.from({ length: milliseconds * 16 }, (_, one) => loud * Math.sin(one / 11)));
  });
};

test("what was heard, where it went and where the next numbers go; Undo stands beside it", async () => {
  const grid = await open();
  const panel = await start();
  expect(await panel.findByText("Listening")).toBeTruthy();
  expect(panel.getByText("1 facial")).toBeTruthy();
  await speak("three two twelve");
  expect(await panel.findByText("1 facial: 3 2 12")).toBeTruthy();
  expect(panel.getByText("2 facial")).toBeTruthy();
  expect(panel.getByText("12 at 1 facial: is that right?")).toBeTruthy();
  const cells = grid.querySelectorAll("tr[data-section='0'][data-kind='Probing'] td");
  expect([...cells].slice(0, 3).map((cell) => cell.textContent)).toContain("12");
  await waitFor(() => expect(saves().some(({ address }) => address.endsWith("/Measures"))).toBe(true));
  await expectNoAxeFaults();

  await act(async () => void fireEvent.click(panel.getByRole("button", { name: "Undo" })));
  expect(await panel.findByText("1 facial: –")).toBeTruthy();
  // The high number is gone, and with it the question about it.
  expect(panel.queryByText(/is that right/)).toBeNull();

  await speak("mumble");
  expect(await panel.findByText("Not understood.")).toBeTruthy();
  expect(panel.getByText("Say the tooth and side")).toBeTruthy();
  await act(async () => void fireEvent.click(panel.getByRole("button", { name: "Stop" })));
  await waitFor(() => expect(screen.queryByRole("region", { name: "Voice Charting" })).toBeNull());
  expect(stopped).toHaveBeenCalled();
});

test("the transcription computer is away: it says so, and that one types until then", async () => {
  now.state = "Offline";
  await open();
  const panel = await start();
  expect(await panel.findByText("The transcription computer is off. Until it is back, type the numbers.")).toBeTruthy();
  await act(async () => void fireEvent.click(panel.getByRole("button", { name: "Close" })));
  expect(screen.queryByRole("region", { name: "Voice Charting" })).toBeNull();
});

test("where dictation is turned off it stands under the rest, and says who turns it on", async () => {
  now.isOn = false;
  await open();
  await waitFor(() => expect(screen.queryByRole("button", { name: "Voice Charting" })).toBeNull());
  await act(async () => void fireEvent.click(screen.getByRole("button", { name: "More for this chart" })));
  expect(screen.getByRole("menuitem", { name: /^Voice Charting/ }).textContent).toContain("Dictation is turned off.");
});

test("new perio exam, said aloud: with an exam of today it asks on its card, and the keyboard begins at going on", async () => {
  answers["new perio exam"] = { IsEntered: true, Actions: [{ Kind: "Command", Command: "CreateExam" }] };
  const grid = await open();
  const panel = await start();
  const before = grid.textContent;
  await speak("new perio exam");
  expect(
    await panel.findByText(/^There is an exam of today with 3 numbers\. Go on with it, or begin a new one\?$/),
  ).toBeTruthy();
  const goOn = panel.getByRole("button", { name: "Go On with Today's" });
  expect(document.activeElement).toBe(goOn);
  expect(panel.queryByRole("button", { name: "Back" })).toBeNull();
  await speak("three two twelve");
  expect(await panel.findByText(/^Not entered: the question is still open/)).toBeTruthy();
  expect(grid.textContent).toBe(before);
  await expectNoAxeFaults();
  await act(async () => void fireEvent.click(goOn));
  expect(panel.queryByText(/^There is an exam of today/)).toBeNull();
  expect(document.activeElement).toBe(grid);
  const made = () => saves().filter(({ address, method }) => method === "POST" && address.endsWith("/perioexams"));
  expect(made()).toHaveLength(0);
  await speak("new perio exam");
  await act(async () => void fireEvent.click(await panel.findByRole("button", { name: "New One" })));
  await waitFor(() => expect(made()).toHaveLength(1));
});

test.each([
  ["a refusal", false],
  ["a lost answer and then a refusal", true],
])("a new exam that isn't added, by %s: the card says so, and the place is lost", async (_, isLost) => {
  known.exams = known.exams.slice(0, 1);
  answers["new perio exam"] = { IsEntered: true, Actions: [{ Kind: "Command", Command: "CreateExam" }] };
  if (isLost) known.instead.push(["POST", "/perioexams", () => Promise.reject(new TypeError("Failed to fetch"))]);
  known.instead.push(["POST", "/perioexams", () => problem(409, "refused")]);
  await open();
  const panel = await start();
  await speak("new perio exam");
  if (isLost) {
    // The page waits under its question, and the very same goes again. What is said meanwhile comes after that.
    const question = within(await screen.findByRole("dialog"));
    await speak("three two twelve");
    expect(now.events).not.toContainEqual({ Kind: "PositionLost", IsSkipPossible: false });
    await act(async () => void fireEvent.click(question.getByRole("button", { name: "Save again" })));
  }
  // Also after what was said meanwhile: who spoke believes that it is in a new exam.
  await panel.findByText("No exam was added. What you say is not entered until the tooth and side are said.");
  expect(saves().some(({ address }) => address.endsWith("/Measures"))).toBe(false);
  await waitFor(() => expect(now.events).toContainEqual({ Kind: "PositionLost", IsSkipPossible: false }));
});

test("copy previous exam, said aloud, asks on the card too", async () => {
  answers["copy previous exam"] = { IsEntered: true, Actions: [{ Kind: "Command", Command: "CopyPreviousExam" }] };
  await open();
  const panel = await start();
  await speak("copy previous exam");
  await panel.findByText(
    "There is an exam of today with 3 numbers. Go on with it, or copy the last exam into a new one?",
  );
  expect(document.activeElement).toBe(panel.getByRole("button", { name: "Go On with Today's" }));
  const made = () => saves().filter(({ address, method }) => method === "POST" && address.endsWith("/perioexams"));
  expect(made()).toHaveLength(0);
  await act(async () => void fireEvent.click(panel.getByRole("button", { name: "New One" })));
  await waitFor(() => expect(made().map(({ body }) => body)).toEqual([expect.objectContaining({ Kind: "Copy" })]));
});

test("going on shows today's exam, also when an earlier one was open", async () => {
  await open();
  await act(async () => void fireEvent.click(screen.getByRole("button", { name: /^06\/15\/2026/ })));
  const panel = await start();
  await panel.findByText("Listening");
  const shown = () => screen.getByRole("button", { name: /^12\/31\/2026/ }).getAttribute("aria-current");
  expect(shown()).not.toBe("true");
  await speak("new perio exam");
  await act(async () => void fireEvent.click(await panel.findByRole("button", { name: "Go On with Today's" })));
  await waitFor(() => expect(shown()).toBe("true"));
  expect(panel.queryByText(/^There is an exam of today/)).toBeNull();
});

test("the pad's first line is left out while the voice's card says the same, and is back when that is paused or stopped", async () => {
  localStorage.setItem("openpms-density", "touch");
  await open();
  const pad = within(screen.getByRole("group", { name: "Numbers and marks" }));
  const hasLine = () =>
    pad.queryByText(/^Tooth \d+, facial$/) !== null && pad.queryByRole("button", { name: "Undo" }) !== null;
  expect(hasLine()).toBe(true);
  const panel = await start();
  await panel.findByText("Listening");
  expect(hasLine()).toBe(false);
  expect(pad.getByRole("button", { name: "5" })).toBeTruthy();
  const press = (name: string) => act(async () => void fireEvent.click(panel.getByRole("button", { name })));
  await speak("three two twelve");
  await panel.findByText("1 facial: 3 2 12");
  await press("Pause");
  expect(hasLine()).toBe(true);
  // What was said is one step for its Undo, as for the word.
  const first = () => [...document.querySelectorAll("tr[data-section='0'][data-kind='Probing'] td")].slice(0, 3);
  expect(first().map((cell) => cell.textContent)).toEqual(["3", "2", "12"]);
  await act(async () => void fireEvent.click(pad.getByRole("button", { name: "Undo" })));
  expect(first().map((cell) => cell.textContent)).toEqual(["", "", ""]);
  expect(pad.getByText("Tooth 1, facial")).toBeTruthy();
  await press("Resume");
  await waitFor(() => expect(hasLine()).toBe(false));
  await press("Stop");
  await waitFor(() => expect(hasLine()).toBe(true));
});

test("the buttons stand before a question, and the place where one is comes into sight as it begins to listen", async () => {
  const went = vi.spyOn(Element.prototype, "scrollIntoView");
  await open();
  expect(went).not.toHaveBeenCalled();
  const panel = await start();
  expect((went.mock.contexts.at(-1) as Element).getAttribute("aria-label")).toBe(
    "Probing, tooth 1, facial, distal, empty",
  );
  await speak("three two twelve");
  const question = await panel.findByText(/is that right\?/);
  for (const name of ["Pause", "Stop"])
    expect(panel.getByRole("button", { name }).compareDocumentPosition(question)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  went.mockRestore();
});
