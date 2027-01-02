// SPDX-License-Identifier: AGPL-3.0-or-later
// An old questionnaire: one answer is changed by itself, with its version, and the whole is deleted after a question.
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../../api/client";
import { PracticeTime } from "../../../app/clock";
import { newMemory } from "../../../app/data";
import { NoticeProvider } from "../../../app/notice";
import { SidePanelProvider } from "../../../app/panel";
import { AskProvider } from "../../../ui/Dialog";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import QuestionnairePanel from "../panels/questionnaire";

giveSizes();
let sent: { name: string; body: unknown; etag: string | null }[];
let answers: string[];
let version: string;
let isGone: boolean;
let refusal: { status: number; code: string; title: string } | null;

async function serve(address: string, { method = "GET", body, headers }: RequestInit = {}) {
  const say = (status: number, answer?: unknown, ETag = version) =>
    new Response(answer === undefined ? null : JSON.stringify(answer), {
      status,
      headers: { "Content-Type": "application/json", ETag },
    });
  const path = new URL(address, "http://x").pathname.replace("/api/v1", "");
  const question = (at: number) => ({
    QuestionNum: 40 + at,
    FormPatNum: 7,
    PatNum: 1,
    ItemOrder: at,
    Description: ["Made-up question one", "Made-up question two"][at],
    Answer: answers[at],
  });
  if (path === "/app/session") return say(204);
  if (path === "/auth/me") return say(200, { User: { UserNum: 1 }, Permissions: [{ PermType: "AccountModule" }] });
  if (path === "/capabilities") return say(200, { TimeZone: "America/Los_Angeles" });
  if (path === "/formpats/7" && method === "GET")
    return isGone
      ? say(404, { type: "about:blank", title: "Not found", status: 404, code: "not_found" })
      : say(200, { FormPatNum: 7, PatNum: 1, FormDateTime: "2009-03-04T10:00:00", Questions: [0, 1].map(question) });
  const at = Number(/^\/questions\/(\d+)$/.exec(path)?.[1]) - 40;
  if (at >= 0 && method === "GET") return say(200, question(at));
  if (method === "GET") return say(204);
  const given = body ? JSON.parse(String(body)) : undefined;
  sent.push({ name: `${method} ${path}`, body: given, etag: new Headers(headers).get("If-Match") });
  if (refusal) return say(refusal.status, { type: "about:blank", ...refusal });
  if (method === "DELETE") {
    isGone = true;
    return say(204);
  }
  answers[at] = given.Answer;
  return say(200, question(at));
}
class Stream extends EventTarget {
  close() {}
}
const onClose = vi.fn();
beforeEach(() => {
  sent = [];
  answers = ["Yes", "Before"];
  version = '"q1"';
  isGone = false;
  refusal = null;
  onClose.mockClear();
  vi.stubGlobal("fetch", vi.fn(serve));
  vi.stubGlobal("EventSource", Stream);
  setSession({
    SessionId: "s1",
    CsrfToken: "secret",
    User: { UserNum: 1, UserName: "Fran Dummy" },
    EndsAt: "2030-01-12T22:00:00Z",
    IdleMinutes: 20,
    Workstation: { Name: "FRONT-1", IsShared: false, HasHelper: false },
    Version: "0",
  } as never);
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => (
        <PracticeTime>
          <AskProvider>
            <NoticeProvider>
              <SidePanelProvider>
                <QuestionnairePanel inputs={{ FormPatNum: 7 }} onClose={onClose} />
              </SidePanelProvider>
            </NoticeProvider>
          </AskProvider>
        </PracticeTime>
      ),
    }),
    history: createMemoryHistory(),
  });
  render(
    <QueryClientProvider client={newMemory()}>
      <RouterProvider router={router as never} />
    </QueryClientProvider>,
  );
});
afterEach(() => {
  cleanup();
  setSession(null);
  vi.unstubAllGlobals();
});
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const rowOf = (words: RegExp) => screen.getByRole("row", { name: words });
const second = async () => (await screen.findByRole("textbox", { name: "Made-up question two" })) as HTMLInputElement;

test("the questions with their answers, and one answer changed by itself with its version", async () => {
  await screen.findByRole("table", { name: "Questions and answers" });
  await expectNoAxeFaults();
  expect(rowOf(/question one/).textContent).toContain("Yes");
  fireEvent.doubleClick(rowOf(/question two/));
  expect((await second()).value).toBe("Before");
  await expectNoAxeFaults();
  expect(screen.getByRole("button", { name: /^Delete/ }).getAttribute("aria-disabled")).toBe("true");
  fireEvent.change(await second(), { target: { value: "After" } });
  press("Save Answer");
  await waitFor(() => expect(rowOf(/question two/).textContent).toContain("After"));
  expect(sent).toEqual([{ name: "PUT /questions/41", body: { Answer: "After" }, etag: '"q1"' }]);
});

test("refused, or changed by somebody else: what was typed stays, and it is said", async () => {
  await screen.findByRole("table", { name: "Questions and answers" });
  press(/^Edit the answer to: Made-up question two/);
  fireEvent.change(await second(), { target: { value: "Mine" } });
  refusal = { status: 412, code: "precondition_failed", title: "Changed" };
  answers[1] = "Theirs";
  version = '"q2"';
  press("Save Answer");
  await waitFor(() => expect(sent).toHaveLength(1));
  await waitFor(() => expect(document.body.textContent).toMatch(/Theirs|changed/i));
  expect((await second()).value).toBe("Mine");
  press("Cancel");
  expect(screen.queryByRole("textbox")).toBe(null);
});

test("Delete asks, goes with the version, and a refusal leaves it there", async () => {
  await screen.findByRole("table", { name: "Questions and answers" });
  const drop = async () => {
    press("Delete");
    const question = await screen.findByRole("dialog", { name: "Delete this questionnaire?" });
    fireEvent.click(within(question).getByRole("button", { name: "Delete" }));
  };
  refusal = { status: 409, code: "in_use", title: "Made-up refusal" };
  await drop();
  await screen.findByText(/Made-up refusal/);
  expect(onClose).not.toHaveBeenCalled();
  refusal = null;
  await drop();
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(sent.map(({ name, etag }) => [name, etag])).toEqual([
    ["DELETE /formpats/7", '"q1"'],
    ["DELETE /formpats/7", '"q1"'],
  ]);
});
