// SPDX-License-Identifier: AGPL-3.0-or-later
import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRootRoute, createRouter, Outlet, RouterProvider } from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { type ReactNode, useState } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ApiError } from "../api/client";
import { PartMissing } from "../api/tables";
import { AskProvider } from "../ui/Dialog";
import { TextField } from "../ui/Field";
import { Panel } from "../ui/Panel";
import { expectNoAxeFaults } from "../ui/testing";
import { Parts, pageParts, panelParts } from "./built";
import { newMemory, takeChange, useApi } from "./data";
import { useForm } from "./form";
import { NoticeProvider } from "./notice";
import { SidePanelProvider, useSidePanel, useUnsaved } from "./panel";
import { useOpenPanel } from "./panels";
import { placeOf } from "./places";

// As if nobody had built this one: which are left changes from week to week.
vi.mock("./places", async (original) => {
  const places = await original<typeof import("./places")>();
  return { ...places, isBuilt: (id: string) => id !== "statement" && places.isBuilt(id) };
});

beforeEach(() => {
  cleanup();
  inPage = null;
  vi.restoreAllMocks();
});
afterEach(() => vi.unstubAllGlobals());

function Form({ title, isUnsaved = false, onClose }: { title: string; isUnsaved?: boolean; onClose?: () => void }) {
  const { close } = useSidePanel();
  useUnsaved(isUnsaved);
  return (
    <Panel title={title} onClose={onClose ?? close}>
      <TextField label="Note" value="" onChange={() => {}} />
    </Panel>
  );
}

let may: Promise<boolean> | undefined;
function Saves() {
  const { close, mayLeave } = useSidePanel();
  useUnsaved(true);
  const save = () => {
    close();
    may = mayLeave("/two");
  };
  return (
    <Panel title="Saves" onClose={close}>
      <button type="button" onClick={save}>
        Save
      </button>
    </Panel>
  );
}

/** It saves, and does this before it answers. */
function Ends({ meanwhile }: { meanwhile: (side: ReturnType<typeof useSidePanel>) => void }) {
  const side = useSidePanel();
  const save = () => {
    meanwhile(side);
    return Promise.resolve(true);
  };
  return (
    <Panel title="Ends" onSave={save} onClose={side.close}>
      Nothing
    </Panel>
  );
}

let saves: string[] = [];
/** A form that keeps in itself what is typed. */
function Typing({ title }: { title: string }) {
  const { open, close, mayLeave } = useSidePanel();
  const [text, setText] = useState("");
  useUnsaved(text !== "");
  const save = () => {
    saves.push(title);
    return Promise.resolve(false);
  };
  const to = (next: string) => void open(<Typing title={next} />, { name: next, comesBack: true });
  return (
    <Panel title={title} isUnsaved={text !== ""} onSave={save} onClose={close}>
      <TextField label={`Note of ${title}`} value={text} onChange={setText} />
      {["Lower", "Upper", "Highest"].map((next) => (
        <button key={next} type="button" onClick={() => to(next)}>
          {`To ${next}`}
        </button>
      ))}
      <button
        type="button"
        onClick={() => {
          may = mayLeave();
        }}
      >
        Something else here
      </button>
    </Panel>
  );
}

let answer: () => void = () => {};
/** It deletes something, and closes when the answer is there. */
function Deletes({ stays = false }: { stays?: boolean }) {
  const { open, close } = useSidePanel();
  const erase = () =>
    void new Promise<void>((done) => {
      answer = done;
    }).then(close);
  return (
    <Panel title="Deletes" onClose={close}>
      <button type="button" onClick={erase}>
        Delete
      </button>
      <button type="button" onClick={() => void open(<Typing title="Upper" />, { comesBack: true, staysOpen: stays })}>
        To Upper
      </button>
      <button
        type="button"
        onClick={() => void open((done) => <Form title="Handed" onClose={done} />, { comesBack: true })}
      >
        To one that gets its close
      </button>
    </Panel>
  );
}

