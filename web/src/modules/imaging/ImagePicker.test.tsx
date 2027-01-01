// SPDX-License-Identifier: AGPL-3.0-or-later
// As a form of another module has it within itself.
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { PracticeTime } from "../../app/clock";
import { newMemory } from "../../app/data";
import { Inside } from "../../app/Inside";
import { NoticeProvider } from "../../app/notice";
import { AskProvider } from "../../ui/Dialog";
import { expectNoAxeFaults } from "../../ui/testing";
import type { ImagePickerProps } from "./ImagePicker";
import "./inside/image-picker";
import { forgetSaves, imagesAnswer, type PretendFile, withImageLists } from "./made-up/images.mjs";
import { giveRoom } from "./testing";

giveRoom();
/** There is no canvas here. Each picture that was drawn, by its size, and the texts on it. */
const { sheets, texts } = vi.hoisted(() => ({ sheets: [] as string[], texts: [] as unknown[] }));
vi.mock("./out/canvas", () => ({
  readPicture: async () => ({ width: 8, height: 8, close: () => {} }),
  newSheet: (width: number, height: number) => ({
    pen: new Proxy(
      {},
      {
        get: (_, name) => (text: unknown) => {
          if (name === "fillText") texts.push(text);
          return { width: 10 };
        },
        set: () => true,
      },
    ),
    width,
    height,
    toFile: async (type: string) => {
      sheets.push(`${width > height ? "wide" : "high"} ${type}`);
      return new Blob([type], { type });
    },
  }),
}));

const patients = [{ PatNum: 912, LName: "Sample", FName: "P912", PatStatus: "Patient", Age: 41 }];
let asked: URL[];
/** Said in place of the list. */
let refusal: { status: number; code: string } | null;
/** What is written on the made-up mount, in place of the usual. */
let written: string | null;
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

beforeEach(() => {
  asked = [];
  refusal = null;
  written = null;
  sheets.length = 0;
  texts.length = 0;
  forgetSaves();
  vi.stubGlobal("fetch", async (address: string) => {
    const url = new URL(address, "http://localhost");
    asked.push(url);
    if (url.pathname === "/api/v1/capabilities") return json(200, { TimeZone: "America/Los_Angeles" });
    if (url.pathname === "/api/v1/referencedata") {
      const names = url.searchParams.get("Lists")?.split(",") ?? [];
      return json(200, withImageLists({ Items: names.map((Name) => ({ Name, Version: "1", Rows: [] })) }));
    }
    if (refusal) return json(refusal.status, { type: "about:blank", title: "No", ...refusal });
    if (url.searchParams.has("Longest")) url.searchParams.set("Longest", "8");
    const answer = imagesAnswer("GET", url, patients);
    if (!answer) return json(404, { type: "about:blank", title: "Not there", status: 404, code: "not_found" });
    if (!("bytes" in answer))
      return json(
        200,
        JSON.parse(JSON.stringify(answer).replace(/Watch this|Made-up series/g, (old) => written ?? old)),
      );
    const { bytes, type, headers } = answer as PretendFile;
    return new Response(bytes, { headers: { "Content-Type": type, ...headers } });
  });
  return () => vi.unstubAllGlobals();
});

const onPick = vi.fn();
const onCancel = vi.fn();
beforeEach(() => {
  onPick.mockClear();
  onCancel.mockClear();
});
let given: ImagePickerProps;
const Form = () => (
  <NoticeProvider>
    <AskProvider>
      <Inside id="image-picker" {...given} />
    </AskProvider>
  </NoticeProvider>
);
function start(more: Partial<ImagePickerProps> = {}) {
  given = { PatNum: 912, chosenFor: { For: "Sheet", SheetNum: 31 }, onPick, onCancel, ...more };
  const root = createRootRoute({ component: Form, notFoundComponent: () => null });
  const router = createRouter({ routeTree: root, history: createMemoryHistory({ initialEntries: ["/"] }) });
  render(
    <QueryClientProvider client={newMemory()}>
      <PracticeTime>
        <RouterProvider router={router as never} />
      </PracticeTime>
    </QueryClientProvider>,
  );
}
const tree = () => screen.findByRole("tree", {}, { timeout: 15_000 });
const item = (name: RegExp) => within(screen.getByRole("tree")).getByRole("treeitem", { name });
const choose = () => screen.getByRole("button", { name: /^Choose/ });
const isOff = (button: HTMLElement) => button.getAttribute("aria-disabled") === "true";

