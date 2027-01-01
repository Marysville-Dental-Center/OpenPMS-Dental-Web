// SPDX-License-Identifier: AGPL-3.0-or-later
// A record that one opens is never older than one's own last save: also where no event says that its answer got old (`isUntold` in data.ts).
import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { type ReactNode, useState } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { tables } from "../api/tables";
import { newMemory, useApi } from "./data";
import { useSave } from "./saving";

const nobodyTells = { Path: { TaskListNum: 7 } };
const told = { Path: { PatNum: 912 } };
/** What the server has stored. Each change makes another version of it. */
let stored: { name: string; version: number };
let asked: string[];
let hold: Promise<void> | undefined;
let memory: QueryClient;

beforeEach(() => {
  stored = { name: "Front desk", version: 1 };
  asked = [];
  hold = undefined;
  memory = newMemory();
  vi.stubGlobal("fetch", async (address: string, { method = "GET", body }: { method?: string; body?: string }) => {
    asked.push(`${method} ${address}`);
    if (method !== "GET") stored = { name: JSON.parse(body ?? "{}").Descript, version: stored.version + 1 };
    const { name, version } = stored;
    if (method === "GET") await hold;
    return new Response(JSON.stringify({ TaskListNum: 7, PatNum: 912, Descript: name }), {
      headers: { "Content-Type": "application/json", ETag: `"${version}"` },
    });
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const show = (children: ReactNode) => render(<QueryClientProvider client={memory}>{children}</QueryClientProvider>);
const reads = () => asked.filter((one) => one.startsWith("GET")).length;
const later = (milliseconds: number) => vi.setSystemTime(Date.now() + milliseconds);

/** As most panels: what it opens with stays what one types into. */
function Editor() {
  const { data } = useApi("getTaskList", nobodyTells);
  return data ? <Fields first={data.data.Descript ?? ""} etag={data.etag} /> : <p>Loading</p>;
}
function Fields({ first, etag }: { first: string; etag: string | null }) {
  const [name, setName] = useState(first);
  const { save } = useSave("updateTaskList");
  return (
    <>
      <input aria-label="Name" value={name} onChange={({ target }) => setName(target.value)} />
      <button type="button" onClick={() => void save({ ...nobodyTells, Body: { Descript: name } } as never, { etag })}>
        Save
      </button>
    </>
  );
}
const Other = () => <p>{`Beside it: ${useApi("getTaskList", nobodyTells).data?.data.Descript}`}</p>;

const Two = () => (
  <>
    <p>{`One ${useApi("getTaskList", nobodyTells).data?.data.Descript}`}</p>
    <p>{`Two ${useApi("getTaskList", nobodyTells).data?.data.Descript}`}</p>
  </>
);

const Patient = () => <p>{`It is ${useApi("getPatient", told).data ? "there" : "on its way"}`}</p>;
function Window({ children }: { children: ReactNode }) {
  const [isOpen, setOpen] = useState(true);
  return (
    <>
      <button type="button" onClick={() => setOpen(!isOpen)}>
        {isOpen ? "Close" : "Open"}
      </button>
      {isOpen && children}
    </>
  );
}

test("the two reads of these tests are what they stand for", () => {
  expect(tables()?.CHANGED_BY.getTaskList).toBeUndefined();
  expect(tables()?.CHANGED_BY.getPatient).toBeDefined();
});

test("save, close, open again: the new value, and never the old one on the way", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  show(
    <Window>
      <Editor />
    </Window>,
  );
  fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "Reception" } });
  fireEvent.click(screen.getByText("Save"));
  await waitFor(() => expect(stored.name).toBe("Reception"));
  fireEvent.click(screen.getByText("Close"));
  later(60_000);
  fireEvent.click(screen.getByText("Open"));
  expect(screen.queryByLabelText("Name")).toBeNull();
  expect(await screen.findByLabelText<HTMLInputElement>("Name").then((one) => one.value)).toBe("Reception");
});

test("what a colleague has saved shows at the next opening, also when something else on the page still has the old one", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  show(
    <>
      <Other />
      <Window>
        <Editor />
      </Window>
    </>,
  );
  await screen.findByLabelText("Name");
  await screen.findByText("Beside it: Front desk");
  fireEvent.click(screen.getByText("Close"));
  stored = { name: "Hygiene", version: 9 };
  later(60_000);
  let go = () => {};
  hold = new Promise((resolve) => {
    go = resolve;
  });
  fireEvent.click(screen.getByText("Open"));
  // The form waits; what only shows stays as it is meanwhile.
  expect(screen.getByText("Loading")).toBeDefined();
  expect(screen.getByText("Beside it: Front desk")).toBeDefined();
  go();
  expect(await screen.findByLabelText<HTMLInputElement>("Name").then((one) => one.value)).toBe("Hygiene");
  await screen.findByText("Beside it: Hygiene");
});

test("it costs one request at each opening, also when two parts of it ask for the same", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  show(
    <Window>
      <Two />
    </Window>,
  );
  await screen.findByText("Two Front desk");
  expect(reads()).toBe(1);
  fireEvent.click(screen.getByText("Close"));
  later(60_000);
  fireEvent.click(screen.getByText("Open"));
  await screen.findByText("Two Front desk");
  expect(reads()).toBe(2);
});

test("an answer of which the events tell stays in memory, and is asked for no second time", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  show(
    <Window>
      <Patient />
    </Window>,
  );
  await screen.findByText("It is there");
  fireEvent.click(screen.getByText("Close"));
  later(60_000);
  fireEvent.click(screen.getByText("Open"));
  expect(screen.getByText("It is there")).toBeDefined();
  expect(reads()).toBe(1);
});
