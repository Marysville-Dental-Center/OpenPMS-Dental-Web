// SPDX-License-Identifier: AGPL-3.0-or-later
// Saves, one after another, and the way back, against a server that keeps one mount.
import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, renderHook, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Schemas } from "../../../api/types";
import { newMemory, useApi } from "../../../app/data";
import { NoticeProvider } from "../../../app/notice";
import { madeUpMount } from "../testing";
import { resetAll, rotate } from "./lie";
import { lookOf, withFilters, withLevels } from "./look";
import { useChanges } from "./useChanges";
import { usePresets } from "./usePresets";

type Shown = Schemas["DocumentShown"];
type Drawing = Schemas["ImageDrawingShown"];
type Body = Record<string, unknown>;

/** What the server has. Each change of an image makes another version of it. */
let images: Shown[] = [];
let drawings: Drawing[] = [];
let presets: Schemas["ImageAdjustPreset"][] = [];
let last = 0;
const saves: { what: string; body: Body; headers: Headers }[] = [];
/** The next save is answered so, or the one after as many more. */
let refusal: { status: number; code: string; after?: number } | null = null;

const json = (body: unknown, status = 200, ETag?: string) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...(ETag && { ETag }) },
  });
const problem = (status: number, code: string) => json({ type: "", title: "No", status, code }, status);
const view = (): Schemas["MountView"] => ({
  ...(madeUpMount as Schemas["MountView"]),
  ETag: "m",
  Documents: images.map((one) => ({ ...one })),
  Drawings: [...drawings],
  Covers: { PatNums: [912] },
});
const numbered = <T,>(what: T): T & { version: string } => ({ ...what, version: `v${++last}` });

function put(docNum: number, change: Partial<Shown["Document"]>) {
  const { version } = numbered({});
  images = images.map((one) =>
    one.Document.DocNum === docNum ? { ...one, ETag: version, Document: { ...one.Document, ...change } } : one,
  );
  return images.find((one) => one.Document.DocNum === docNum) as Shown;
}

function answer(what: string, body: Body, headers: Headers): Response {
  const [, number = ""] = /\/(\d+)/.exec(what) ?? [];
  const isOld = (now: string | undefined) => headers.get("If-Match") !== now;
  const Screen = { Operation: "getMountView", Result: "There" };
  if (what === "POST /documents/Adjustments") {
    const [item] = body.Items as Schemas["ImageAdjustment"][];
    const { DocNum = 0, Filters, WindowingMin = 0, WindowingMax } = item ?? {};
    put(DocNum, WindowingMax === undefined ? {} : { WindowingMin, WindowingMax });
    images = images.map((one) =>
      one.Document.DocNum === DocNum && Filters ? { ...one, Adjustments: { DocNum, ...Filters } } : one,
    );
    return json({ Items: [{ DocNum, Saved: true, Refused: null }] });
  }
  if (what.startsWith("PUT /documents/")) {
    if (isOld(images.find((one) => one.Document.DocNum === Number(number))?.ETag)) return problem(412, "changed");
    const { Reason: _reason, ...fields } = body;
    const one = put(Number(number), fields);
    return json(one.Document, 200, one.ETag);
  }
  if (what.endsWith("/Place")) {
    const { Gesture, Document, MountItemNum, InSlot } = body as Schemas["MountImagePlace"];
    const moved = images.find((one) => one.Document.DocNum === Document.DocNum);
    if (moved?.ETag !== Document.ETag) return problem(412, "changed");
    const from = moved.Document.MountItemNum;
    const noCrop = { CropX: 0, CropY: 0, CropW: 0, CropH: 0 };
    put(Document.DocNum, {
      MountItemNum: Gesture === "Unmount" ? 30 : (MountItemNum ?? 0),
      ToothNumbers: "",
      ...noCrop,
    });
    if (InSlot) put(InSlot.DocNum, { MountItemNum: Gesture === "MoveToSlot" ? (from ?? 0) : 30, ...noCrop });
    return json({ MountNum: 7, Documents: [], Screen: { ...Screen, Body: view(), ETag: `w${last}` } });
  }
  if (what === "POST /imagedraws") {
    const drawing = { ...body, ImageDrawNum: ++last } as Drawing;
    drawings.push(drawing);
    return json(drawing);
  }
  const at = drawings.findIndex((one) => one.ImageDrawNum === Number(number));
  const drawing = drawings[at];
  if (!drawing) return problem(404, "not_found");
  const version = JSON.stringify(drawing);
  if (what.startsWith("GET")) return json(drawing, 200, version);
  if (isOld(version)) return problem(412, "changed");
  if (what.startsWith("PUT")) drawings[at] = { ...drawing, ...body };
  else drawings.splice(at, 1);
  return json(drawings[at] ?? {});
}