test("one image is chosen after it was seen, and everything is asked for with what it is for", async () => {
  start();
  await tree();
  expect(isOff(choose())).toBe(true);
  fireEvent.click(item(/Bitewing right/));
  const shown = await screen.findByRole("img", { name: '"Bitewing right" of 02/02/2026' });
  // Dragged to the desktop it would leave without the permission that Export needs.
  expect(shown.getAttribute("draggable")).toBe("false");
  expect(sheets).toHaveLength(1);
  await expectNoAxeFaults();
  fireEvent.click(choose());
  expect(onPick).toHaveBeenCalledTimes(1);
  expect(onPick).toHaveBeenCalledWith({ DocNum: 912001 }, expect.objectContaining({ DocCategory: 102 }));

  const images = asked.filter(({ pathname }) => /documents|images|ImagesToChoose/.test(pathname));
  expect(images.map(({ pathname }) => pathname)).toEqual(
    expect.arrayContaining([
      "/api/v1/patients/912/ImagesToChoose",
      "/api/v1/documents/912001/View",
      "/app/images/912001/Small",
    ]),
  );
  for (const { pathname, searchParams } of images) {
    expect([pathname, searchParams.get("For"), searchParams.get("SheetNum")]).toEqual([pathname, "Sheet", "31"]);
    if (!pathname.endsWith("ImagesToChoose")) expect(searchParams.get("PatNum")).toBe("912");
  }
});

test("what is there now is chosen at the beginning, a mount too, and its category is open", async () => {
  start({ now: { MountNum: 912 } });
  await tree();
  expect(item(/Full mouth/).getAttribute("aria-selected")).toBe("true");
  await screen.findByRole("img", { name: '"Full mouth" of 05/14/2026' });
  fireEvent.click(choose());
  expect(onPick).toHaveBeenCalledWith({ MountNum: 912 }, expect.anything());
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(onCancel).toHaveBeenCalledTimes(1);
});

test("the picture has the masks of who may not see a birth date", async () => {
  written = "born 3/17/1984";
  start();
  await tree();
  fireEvent.click(item(/Full mouth/));
  await screen.findByRole("img", { name: /Full mouth/ });
  const words = texts.filter((text) => String(text).includes("x"));
  expect(words).toEqual(["born x/xx/xxxx", "born x/xx/xxxx"]);
  expect(texts.join()).not.toContain("1984");
});

test("what can't be taken stays in the list and says why, also to a double click", async () => {
  const words = "A mount can't be attached to a task.";
  start({ chosenFor: { For: "Task" }, whyNot: (row) => (row.MountNum ? words : undefined) });
  await tree();
  fireEvent.click(item(/Full mouth/));
  expect(isOff(choose())).toBe(true);
  expect(screen.getAllByText(words)).toHaveLength(1);
  fireEvent.doubleClick(item(/Full mouth/));
  // And once more as a notice.
  await waitFor(() => expect(screen.getAllByText(words).length).toBeGreaterThan(1));
  expect(onPick).not.toHaveBeenCalled();
  fireEvent.doubleClick(item(/Bitewing right/));
  expect(onPick).toHaveBeenCalledWith({ DocNum: 912001 }, expect.anything());
});

test("one that was deleted since is not shown as chosen, and can't be taken", async () => {
  start({ now: { DocNum: 912998 } });
  await tree();
  await screen.findByRole("heading", { name: "This image is not in the patient's list" });
  expect(isOff(choose())).toBe(true);
});

test("who may not choose for it sees no image", async () => {
  refusal = { status: 403, code: "permission_denied" };
  start();
  await waitFor(() => expect(asked.some(({ pathname }) => pathname.endsWith("ImagesToChoose"))).toBe(true));
  await screen.findByRole("heading");
  expect(screen.queryByRole("tree")).toBeNull();
});