let memory: QueryClient;
let source = { LName: "Example", Note: "", version: '"1"' };
const sent: (string | undefined)[] = [];

/** A record that is read, and its form, which hears of changes as every form does. */
function Source() {
  const read = useApi("getReferral", { Path: { ReferralNum: 4581 } }, { old: { types: ["referral.*"] } });
  const now = read.data;
  if (!now) return null;
  const storedOf = ({ data, etag }: typeof now) => ({
    fields: { LName: data.LName ?? "", Note: data.Note ?? "" },
    etag: etag ?? undefined,
  });
  const readAgain = async () => {
    const { data } = await read.refetch();
    return data && storedOf(data);
  };
  return <SourceForm stored={storedOf(now)} readAgain={readAgain} />;
}
type SourceFields = Pick<typeof source, "LName" | "Note">;
function SourceForm({ stored, readAgain }: Pick<Parameters<typeof useForm<SourceFields>>[0], "stored" | "readAgain">) {
  const { open, close } = useSidePanel();
  const form = useForm<SourceFields>({
    ...{ stored, readAgain, isNew: false, check: () => ({}) },
    send: async (_mine, _changes, etag) => {
      sent.push(etag);
      const problem = { type: "", title: "Changed", status: 412, code: "changed" };
      return { ok: false, error: new ApiError(problem, null) };
    },
  });
  return (
    <Panel title="Source" isUnsaved={form.isUnsaved} onSave={form.save} onClose={close}>
      <p role="alert">{form.trouble}</p>
      <TextField label="Last Name" value={form.mine.LName} onChange={form.take("LName")} />
      <TextField label="Source's note" value={form.mine.Note} onChange={form.take("Note")} />
      <button type="button" onClick={() => void open(<Form title="Over it" />, { comesBack: true })}>
        To what is over it
      </button>
    </Panel>
  );
}

let extra: ReactNode = null;
/** In the page itself, and not beside it. */
let inPage: ReactNode = null;

function Page() {
  const { open, panel } = useSidePanel();
  const openPanel = useOpenPanel();
  const entries = {
    extra: () => open(extra),
    above: () => open(extra, { comesBack: true }),
    staying: () => open(<Form title="Staying" />, { staysOpen: true }),
    first: () => open(<Form title="First" />, { name: "first" }),
    unsaved: () => open(<Form title="Unsaved" isUnsaved />, { name: "unsaved" }),
    second: () => open(<Form title="Second" />, { comesBack: true }),
    statement: () => openPanel("statement", { PatNum: 912 }, { comesBack: true }),
  };
  return (
    <>
      {Object.entries(entries).map(([name, run]) => (
        <button key={name} type="button" onClick={() => void run()}>
          {name}
        </button>
      ))}
      <Outlet />
      {inPage}
      {panel}
    </>
  );
}

async function start() {
  const root = createRootRoute({
    component: () => (
      <AskProvider>
        <SidePanelProvider>
          <Page />
        </SidePanelProvider>
      </AskProvider>
    ),
    notFoundComponent: () => null,
  });
  const router = createRouter({ routeTree: root, history: createMemoryHistory({ initialEntries: ["/one"] }) });
  render(<RouterProvider router={router as never} />);
  await screen.findByRole("button", { name: "first" });
  return router;
}
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const heading = (name: string) => screen.findByRole("heading", { name });

const Nothing = () => null;

/** How React asks a lazy component for its code. */
function codeOf(part: unknown): unknown {
  const { _payload, _init } = part as { _payload: unknown; _init: (payload: unknown) => unknown };
  try {
    return _init(_payload);
  } catch (promise) {
    return promise;
  }
}

test("who saves, closes and goes on in the same moment isn't asked about the form that is done", async () => {
  extra = <Saves />;
  await start();
  press("extra");
  await heading("Saves");
  press("Save");
  await expect(may).resolves.toBe(true);
  expect(screen.queryByRole("dialog", { name: "Leave without saving?" })).toBeNull();
});

