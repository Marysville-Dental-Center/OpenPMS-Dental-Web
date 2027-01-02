// SPDX-License-Identifier: AGPL-3.0-or-later
// A save that got no answer, and then the record has another version: it may be one's own, and only then is it said so.
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { setSession } from "../api/client";
import { AskProvider } from "../ui/Dialog";
import { newMemory } from "./data";
import { DoubtProvider } from "./doubt";
import { useForm } from "./form";
import { NoticeProvider } from "./notice";
import { hadArrived, maybeOwnText } from "./ownSave";
import { SidePanelProvider } from "./panel";
import { troubleOf } from "./problems";
import { useSaveAsking } from "./questions";
import { useSave } from "./saving";

const ServerDateTime = "2027-01-12T09:00:00-08:00";
/** What is stored, and what becomes of the next saves. */
let stored: { Notes: string; Fax: string };
let version: number;
let results: ("lost" | "lost and stored")[];

beforeEach(() => {
  stored = { Notes: "First", Fax: "(503)555-0101" };
  version = 1;
  results = [];
  setSession({ SessionId: "s1", CsrfToken: "made up", User: { UserNum: 1, UserName: "Fran Dummy" } } as never);
  vi.stubGlobal("fetch", async (_: string, { body, headers }: RequestInit) => {
    const result = results.shift();
    if (result === "lost") throw new TypeError("lost");
    if (new Headers(headers).get("If-Match") !== `"${version}"`) {
      const problem = { type: "about:blank", title: "Changed", status: 412, code: "precondition_failed" };
      return Response.json(problem, { status: 412, headers: { "Content-Type": "application/problem+json" } });
    }
    store(JSON.parse(String(body)));
    if (result) throw new TypeError("lost");
    return Response.json({ ServerDateTime }, { headers: { ETag: `"${version}"` } });
  });
});
afterEach(() => {
  setSession(null);
  vi.unstubAllGlobals();
});
const store = (change: Partial<typeof stored>) => {
  stored = { ...stored, ...change };
  version += 1;
};
/** The page gets the newer record, as it does a moment after the form has read it. */
const late = { current: () => {} };
const now = () => ({ fields: { ...stored }, etag: `"${version}"` });

function Form() {
  const [first] = useState(now);
  const { save } = useSave("updateContact");
  const { save: remove } = useSave("deleteContact");
  const [record, setRecord] = useState(first);
  late.current = () => setRecord(now());
  const form = useForm({
    stored: record,
    isNew: false,
    check: () => ({}),
    send: (_, changes, etag) => save({ Path: { ContactNum: 1 }, Body: changes as never }, { etag }),
    readAgain: async () => now(),
  });
  const [is, setIs] = useState("");
  return (
    <>
      <input aria-label="Notes" value={form.mine.Notes} onChange={({ target }) => form.set({ Notes: target.value })} />
      <input aria-label="Fax" value={form.mine.Fax} onChange={({ target }) => form.set({ Fax: target.value })} />
      <button type="button" onClick={() => void form.save().then((isSaved) => setIs(isSaved ? "saved" : "not saved"))}>
        Save
      </button>
      <button
        type="button"
        onClick={() => void form.sendWith((_, etag) => remove({ Path: { ContactNum: 1 } }, { etag }))}
      >
        Delete
      </button>
      <output>{is}</output>
      <p data-testid="trouble">{form.trouble}</p>
    </>
  );
}
/** Two records with one and the same version, each saved by its own button. */
function Two() {
  const { save } = useSave("updateContact");
  const [is, setIs] = useState("");
  const send = async (ContactNum: number) => {
    const saved = await save({ Path: { ContactNum }, Body: { Notes: "Typed" } as never }, { etag: '"1"' });
    setIs(saved.ok ? "saved" : troubleOf(saved.error).title);
  };
  return (
    <>
      <button type="button" onClick={() => void send(1)}>
        One
      </button>
      <button type="button" onClick={() => void send(2)}>
        Other
      </button>
      <output>{is}</output>
    </>
  );
}
const open = async (what: React.ReactNode) => {
  const component = () => (
    <SidePanelProvider>
      <DoubtProvider>{what}</DoubtProvider>
    </SidePanelProvider>
  );
  const router = createRouter({
    routeTree: createRootRoute({ component }),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  await act(async () => {
    render(
      <QueryClientProvider client={newMemory()}>
        <AskProvider>
          <NoticeProvider>
            <RouterProvider router={router as never} />
          </NoticeProvider>
        </AskProvider>
      </QueryClientProvider>,
    );
  });
};
const type = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } });
const press = (name: string) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));
const ends = (words: string) => waitFor(() => expect(document.querySelector("output")?.textContent).toBe(words));
const trouble = () => screen.getByTestId("trouble").textContent;