let memory: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={memory}>
    <NoticeProvider>{children}</NoticeProvider>
  </QueryClientProvider>
);
beforeEach(() => {
  memory = newMemory();
  images = madeUpMount.Documents.map((one) => ({
    IsNoteFile: false,
    Adjustments: null,
    Pair: null,
    Analysis: null,
    ...one,
  }));
  drawings = [];
  presets = [{ ImageAdjustPresetNum: 4, Description: "Night", ItemOrder: 0, IsHidden: false }];
  saves.length = 0;
  refusal = null;
  vi.stubGlobal(
    "fetch",
    async (address: string, { method = "GET", headers, body }: RequestInit & { headers: Headers }) => {
      const path = address.replace("/api/v1", "").replace(/\?.*/, "");
      if (path === "/mounts/7/View") return json(view(), 200, `w${last}`);
      if (method === "GET" && path === "/imageadjustpresets") return json({ Items: presets, Next: null });
      if (method === "GET" && path === "/imageadjustpresets/4") return json({ ...presets[0], Gamma: 2 }, 200, "p");
      if (method !== "GET") saves.push({ what: `${method} ${path}`, body: JSON.parse(String(body ?? "{}")), headers });
      if (method !== "GET" && refusal) {
        const { status, code, after = 0 } = refusal;
        refusal = after > 0 ? { status, code, after: after - 1 } : null;
        if (after === 0) return problem(status, code);
      }
      return answer(`${method} ${path}`, JSON.parse(String(body ?? "{}")), headers);
    },
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function open() {
  const { result } = renderHook(
    () => ({
      mount: useApi("getMountView", { Path: { MountNum: 7 } }).data?.data,
      ...useChanges({ patNum: 912, mountNum: 7 }),
    }),
    { wrapper },
  );
  await waitFor(() => expect(result.current.mount).toBeDefined());
  const image = (docNum: number) => {
    const found = result.current.mount?.Documents.find(({ Document }) => Document.DocNum === docNum);
    if (!found) throw new Error(`no image ${docNum}`);
    return found;
  };
  return { result, image, now: () => result.current };
}
const undo = async (now: () => { undo: () => void; isSaving: boolean }) => {
  act(() => now().undo());
  await waitFor(() => expect(now().isSaving).toBe(false));
};
const size = { width: 1000, height: 500 };
/** The word of the page about it. */
const told = () => screen.getAllByRole("status")[0]?.textContent;

test("brightness, then a filter, then back with Ctrl+Z and again with Ctrl+Y", async () => {
  const { now, image } = await open();
  const first = lookOf(image(61));
  const brighter = withLevels(first, { brightness: 20 });
  await act(async () => {
    // The second is asked for while the first is on its way.
    await Promise.all([now().look(61, brighter), now().look(61, withFilters(brighter, { IsInverted: true }))]);
  });
  expect(saves.map(({ body }) => body.Items)).toEqual([
    [{ DocNum: 61, WindowingMin: 0, WindowingMax: 230 }],
    [{ DocNum: 61, Filters: { Gamma: 1, Sharpen: 0, Smooth: "Off", IsAutoContrast: false, IsInverted: true } }],
  ]);
  expect(saves[0]?.headers.get("Idempotency-Key")).toBeTruthy();
  expect(lookOf(image(61)).filters.IsInverted).toBe(true);

  await act(async () => void fireEvent.keyDown(document.body, { key: "z", ctrlKey: true }));
  await waitFor(() => expect(lookOf(image(61))).toEqual(brighter));
  await undo(now);
  expect(lookOf(image(61))).toEqual(first);
  expect([now().canUndo, now().canRedo]).toEqual([false, true]);
  await act(async () => void fireEvent.keyDown(document.body, { key: "y", ctrlKey: true }));
  await waitFor(() => expect(lookOf(image(61))).toEqual(brighter));
});

test("each turn is sent with the version that the last one made", async () => {
  const { now, image } = await open();
  const right = () => now().lie(61, (from) => rotate(from, "RotateRight", true), "Rotate right", size);
  await act(async () => void (await Promise.all([right(), right()])));
  expect(image(61).Document.DegreesRotated).toBe(180);
  expect(saves.map(({ body }) => body)).toEqual([
    { DegreesRotated: 90, Reason: "RotateRight" },
    { DegreesRotated: 180, Reason: "RotateRight" },
  ]);
  expect(saves[0]?.headers.get("If-Match")).toBe("a");
  expect(saves[0]?.headers.get("Openpms-Screen")).toBe("getImagesModule?PatNum=912&Parts=List");
  expect(saves[1]?.headers.get("If-Match")).not.toBe("a");
  await undo(now);
  expect(saves[2]?.body).toEqual({ DegreesRotated: 90, Reason: "RotateLeft" });
  expect(image(61).Document.DegreesRotated).toBe(90);
});

test("a colleague's change is never written over, and ends the way back", async () => {
  const { now, image } = await open();
  await act(async () => void (await now().lie(61, (from) => rotate(from, "RotateRight", true), "Rotate right", size)));
  put(61, { DegreesRotated: 270 });
  // The page hasn't heard of it: the version says it.
  await undo(now);
  expect(told()).toContain("Someone else changed this");
  expect(now().canUndo).toBe(true);
  await waitFor(() => expect(image(61).Document.DegreesRotated).toBe(270));
  await undo(now);
  expect(told()).toContain("on another computer since");
  expect(now().canUndo).toBe(false);
  expect(saves).toHaveLength(2);
});

test("an image changes places with another, and both come back with their crop and teeth", async () => {
  const crop = { CropX: 1, CropY: 2, CropW: 30, CropH: 20 };
  put(61, { ...crop, ToothNumbers: "1,2,3" });
  const { now, image } = await open();
  await act(async () => void (await now().move({ does: "move", docNum: 61, slot: 22 })));
  expect([61, 62].map((one) => image(one).Document.MountItemNum)).toEqual([22, 21]);
  expect(image(61).Document.CropW).toBe(0);
  await undo(now);
  expect(image(61).Document).toMatchObject({ MountItemNum: 21, ToothNumbers: "1,2,3", ...crop });
  expect(image(62).Document.MountItemNum).toBe(22);
  expect(saves.map(({ body }) => body.Gesture ?? body.Reason)).toEqual(["MoveToSlot", "MoveToSlot", "Adjust", "Teeth"]);
});

test("an image that is back in its slot without its crop ends the steps, and the next change begins with what is stored", async () => {
  put(61, { CropX: 1, CropY: 2, CropW: 30, CropH: 20, ToothNumbers: "1,2,3" });
  const { now, image } = await open();
  await act(async () => void (await now().move({ does: "move", docNum: 61, slot: 22 })));
  refusal = { status: 409, code: "date_locked", after: 1 };
  await undo(now);
  // The move back, and the crop that was refused. The teeth aren't tried after it.
  expect(saves.map(({ body }) => body.Gesture ?? body.Reason)).toEqual(["MoveToSlot", "MoveToSlot", "Adjust"]);
  expect(told()).toContain("Not saved");
  expect([now().canUndo, now().canRedo]).toEqual([false, false]);
  expect(image(61).Document).toMatchObject({ MountItemNum: 21, CropW: 0, ToothNumbers: "" });

  await act(async () => void (await now().lie(61, (from) => rotate(from, "RotateRight", true), "Rotate right", size)));
  expect(image(61).Document.DegreesRotated).toBe(90);
  expect(now().canUndo).toBe(true);
});

test("Reset of a turned and cropped image is taken back in two saves, and only whole or not at all counts as a step", async () => {
  const before = { DegreesRotated: 90, CropX: 1, CropY: 2, CropW: 30, CropH: 20 };
  put(61, before);
  const { now, image } = await open();
  const reset = () => act(async () => void (await now().lie(61, resetAll, "Reset", size)));
  await reset();
  await undo(now);
  // It can't be turned while it is cropped, so the turn comes first.
  expect(saves.slice(1).map(({ body }) => body)).toEqual([
    { DegreesRotated: 90, Reason: "Size" },
    { CropX: 1, CropY: 2, CropW: 30, CropH: 20, Reason: "Size" },
  ]);
  expect(image(61).Document).toMatchObject(before);
  expect(now().canRedo).toBe(true);

  await reset();
  refusal = { status: 409, code: "date_locked", after: 1 };
  await undo(now);
  expect(saves).toHaveLength(6);
  expect(told()).toContain("Not saved");
  expect(told()).not.toContain("nothing was taken back");
  expect([now().canUndo, now().canRedo]).toEqual([false, false]);
  expect(image(61).Document).toMatchObject({ DegreesRotated: 90, CropW: 0 });
  // The next one begins with the version that the first of the two saves made.
  await act(async () => void (await now().lie(61, (from) => rotate(from, "RotateRight", true), "Rotate right", size)));
  expect(image(61).Document.DegreesRotated).toBe(180);
  expect(now().canUndo).toBe(true);
});

test("an image goes out of its slot and back, and nothing is sent for the slot where it is", async () => {
  const { now, image } = await open();
  await act(async () => void (await now().move({ does: "move", docNum: 61, slot: 21 })));
  expect(saves).toHaveLength(0);
  await act(async () => void (await now().move({ does: "unmount", docNum: 61 })));
  expect(image(61).Document.MountItemNum).toBe(30);
  await undo(now);
  expect(image(61).Document.MountItemNum).toBe(21);
  expect(saves[1]?.body).toMatchObject({ Gesture: "Remount", MountItemNum: 21, InSlot: null });
});

const on = { DocNum: 61, DrawType: "Line", ColorDraw: -1 } as const;

test("a line that was erased comes back under another number, and the steps before still find it", async () => {
  const { now } = await open();
  const shown = () => now().mount?.Drawings.map((one) => one.DrawingSegment);
  await act(async () => void (await now().draw({ add: { ...on, DrawingSegment: "1,1;2,2" } }, "Line")));
  const line = now().mount?.Drawings[0] as Drawing;
  await act(async () => void (await now().draw({ change: line, to: { DrawingSegment: "1,1;9,9" } }, "Edit points")));
  const longer = now().mount?.Drawings[0] as Drawing;
  await act(async () => void (await now().draw({ erase: longer }, "Erase")));
  expect(shown()).toEqual([]);
  await undo(now);
  expect(shown()).toEqual(["1,1;9,9"]);
  expect(now().mount?.Drawings[0]?.ImageDrawNum).not.toBe(line.ImageDrawNum);
  await undo(now);
  expect(shown()).toEqual(["1,1;2,2"]);
  await undo(now);
  expect(shown()).toEqual([]);
  expect(drawings).toEqual([]);
  expect(saves.filter(({ what }) => !what.startsWith("POST")).every(({ headers }) => headers.get("If-Match"))).toBe(
    true,
  );
});

test("a drawing that a colleague has moved isn't changed", async () => {
  drawings = [{ ...on, ImageDrawNum: 500, DrawingSegment: "1,1;2,2" }];
  const { now } = await open();
  const line = now().mount?.Drawings[0] as Drawing;
  drawings = [{ ...line, DrawingSegment: "5,5;6,6" }];
  let isDone = true;
  await act(async () => {
    isDone = await now().draw({ change: line, to: { ColorDraw: -256 } }, "Change color");
  });
  // Only what changes is compared: the color is still the one that the person saw.
  expect(isDone).toBe(true);
  await act(async () => {
    isDone = await now().draw({ change: line, to: { DrawingSegment: "1,1;9,9" } }, "Edit points");
  });
  expect(isDone).toBe(false);
  expect(saves).toHaveLength(1);
  expect(told()).toContain("make your change again");
});

test("a save that was refused is said, and leaves no step", async () => {
  const { now } = await open();
  refusal = { status: 409, code: "date_locked" };
  await act(async () => void (await now().draw({ add: { ...on, DrawingSegment: "1,1;2,2" } }, "Line")));
  expect(told()).toContain("Not saved");
  expect(now().canUndo).toBe(false);
  refusal = { status: 502, code: "save_in_doubt" };
  await act(async () => void (await now().draw({ add: { ...on, DrawingSegment: "1,1;2,2" } }, "Line")));
  expect(told()).toContain("It may have been saved");
  expect(saves).toHaveLength(2);
});

test("a preset that somebody else has changed isn't written over", async () => {
  const { result } = renderHook(usePresets, { wrapper });
  await waitFor(() => expect(result.current.presets).toHaveLength(5));
  const night = result.current.presets[4];
  let isDone = true;
  await act(async () => {
    isDone = await result.current.rename({ ...night, Gamma: 1 }, "Evening");
  });
  expect(isDone).toBe(false);
  expect(saves).toHaveLength(0);
});
