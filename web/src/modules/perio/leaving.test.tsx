// SPDX-License-Identifier: AGPL-3.0-or-later
// A note and numbers that one leaves: each goes once, and nobody is told wrongly what became of it.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../api/client";
import { Frame } from "../../app/Frame";
import type { Exam } from "./exams";
import { begin, known, problem, saves, serve } from "./testServer";

const streams = new Set<Stream>();
class Stream extends EventTarget {
  constructor() {
    super();
    streams.add(this);
  }
  close() {
    streams.delete(this);
  }
}
beforeEach(() => {
  begin();
  vi.stubGlobal("fetch", serve);
  vi.stubGlobal("EventSource", Stream);
});
afterEach(() => {
  cleanup();
  setSession(null);
  localStorage.clear();
  window.name = "";
  vi.unstubAllGlobals();
});

const open = async () => {
  history.replaceState(null, "", "/patients/912/perio");
  render(<Frame />);
  await screen.findByRole("grid", { name: "Perio chart" });
};
const press = (name: string) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));
const box = () => screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Exam Notes" });
const write = async (text: string) => {
  await act(async () => box().focus());
  fireEvent.change(box(), { target: { value: text } });
};
const leaveBox = () => act(async () => box().blur());
const newest = () => screen.getByRole("button", { name: /^12.31.2026/ });
/** A colleague saves. The page hears of it only when it is told. */
const change = (PerioExamNum: number, what: Partial<Exam>) => {
  known.exams = known.exams.map((one) =>
    one.PerioExamNum === PerioExamNum ? { ...one, ...what, ETag: `"${PerioExamNum}.9"` } : one,
  );
};
const told = async () => {
  const data = JSON.stringify({ EventNum: 1, Type: "perioexam.updated", PatNum: 912, ServerDateTime: "" });
  await act(async () => {
    for (const one of streams) one.dispatchEvent(new MessageEvent("change", { data }));
  });
};
/** What goes to the exam itself: date, provider and note. */
const notes = () => saves().filter(({ method, address }) => method === "PUT" && /\/perioexams\/\d+$/.test(address));
const lost = () => Promise.reject(new TypeError("Failed to fetch"));
const isAskedOnClosing = () => {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};
const said = async () => (await screen.findByText(/You typed: Made-up note/)).textContent ?? "";

test("the click that leaves the note is one save, and so is the page that closes after it", async () => {
  await open();
  await write("Made-up note");
  await act(async () => {
    box().blur();
    fireEvent.click(screen.getByRole("button", { name: "06/15/2026 MUST" }));
  });
  await waitFor(() => expect(newest().getAttribute("aria-current")).toBe("false"));
  expect(notes().map(({ body }) => body)).toEqual([{ Note: "Made-up note" }]);
  expect(known.exams[1]?.Note).toBe("Made-up note");
});

test("what one types on while the note is being saved goes on from one's own, and is no colleague's", async () => {
  await open();
  let go = () => {};
  const wait = new Promise<void>((done) => {
    go = done;
  });
  vi.stubGlobal("fetch", async (address: string, request: RequestInit) => {
    const answer = await serve(address, request);
    if (request.method === "PUT") await wait;
    return answer;
  });
  await write("Made-up");
  await leaveBox();
  await write("Made-up note");
  await act(async () => go());
  await waitFor(() => expect(screen.queryByText(/Someone else/)).toBeNull());
  await leaveBox();
  await waitFor(() => expect(known.exams[1]?.Note).toBe("Made-up note"));
  expect(notes()).toHaveLength(2);
  expect(screen.queryByText(/Someone else/)).toBeNull();
});

test("the exam was deleted while one typed its note: that is said, with the words", async () => {
  await open();
  await write("Made-up note");
  known.exams = known.exams.slice(0, 1);
  await told();
  expect(await said()).toMatch(
    /^The note of the perio exam of 12\/31\/2026 of patient #912 was not saved\. This exam was deleted meanwhile\./,
  );
  expect(notes()).toHaveLength(0);
});

test("the click on Save that leaves the field is one save too", async () => {
  await open();
  known.instead.push(["PUT", "/perioexams/2", async () => problem(503, "unavailable")]);
  await write("Made-up note");
  await leaveBox();
  const save = await screen.findByRole("button", { name: "Save" });
  await write("Made-up note, more");
  const before = notes().length;
  await act(async () => {
    box().blur();
    fireEvent.click(save);
  });
  await waitFor(() => expect(known.exams[1]?.Note).toBe("Made-up note, more"));
  expect(notes()).toHaveLength(before + 1);
});

test.each([
  ["no answer", lost],
  ["a fault of the server", async () => problem(500, "internal")],
])("%s, but the chart has the note: it is saved, and nothing is said", async (_, answer) => {
  await open();
  known.instead.push([
    "PUT",
    "/perioexams/2",
    () => {
      change(2, { Note: "Made-up note" });
      return answer();
    },
  ]);
  await write("Made-up note");
  await leaveBox();
  await waitFor(() => expect(isAskedOnClosing()).toBe(false));
  expect(screen.queryByText(/may have been saved/)).toBeNull();
  await press("06/15/2026 MUST");
  await waitFor(() => expect(box().value).toBe(""));
  expect(notes()).toHaveLength(1);
});

test("no answer, and the chart can't say it either: nobody claims that it wasn't saved", async () => {
  await open();
  known.instead.push(["PUT", "/perioexams/2", lost]);
  await write("Made-up note");
  await press("06/15/2026 MUST");
  expect(await said()).toMatch(/may have been saved, or not\. Look at the exam before you enter it again\. You typed/);
  expect(notes()).toHaveLength(1);
});

test("the browser asks before it closes while a note or a number waits, and what waits goes out meanwhile", async () => {
  known.savesWhileTyping = false;
  await open();
  expect(isAskedOnClosing()).toBe(false);
  await write("Made-up note");
  expect(isAskedOnClosing()).toBe(true);
  await waitFor(() => expect(known.exams[1]?.Note).toBe("Made-up note"));
  await waitFor(() => expect(isAskedOnClosing()).toBe(false));
  await leaveBox();
  fireEvent.keyDown(document.body, { key: "3" });
  expect(isAskedOnClosing()).toBe(true);
  await waitFor(() => expect(saves().some(({ address }) => address.endsWith("/2/Measures"))).toBe(true));
  await waitFor(() => expect(isAskedOnClosing()).toBe(false));
});

test("Add without an answer waits for a person, and the very same goes again: nothing else in its place", async () => {
  await open();
  known.instead.push(["POST", "/perioexams", lost]);
  await press("Add");
  await press("Add another");
  const question = within(await screen.findByRole("dialog"));
  question.getByText(/^No answer came, so the exam may be saved already\./);
  await act(async () => void fireEvent.click(question.getByRole("button", { name: "Save again" })));
  await waitFor(() => expect(known.exams).toHaveLength(3));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  const [first, second, ...others] = saves();
  expect(others).toEqual([]);
  expect(second?.body).toEqual(first?.body);
  expect(second?.headers.get("Idempotency-Key")).toBe(first?.headers.get("Idempotency-Key"));
});