test("what was typed is what is stored: the save had arrived", async () => {
  await open(<Form />);
  type("Notes", "Typed");
  results = ["lost"];
  await press("Save");
  await ends("not saved");
  // It arrived all the same, later than the page asked, and so has another version.
  store({ Notes: "Typed" });
  await press("Save");
  await ends("saved");
  await screen.findByText(hadArrived);
  expect(trouble()).toBe("");
});

test("something was typed since: it may be one's own, and nobody else is named", async () => {
  await open(<Form />);
  type("Notes", "Typed");
  results = ["lost and stored"];
  await press("Save");
  await ends("not saved");
  type("Fax", "(503)555-0102");
  await press("Save");
  await waitFor(() => expect(trouble()).toBe(maybeOwnText()));
  expect((screen.getByLabelText("Fax") as HTMLInputElement).value).toBe("(503)555-0102");
  // One has seen it: the next one goes by what is stored now.
  await press("Save");
  await ends("saved");
  expect(stored).toEqual({ Notes: "Typed", Fax: "(503)555-0102" });
});

test("after a refusal what was read then stands there, also while the page still has the older record", async () => {
  await open(<Form />);
  store({ Notes: "Theirs" });
  const seen: string[] = [];
  const field = screen.getByLabelText<HTMLInputElement>("Notes");
  const look = () => void (seen.at(-1) !== field.value && seen.push(field.value));
  await press("Delete");
  await waitFor(() => expect(trouble()).toMatch(/^Someone else changed this just now/));
  look();
  await act(async () => late.current());
  look();
  expect(seen).toEqual(["Theirs"]);
  // What comes later shows as ever.
  store({ Notes: "Theirs, later" });
  await act(async () => late.current());
  expect(field.value).toBe("Theirs, later");
});

test("without a lost answer it was somebody else, also when they typed the same", async () => {
  await open(<Form />);
  type("Notes", "Typed");
  store({ Notes: "Typed" });
  await press("Save");
  await ends("not saved");
  expect(trouble()).toMatch(/^Someone else changed this just now/);
  expect(screen.queryByText(hadArrived)).toBeNull();
});

test("a lost answer says nothing about another record", async () => {
  await open(<Two />);
  results = ["lost"];
  await press("One");
  await ends("It may have been saved");
  version = 2;
  await press("Other");
  await ends("Someone else changed this just now");
  await press("One");
  await ends("This has changed since you opened it");
});

function Asking() {
  const { save } = useSave("updateAdjustment");
  const saveAsking = useSaveAsking();
  const [Notes, setNotes] = useState("Typed");
  const [etag, setEtag] = useState('"1"');
  const [is, setIs] = useState("");
  const send = async () => {
    setIs("");
    const { saved, answers } = await saveAsking<"updateAdjustment">((Answers) =>
      save({ Path: { AdjNum: 1 }, Body: { AdjNote: Notes, Answers } }, { etag }),
    );
    setIs(`${saved.ok ? "saved" : "not saved"} ${JSON.stringify(answers)}`);
  };
  return (
    <>
      <input aria-label="Notes" value={Notes} onChange={({ target }) => setNotes(target.value)} />
      <button type="button" onClick={() => setEtag('"2"')}>
        Read anew
      </button>
      <button type="button" onClick={() => void send()}>
        Save
      </button>
      <output>{is}</output>
    </>
  );
}