test("a save closes its own panel once, and never the one that is there by then", async () => {
  await start();
  const ends = async (meanwhile: Parameters<typeof Ends>[0]["meanwhile"], name: string) => {
    extra = <Ends meanwhile={meanwhile} />;
    press("first");
    await heading("First");
    fireEvent.click(screen.getByRole("button", { name }));
    await heading("Ends");
    await act(async () => press("Save"));
  };
  // It closed itself, and the one before is back.
  await ends(({ close }) => close(), "above");
  await heading("First");
  // It went on to another one.
  await ends(({ close, open }) => {
    close();
    void open(<Form title="Made" />, { comesBack: true });
  }, "above");
  await heading("Made");
  // Something was opened over it: that stays, and behind it is the one before, not the form once more.
  await ends(({ open }) => void open(<Form title="Over" />, { comesBack: true }), "above");
  await heading("Over");
  press("Close");
  await heading("First");
});

test("one that stays goes along to the next page, and is there again when one over it closes with its page", async () => {
  const router = await start();
  press("staying");
  await heading("Staying");
  await act(() => router.navigate({ to: "/two" as never }));
  expect(screen.getByRole("heading", { name: "Staying" })).toBeTruthy();
  press("second");
  await heading("Second");
  await act(() => router.navigate({ to: "/three" as never }));
  await heading("Staying");
  press("Close");
  await waitFor(() => expect(screen.queryByRole("heading", { name: "Staying" })).toBeNull());
});

test("a panel over another one: what was typed below stays, out of sight and reach, and one comes back to where one was", async () => {
  saves = [];
  const router = await start();
  extra = <Typing title="Lower" />;
  press("extra");
  await heading("Lower");
  const field = screen.getByLabelText<HTMLInputElement>("Note of Lower");
  fireEvent.change(field, { target: { value: "typed" } });
  const button = screen.getByRole("button", { name: "To Upper" });
  act(() => button.focus());
  press("To Upper");
  await heading("Upper");
  expect(screen.queryByRole("dialog")).toBeNull();
  // Nobody sees it, and neither the keyboard nor a screen reader gets there.
  const lower = field.closest("aside");
  expect(lower?.hidden).toBe(true);
  expect(lower?.hasAttribute("inert")).toBe(true);
  expect(screen.getAllByRole("complementary")).toHaveLength(1);
  expect(document.querySelectorAll("[data-panel]")).toHaveLength(1);
  await expectNoAxeFaults();
  // The keys are those of the one that shows.
  fireEvent.keyDown(document.body, { key: "s", ctrlKey: true });
  await waitFor(() => expect(saves).toEqual(["Upper"]));
  // Nothing of this panel is unsaved; the page as a whole has something.
  press("Something else here");
  await expect(may).resolves.toBe(true);
  fireEvent.change(screen.getByLabelText("Note of Upper"), { target: { value: "more" } });
  press("Something else here");
  fireEvent.click(await screen.findByRole("button", { name: "Stay" }));
  await expect(may).resolves.toBe(false);
  fireEvent.keyDown(document.body, { key: "Escape" });
  fireEvent.click(await screen.findByRole("button", { name: "Leave without saving" }));
  await heading("Lower");
  expect(screen.getByLabelText("Note of Lower")).toBe(field);
  expect([field.value, lower?.hidden, lower?.hasAttribute("inert")]).toEqual(["typed", false, false]);
  await waitFor(() => expect(document.activeElement).toBe(button));
  fireEvent.keyDown(document.body, { key: "s", ctrlKey: true });
  await waitFor(() => expect(saves).toEqual(["Upper", "Lower"]));
  // One that takes their place asks for all of them.
  press("To Upper");
  await heading("Upper");
  press("first");
  fireEvent.click(await screen.findByRole("button", { name: "Stay" }));
  await heading("Upper");
  // Another page takes them all.
  await act(() => router.navigate({ to: "/two" as never }));
  await waitFor(() => expect(document.querySelector("aside")).toBeNull());
});

