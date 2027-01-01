// SPDX-License-Identifier: AGPL-3.0-or-later
// The tab Draw: its texts through the page, and what the tools hand over.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { makeChart, makeLists, PatNum } from "../testing";
import { closeChart, openChart, TestServer } from "../testServer";
import { firstPen, toolFor } from "./DrawTab";
import { drawTextOf, movedByKey, pairsOf, segmentOf, textsOf, toArgb } from "./drawings";
import { type Drawings, withWaiting } from "./useDrawings";

giveSizes();

const text = {
  ToothInitialNum: 31,
  PatNum,
  InitialType: "Text" as const,
  DrawText: "250,146;look; again",
  ColorDraw: 0,
};
const line = { ToothInitialNum: 32, PatNum, InitialType: "Drawing" as const, DrawingSegment: "1,2;3,4", ColorDraw: 0 };

describe("the tab", () => {
  let server: TestServer;
  beforeEach(() => {
    server = new TestServer();
    server.chart = makeChart({ ToothInitials: [text, line] });
    server.answer("GET /toothinitials/31", { body: text, etag: '"t31"' });
  });
  afterEach(closeChart);

  const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
  const open = async () => {
    await openChart(server);
    fireEvent.click(screen.getByRole("radio", { name: "Draw" }));
  };
  const texts = () => within(screen.getByRole("region", { name: "Text" }));

  test("a new text goes to the upper left in the chosen color, and next it is moved", async () => {
    await open();
    await expectNoAxeFaults();
    press("Complete, dark");
    press("Add");
    fireEvent.change(screen.getByLabelText("New text"), { target: { value: "  sharp   edge " } });
    press("Put on the teeth");
    await waitFor(() => expect(server.saves).toHaveLength(1));
    expect(server.saves[0]).toMatchObject({
      method: "POST",
      path: "/toothinitials",
      body: { PatNum, ToothNum: "", InitialType: "Text", DrawText: "0,0;sharp edge" },
    });
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Move Text" }).getAttribute("aria-pressed")).toBe("true"),
    );
  });

  test("a double click changes the words, and the place stays", async () => {
    await open();
    fireEvent.doubleClick(texts().getByRole("button", { name: "look; again" }));
    fireEvent.change(screen.getByLabelText("Change the text"), { target: { value: "look closely" } });
    press("Change");
    await waitFor(() => expect(server.saves).toHaveLength(1));
    expect(server.saves[0]).toMatchObject({ method: "PUT", body: { DrawText: "250,146;look closely" } });
    expect(server.saves[0]?.headers.get("If-Match")).toBe('"t31"');
  });

  test("what a colleague has changed meanwhile stays: its place with new words, its words at a new place, and other words aren't lost", async () => {
    await open();
    server.answer("GET /toothinitials/31", { body: { ...text, DrawText: "10,20;look; again" }, etag: '"t32"' });
    fireEvent.doubleClick(texts().getByRole("button", { name: "look; again" }));
    fireEvent.change(screen.getByLabelText("Change the text"), { target: { value: "look closely" } });
    press("Change");
    await waitFor(() => expect(server.saves[0]?.body).toEqual({ DrawText: "10,20;look closely" }));
    server.answer("GET /toothinitials/31", { body: { ...text, DrawText: "250,146;theirs" }, etag: '"t33"' });
    const row = texts().getByRole("button", { name: "look; again" });
    fireEvent.keyDown(row, { key: "ArrowLeft", ctrlKey: true });
    await waitFor(() => expect(server.saves[1]?.body).toEqual({ DrawText: "245,146;theirs" }));
    fireEvent.doubleClick(row);
    fireEvent.change(screen.getByLabelText("Change the text"), { target: { value: "mine" } });
    press("Change");
    await screen.findByText(/Tooth chart: nothing was saved/);
    expect(server.saves).toHaveLength(2);
  });

  test("without a mouse: Ctrl and an arrow key move it, Delete takes it away", async () => {
    await open();
    const row = texts().getByRole("button", { name: "look; again" });
    fireEvent.keyDown(row, { key: "ArrowLeft", ctrlKey: true });
    await waitFor(() => expect(server.saves[0]?.body).toEqual({ DrawText: "245,146;look; again" }));
    fireEvent.keyDown(row, { key: "Delete" });
    await waitFor(() => expect(server.saves[1]).toMatchObject({ method: "DELETE", path: "/toothinitials/31" }));
  });
});

test("each tool hands over what it did, with the chosen color", () => {
  const did = { draw: vi.fn(), erase: vi.fn(), recolor: vi.fn(), move: vi.fn() };
  const tool = (kind: "pointer" | "pen" | "eraser" | "color" | "moveText") =>
    toolFor({ tool: kind, color: "#c00000" }, [text, line], did as unknown as Drawings);
  expect(toolFor(firstPen, [], did as unknown as Drawings)).toBeUndefined();
  const pen = tool("pen");
  if (pen?.kind === "pen") pen.onStroke([{ x: 1, y: 2 }]);
  expect(did.draw).toHaveBeenCalledWith("#c00000", [{ x: 1, y: 2 }]);
  const color = tool("color");
  if (color?.kind === "color") color.onLabel(31);
  expect(did.recolor).toHaveBeenCalledWith(31, "#c00000");
  const mover = tool("moveText");
  if (mover?.kind === "moveText") mover.onMoved(31, { x: 9, y: 8 });
  expect(did.move).toHaveBeenCalledWith({ id: 31, text: "look; again", at: { x: 250, y: 146 } }, { x: 9, y: 8 });
});

test("what is on its way shows already", () => {
  const content = {
    drawings: [{ id: 1, color: "#000000" as const, points: [] }],
    labels: [{ id: 2, color: "#000000" as const, text: "here", at: { x: 1, y: 1 } }],
  };
  const waiting = { strokes: [], erased: [], colored: {}, moved: {} };
  expect(withWaiting(content, waiting)).toBe(content);
  const shown = withWaiting(content, {
    strokes: [{ key: 1, color: "#c00000", points: [{ x: 5, y: 5 }] }],
    erased: [1],
    colored: { 2: "#00ff00" },
    moved: { 2: { x: 7, y: 7 } },
  });
  expect(shown.drawings).toMatchObject([{ color: "#c00000" }]);
  expect(shown.labels).toEqual([{ id: 2, color: "#00ff00", text: "here", at: { x: 7, y: 7 } }]);
});

test("as it is stored", () => {
  expect(
    segmentOf([
      { x: 1.5, y: 2 },
      { x: 3, y: 4 },
    ]),
  ).toBe("1.5,2;3,4");
  expect(drawTextOf({ x: 0, y: 7 }, "two\r\nlines")).toBe("0,7;two lines");
  expect(textsOf([text, line])).toEqual([{ id: 31, text: "look; again", at: { x: 250, y: 146 } }]);
  expect(toArgb("#000000")).toBe(-0x1000000);
  expect(movedByKey({ x: 2, y: 306 }, "ArrowLeft")).toEqual({ x: 0, y: 306 });
  expect(movedByKey({ x: 2, y: 306 }, "ArrowDown")).toEqual({ x: 2, y: 307 });
  expect(movedByKey({ x: 2, y: 306 }, "a")).toBeNull();
  // The light ones stand behind the five dark ones.
  expect(pairsOf(makeLists())[1]).toEqual({ name: "Complete", dark: "#020001", light: "#020006" });
});
