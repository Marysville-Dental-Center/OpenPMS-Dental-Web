// SPDX-License-Identifier: AGPL-3.0-or-later
import { createMemoryHistory, createRootRoute, createRouter, Outlet, RouterProvider } from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, expect, test, vi } from "vitest";
import { AskProvider } from "../ui/Dialog";
import { TextField } from "../ui/Field";
import { Panel } from "../ui/Panel";
import { expectNoAxeFaults } from "../ui/testing";
import { PartMissing, Parts, pageParts, panelParts } from "./built";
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
  vi.restoreAllMocks();
});

function Form({ title, isUnsaved = false }: { title: string; isUnsaved?: boolean }) {
  const { close } = useSidePanel();
  useUnsaved(isUnsaved);
  return (
    <Panel title={title} onClose={close}>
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

let extra: ReactNode = null;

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