function Child() {
  useUnsaved(true);
  return <p>A form</p>;
}
const running = { title: "Leave while it runs?", text: "It goes on.", yes: "Leave", no: "Stay" };
/** A panel, and who in it says that something isn't saved: itself, the component around it, a form inside, all of them, or something that runs. */
function Kind({ title, own, around, inside, runs, asksItself, onClose }: KindProps) {
  const { close } = useSidePanel();
  useUnsaved(around === true || runs === true, runs ? { question: running } : {});
  return (
    <Panel
      title={title}
      {...(own !== undefined && { isUnsaved: own })}
      {...(asksItself && { asksItself })}
      onClose={onClose ?? close}
    >
      {inside && <Child />}
    </Panel>
  );
}
interface KindProps {
  title: string;
  own?: boolean;
  around?: boolean;
  inside?: boolean;
  runs?: boolean;
  asksItself?: boolean;
  onClose?: () => void;
}
const ways = [
  ["the X", () => press("Close")],
  ["Escape", () => void fireEvent.keyDown(document.body, { key: "Escape" })],
] as const;

test.each(
  [
    { own: true },
    { around: true },
    { inside: true },
    { own: false, inside: true },
    { own: true, around: true, inside: true },
    { runs: true },
  ].flatMap((kind) => ways.map(([way, go]) => ({ kind, way, go }))),
)("$way asks once: $kind", async ({ kind, go }) => {
  extra = <Kind title="Kind" {...kind} />;
  await start();
  press("extra");
  await heading("Kind");
  const question = kind.runs ? running.title : "Leave without saving?";
  const yes = kind.runs ? "Leave" : "Leave without saving";
  go();
  await screen.findByRole("dialog", { name: question });
  press("Stay");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await heading("Kind");
  go();
  await screen.findByRole("dialog", { name: question });
  press(yes);
  await waitFor(() => expect(screen.queryByRole("heading", { name: "Kind" })).toBeNull());
  expect(screen.queryByRole("dialog")).toBeNull();
});

test.each(ways)("%s closes without a question what has nothing unsaved, also over one that has", async (_way, go) => {
  extra = <Typing title="Lower" />;
  await start();
  press("extra");
  await heading("Lower");
  fireEvent.change(screen.getByLabelText("Note of Lower"), { target: { value: "typed" } });
  press("second");
  await heading("Second");
  go();
  await heading("Lower");
  expect(screen.queryByRole("dialog")).toBeNull();
});

test.each(ways)("%s goes straight to a panel that asks in its own words", async (_way, go) => {
  const onClose = vi.fn();
  extra = <Kind title="Kind" around asksItself onClose={onClose} />;
  await start();
  press("extra");
  await heading("Kind");
  go();
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  expect(screen.queryByRole("dialog")).toBeNull();
});

function PutRight() {
  const { close, mayLeave } = useSidePanel();
  useUnsaved(true, { isPutRight: true });
  return (
    <Panel title="New one" isUnsaved={false} onClose={close}>
      <button type="button" onClick={() => void mayLeave("/elsewhere")}>
        another page
      </button>
    </Panel>
  );
}