describe("a save that had to answer a question, and then got no answer", () => {
  /** What went out: the words, the answers, the key. */
  let out: { AdjNote: string; Answers: object; key: string | null; version: string | null }[];
  /** "ask": it asks until it has an answer. Else it is stored, and the answer arrives or doesn't. */
  let does: ("ask" | "lost" | "ok")[];
  beforeEach(() => {
    out = [];
    does = [];
    vi.stubGlobal("fetch", async (_: string, { body, headers }: RequestInit) => {
      const of = new Headers(headers);
      const { AdjNote, Answers } = JSON.parse(String(body));
      out.push({ AdjNote, Answers, key: of.get("Idempotency-Key"), version: of.get("If-Match") });
      const next = does.shift();
      if (next === "lost") throw new TypeError("lost");
      if (next !== "ask") return Response.json({ ServerDateTime }, { headers: { ETag: '"2"' } });
      const choices = ["Yes", "No"].map((value) => ({ value, label: value }));
      const question = { code: "sure", text: "Are you sure?", choices };
      const problem = { type: "about:blank", title: "", status: 409, code: "question", question };
      return Response.json(problem, { status: 409, headers: { "Content-Type": "application/problem+json" } });
    });
  });
  const loseIt = async () => {
    await open(<Asking />);
    does = ["ask", "lost"];
    await press("Save");
    fireEvent.click(await screen.findByRole("button", { name: "Yes" }));
    await ends('not saved {"sure":"Yes"}');
    expect(out).toHaveLength(2);
  };

  test("the very same goes with the same answers and the same key, and nobody is asked again; once only", async () => {
    await loseIt();
    await press("Save");
    await ends('saved {"sure":"Yes"}');
    expect(out).toHaveLength(3);
    expect(out[2]).toEqual(out[1]);
    expect(out[2]).toMatchObject({ Answers: { sure: "Yes" }, version: '"1"' });
    // It is done. The same once more is another save, so it is asked about.
    does = ["ask", "ok"];
    await press("Save");
    fireEvent.click(await screen.findByRole("button", { name: "No" }));
    await ends('saved {"sure":"No"}');
    expect(out.slice(3).map(({ Answers }) => Answers)).toEqual([{}, { sure: "No" }]);
    expect(out[4]?.key).not.toBe(out[1]?.key);
  });

  test.each([
    ["one changed letter", () => type("Notes", "Typed.")],
    ["another version", () => press("Read anew")],
  ])("%s is another save: it is asked about anew", async (_, change) => {
    await loseIt();
    await change();
    does = ["ask", "ok"];
    await press("Save");
    expect(out[2]?.Answers).toEqual({});
    fireEvent.click(await screen.findByRole("button", { name: "No" }));
    await ends('saved {"sure":"No"}');
    expect(out[3]?.Answers).toEqual({ sure: "No" });
    expect(out[3]?.key).not.toBe(out[1]?.key);
  });

  test("when it asks all the same it wasn't done: the old answers are gone, and a person answers", async () => {
    await loseIt();
    does = ["ask", "ask", "ok"];
    await press("Save");
    fireEvent.click(await screen.findByRole("button", { name: "No" }));
    await ends('saved {"sure":"No"}');
    expect(out.slice(2).map(({ Answers }) => Answers)).toEqual([{ sure: "Yes" }, {}, { sure: "No" }]);
  });

  test("lost twice, it is known still", async () => {
    await loseIt();
    does = ["lost"];
    await press("Save");
    await ends('not saved {"sure":"Yes"}');
    await press("Save");
    await ends('saved {"sure":"Yes"}');
    expect(out).toHaveLength(4);
    expect(out[3]).toEqual(out[1]);
  });
});