test("what the panel's own closing puts right is asked about on the way to another page, and not at its X", async () => {
  extra = <PutRight />;
  await start();
  press("extra");
  await heading("New one");
  press("another page");
  await screen.findByRole("dialog", { name: "Leave without saving?" });
  press("Stay");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  press("Close");
  await waitFor(() => expect(screen.queryByRole("heading", { name: "New one" })).toBeNull());
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("a panel in the page itself asks too: by what it says, or else by the page's forms", async () => {
  const onClose = vi.fn();
  inPage = <Kind title="In the page" around onClose={onClose} />;
  await start();
  press("Close");
  await screen.findByRole("dialog", { name: "Leave without saving?" });
  press("Leave without saving");
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  cleanup();
  // What the page has beside it stays.
  inPage = <Kind title="In the page" own={false} around onClose={onClose} />;
  await start();
  press("Close");
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(2));
  expect(screen.queryByRole("dialog")).toBeNull();
});

let openOver: () => void = () => {};
/** A page whose panel gets the page's own `close`, which closes the one that shows. */
function PageWithPanels({ isUnsaved }: { isUnsaved: boolean }) {
  const { open, close } = useSidePanel();
  openOver = () =>
    void open(
      <Panel title="Next" onClose={close}>
        Next
      </Panel>,
      { name: "next", comesBack: true },
    );
  return (
    <>
      <button type="button" onClick={() => void open(<Kind title="First" inside={isUnsaved} onClose={close} />)}>
        begin
      </button>
      <button type="button" onClick={openOver}>
        go on
      </button>
    </>
  );
}

test.each(ways)("%s closes at once what is saved, and not the one that opens in the same moment", async (_way, go) => {
  inPage = <PageWithPanels isUnsaved={false} />;
  await start();
  press("begin");
  await heading("First");
  go();
  expect(screen.queryByRole("heading", { name: "First" })).toBeNull();
  press("go on");
  await heading("Next");
  await act(async () => {});
  expect(screen.getByRole("heading", { name: "Next" })).toBeTruthy();
});

test("a yes closes the panel that was asked about, also when another has opened over it meanwhile", async () => {
  inPage = <PageWithPanels isUnsaved />;
  await start();
  press("begin");
  await heading("First");
  press("Close");
  await screen.findByRole("dialog", { name: "Leave without saving?" });
  await act(async () => openOver());
  press("Leave without saving");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await heading("Next");
  // Nothing of the first one is left below it.
  press("Close");
  await waitFor(() => expect(screen.queryByRole("heading", { name: "Next" })).toBeNull());
  expect(screen.queryByRole("heading", { name: "First" })).toBeNull();
});

function Slow({ save, onClose }: { save: () => Promise<boolean>; onClose: () => void }) {
  const { close } = useSidePanel();
  useUnsaved(true);
  const end = () => {
    onClose();
    close();
  };
  return (
    <Panel title="Slow" isUnsaved onSave={save} onClose={end}>
      Typed
    </Panel>
  );
}

test("after a save that worked nothing is asked, also in the moment before it closes", async () => {
  let worked: (is: boolean) => void = () => {};
  const onClose = vi.fn();
  extra = <Slow save={() => new Promise<boolean>((done) => (worked = done))} onClose={onClose} />;
  await start();
  press("extra");
  await heading("Slow");
  press("Save");
  await act(async () => {
    worked(true);
    await Promise.resolve();
    await Promise.resolve();
    fireEvent.keyDown(document.body, { key: "Escape" });
  });
  await waitFor(() => expect(screen.queryByRole("heading", { name: "Slow" })).toBeNull());
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(onClose).toHaveBeenCalledTimes(1);
});

test("no panel gets around the one question: only ui/Panel makes one, and no onClose or Cancel goes its own way unless it is named here", () => {
  const files = import.meta.glob(["../{app,modules,ui}/**/*.tsx", "!../**/*.test.tsx"], {
    query: "?raw",
    import: "default",
    eager: true,
  }) as Record<string, string>;
  expect(Object.keys(files).length).toBeGreaterThan(500);
  const makes = Object.entries(files).filter(([, text]) => /^\s*data-panel=/m.test(text));
  expect(makes.map(([path]) => path)).toEqual(["../ui/Panel.tsx"]);
  const faults: string[] = [];
  const own: string[] = [];
  for (const [path, text] of Object.entries(files))
    for (const [tag] of text.matchAll(/<Panel\s(?:[^>]|=>)*>/g)) {
      if (/\basksItself\b/.test(tag)) own.push(path);
      else if (/onClose=\{[^}]*(mayLeave|useLeave|\bask\()/.test(tag)) faults.push(path);
    }
  expect(faults).toEqual([]);
  // While a card is charged its X stops the waiting.
  expect(own).toEqual(["../modules/account/cards/CardEntry.tsx"]);
  const cancels = Object.entries(files)
    .filter(([, text]) => text.includes("<Panel") && /useUnsaved|isUnsaved/.test(text))
    .filter(([, text]) => /onPress=\{(onClose|close)\}>\s*Cancel\s*</.test(text))
    .map(([path]) => path);
  expect(cancels.sort()).toEqual([
    // Before anything is charged.
    "../modules/account/cards/CardEntry.tsx",
    // While its lists are still on their way.
    "../modules/imaging/GroupIntoMount.tsx",
  ]);
});

test("one that closes after an answer closes itself, and not the one that was opened over it meanwhile", async () => {
  await start();
  extra = <Deletes />;
  press("extra");
  await heading("Deletes");
  press("Delete");
  press("To Upper");
  await heading("Upper");
  const field = screen.getByLabelText<HTMLInputElement>("Note of Upper");
  fireEvent.change(field, { target: { value: "typed" } });
  await act(async () => answer());
  expect(screen.queryByRole("dialog")).toBeNull();
  await heading("Upper");
  expect(screen.getByLabelText("Note of Upper")).toBe(field);
  expect(field.value).toBe("typed");
  expect(document.querySelectorAll("aside")).toHaveLength(1);
});

test("who opens a panel over one's own hands it what closes that one", async () => {
  await start();
  extra = <Deletes />;
  press("extra");
  await heading("Deletes");
  press("To one that gets its close");
  await heading("Handed");
  press("Close");
  await heading("Deletes");
  expect(screen.queryByRole("heading", { name: "Handed" })).toBeNull();
});

test("one that stays from page to page doesn't keep those below it, which belong to the page before", async () => {
  const router = await start();
  extra = <Deletes stays />;
  press("extra");
  await heading("Deletes");
  press("To Upper");
  await heading("Upper");
  await act(() => router.navigate({ to: "/two" as never }));
  await waitFor(() => expect(document.querySelectorAll("aside")).toHaveLength(1));
  press("Close");
  await waitFor(() => expect(document.querySelector("aside")).toBeNull());
});

test("what is open further below isn't opened a second time: one goes back to it", async () => {
  await start();
  extra = <Typing title="Lower" />;
  press("extra");
  await heading("Lower");
  // The first one has no name here, as a page may give none. From the second on they have.
  press("To Upper");
  await heading("Upper");
  const upper = screen.getByLabelText<HTMLInputElement>("Note of Upper");
  fireEvent.change(upper, { target: { value: "typed" } });
  press("To Highest");
  await heading("Highest");
  fireEvent.change(screen.getByLabelText("Note of Highest"), { target: { value: "more" } });
  press("To Upper");
  // What is above it goes, and is asked about.
  fireEvent.click(await screen.findByRole("button", { name: "Stay" }));
  await heading("Highest");
  press("To Upper");
  fireEvent.click(await screen.findByRole("button", { name: "Leave without saving" }));
  await heading("Upper");
  expect(screen.getByLabelText("Note of Upper")).toBe(upper);
  expect(upper.value).toBe("typed");
  expect(screen.queryByLabelText("Note of Highest")).toBeNull();
});

test("a record that changes while another panel is over its form: one comes back to what is stored, and what was typed is never saved over it unseen", async () => {
  memory = newMemory();
  source = { LName: "Example", Note: "", version: '"1"' };
  sent.length = 0;
  let reads = 0;
  vi.stubGlobal("fetch", async () => {
    reads += 1;
    const { version, ...row } = source;
    const headers = { "Content-Type": "application/json", ETag: version };
    return new Response(JSON.stringify({ ReferralNum: 4581, ...row }), { headers });
  });
  const someoneNames = async (LName: string, version: string) => {
    const before = reads;
    source = { ...source, LName, version };
    const event = { EventNum: 8, Type: "referral.updated", ServerDateTime: "2027-01-12T10:00:00Z" };
    await act(async () => takeChange(memory, event));
    await waitFor(() => expect(reads).toBe(before + 1));
  };
  await start();
  extra = (
    <QueryClientProvider client={memory}>
      <NoticeProvider>
        <Source />
      </NoticeProvider>
    </QueryClientProvider>
  );
  press("extra");
  await heading("Source");
  const name = screen.getByLabelText<HTMLInputElement>("Last Name");
  const note = screen.getByLabelText<HTMLInputElement>("Source's note");

  // Nothing is typed: it shows what is stored now.
  press("To what is over it");
  await heading("Over it");
  await someoneNames("Sample", '"2"');
  await waitFor(() => expect(name.value).toBe("Sample"));
  press("Close");
  await heading("Source");
  expect(screen.getByLabelText("Last Name")).toBe(name);

  // Something is typed: it stays, goes with the version on which it was begun, and the form says that somebody was faster.
  fireEvent.change(note, { target: { value: "typed" } });
  press("To what is over it");
  await heading("Over it");
  await someoneNames("Pattern", '"3"');
  press("Close");
  await heading("Source");
  expect([name.value, note.value]).toEqual(["Sample", "typed"]);
  fireEvent.keyDown(document.body, { key: "s", ctrlKey: true });
  await screen.findByText(/^Someone else changed this just now\. What you typed still stands here/);
  expect(sent).toEqual(['"2"']);
  expect([name.value, note.value]).toEqual(["Pattern", "typed"]);
});

test("what a module has is at a place that exists", () => {
  for (const id of [...pageParts.ids, ...panelParts.ids]) expect(placeOf(id), id).toBeTruthy();
});

test("a part comes once, two modules can't have the same, and one that didn't come is asked for again", async () => {
  const loader = vi.fn(() => Promise.reject(new TypeError("Failed to fetch")));
  const parts = new Parts({ "../modules/family/panels/commlog.tsx": loader });
  const part = parts.get("commlog");
  expect(parts.get("commlog")).toBe(part);
  expect(parts.get("claim")).toBeUndefined();
  await expect(codeOf(part)).rejects.toBeInstanceOf(PartMissing);
  // By itself once more, before it is said.
  expect(loader).toHaveBeenCalledTimes(2);
  expect(parts.get("commlog")).not.toBe(part);
  expect(() => new Parts({ "a/panels/x.tsx": loader, "b/panels/x.tsx": loader })).toThrow('Two modules have "x".');
});

test("a part that comes at the second try is no fault", async () => {
  const loader = vi.fn(() => Promise.resolve({ default: Nothing }));
  loader.mockRejectedValueOnce(new TypeError("Failed to fetch"));
  const parts = new Parts({ "../modules/account/panels/claim.tsx": loader });
  const part = parts.get("claim");
  await expect(codeOf(part)).resolves.toBeDefined();
  expect(parts.get("claim")).toBe(part);
});

test("another module's panel says where it is, until it is built, and the one before comes back", async () => {
  vi.spyOn(panelParts, "get").mockReturnValue(undefined);
  await start();
  press("first");
  await heading("First");
  press("statement");
  await heading("Statement");
  expect(screen.getByText("Not here yet: use the Windows app.")).toBeTruthy();
  await expectNoAxeFaults();
  press("Close");
  await heading("First");
  press("Close");
  await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
});

test("the same record again leaves the panel as it is; another one asks about what isn't saved", async () => {
  await start();
  press("unsaved");
  const panel = (await heading("Unsaved")).closest("aside");
  press("unsaved");
  expect((await heading("Unsaved")).closest("aside")).toBe(panel);
  expect(screen.queryByRole("dialog")).toBeNull();
  press("first");
  await screen.findByText("Leave without saving?");
  press("Leave without saving");
  await heading("First");
});

test("a panel closes when one goes to another page", async () => {
  const router = await start();
  press("first");
  await heading("First");
  await act(async () => router.history.push("/one?view=3"));
  await heading("First");
  await act(async () => router.history.push("/two"));
  await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
});
