// SPDX-License-Identifier: AGPL-3.0-or-later
import { act, cleanup, createEvent, fireEvent, render, screen, within } from "@testing-library/react";
import { type ComponentProps, useState } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../testing";
import type { Column } from "./arrange";
import { Grid, type GridHandle } from "./Grid";

giveSizes();
beforeEach(cleanup);
afterEach(() => {
  document.documentElement.removeAttribute("style");
  delete document.documentElement.dataset.density;
});

interface Row {
  id: number;
  name: string;
  cents: number;
}
const rows: readonly Row[] = ["Sample", "Example", "Trial", "Test", "Model"].map((name, index) => ({
  id: 100 + index,
  name,
  cents: (index * 37) % 5,
}));
const columns: readonly Column<Row>[] = [
  { id: "name", head: "Name", width: 100, grow: 1, text: (row) => row.name },
  {
    id: "amount",
    head: "Amount",
    width: 60,
    align: "right",
    text: (row) => `${row.cents}.00`,
    sortBy: (row) => row.cents,
    total: "10.00",
  },
  { id: "extra", head: "Extra", width: 60, text: () => "x", isExtra: true },
];
const rowKey = (row: Row) => row.id;

function List(props: Partial<ComponentProps<typeof Grid<Row>>>) {
  return <Grid label="People" rows={rows} columns={columns} rowKey={rowKey} selection="many" {...props} />;
}

const grid = () => screen.getByRole("grid", { name: "People" });
const shown = () => [...document.querySelectorAll("[data-row]")].map((row) => row.firstElementChild?.textContent);
const selected = () =>
  screen.queryAllByRole("row", { selected: true }).map((row) => row.firstElementChild?.textContent);
const active = () =>
  document.getElementById(grid().getAttribute("aria-activedescendant") ?? "")?.firstElementChild?.textContent;
const key = (name: string, more = {}) => fireEvent.keyDown(grid(), { key: name, ...more });
const mouse = (name: string, more = {}) =>
  fireEvent.pointerDown(screen.getByRole("gridcell", { name }), { pointerType: "mouse", button: 0, ...more });

test("a hand that isn't quite still drags nothing, also where the rows move while the button is down", () => {
  const chosen: unknown[] = [];
  render(<List onSelect={(next) => chosen.push([...next])} selected={new Set()} />);
  const sized = vi
    .spyOn(Element.prototype, "getBoundingClientRect")
    .mockImplementation(() => ({ top: 0, left: 0, bottom: 400, right: 400, width: 400, height: 400 }) as DOMRect);
  const move = (clientY: number) =>
    act(() => void window.dispatchEvent(new MouseEvent("pointermove", { clientX: 41, clientY, buttons: 1 })));
  mouse("Sample", { clientX: 40, clientY: 100 });
  // What lies at this spot now is another row.
  move(101);
  expect(chosen).toEqual([[100]]);
  move(140);
  expect(chosen.length).toBe(2);
  sized.mockRestore();
});

test("has names, numbers and sums for those who hear the page", async () => {
  render(<List />);
  expect(grid().getAttribute("aria-rowcount")).toBe("7");
  expect(shown()).toEqual(["Sample", "Example", "Trial", "Test", "Model"]);
  expect(screen.getByRole("gridcell", { name: "10.00" })).toBeTruthy();
  mouse("Trial");
  await expectNoAxeFaults();
});

test("arrows select, Shift selects a range, Ctrl only moves, Space turns around, Ctrl+A takes all", () => {
  const select = vi.fn();
  render(<List onSelect={select} />);
  key("ArrowDown");
  expect(selected()).toEqual(["Sample"]);
  key("ArrowDown");
  key("ArrowDown", { shiftKey: true });
  expect(selected()).toEqual(["Example", "Trial"]);
  key("End", { ctrlKey: true });
  expect(active()).toBe("Model");
  expect(selected()).toEqual(["Example", "Trial"]);
  key(" ");
  expect(selected()).toEqual(["Example", "Trial", "Model"]);
  key("a", { ctrlKey: true });
  expect(selected()).toHaveLength(5);
  expect(select).toHaveBeenLastCalledWith(new Set([100, 101, 102, 103, 104]), { withControl: false });
  key("Home");
  expect(selected()).toEqual(["Sample"]);
});

test("the mouse selects as in the Windows app", () => {
  render(<List />);
  mouse("Example");
  mouse("Test", { shiftKey: true });
  expect(selected()).toEqual(["Example", "Trial", "Test"]);
  mouse("Trial", { ctrlKey: true });
  expect(selected()).toEqual(["Example", "Test"]);
});

test("a double click or Enter opens the row", () => {
  const open = vi.fn();
  render(<List onOpen={open} />);
  fireEvent.doubleClick(screen.getByRole("gridcell", { name: "Trial" }));
  expect(open).toHaveBeenLastCalledWith(rows[2]);
  key("End");
  key("Enter");
  expect(open).toHaveBeenLastCalledWith(rows[4]);
});

test("typing goes to the row, and the same letter to the next one with it", () => {
  render(<List />);
  key("t");
  expect(active()).toBe("Trial");
  key("e");
  expect(active()).toBe("Test");
});

test("a click on a head sorts, a second one turns it around, and the selection stays with its row", () => {
  render(<List />);
  mouse("Example");
  const head = screen.getByRole("button", { name: "Name" });
  fireEvent.click(head);
  expect(shown()).toEqual(["Example", "Model", "Sample", "Test", "Trial"]);
  expect(screen.getByRole("columnheader", { name: "Name" }).getAttribute("aria-sort")).toBe("ascending");
  fireEvent.click(head);
  expect(shown()).toEqual(["Trial", "Test", "Sample", "Model", "Example"]);
  expect(selected()).toEqual(["Example"]);
});

test("the menu of a head hides, shows, moves and sizes columns, and what was changed is told", async () => {
  const arranged = vi.fn();
  render(<List onArrange={arranged} />);
  const heads = () => screen.getAllByRole("columnheader").map((head) => head.textContent);
  const menu = (head: string, entry: string) => {
    fireEvent.contextMenu(screen.getByRole("button", { name: head }));
    fireEvent.click(within(screen.getByRole("menu")).getByRole("menuitem", { name: entry }));
  };
  menu("Name", "Show Extra");
  expect(heads()).toEqual(["Name", "Amount", "Extra"]);
  menu("Name", "Move right");
  expect(heads()).toEqual(["Amount", "Name", "Extra"]);
  menu("Name", "Hide Name");
  expect(heads()).toEqual(["Amount", "Extra"]);
  expect(arranged).toHaveBeenLastCalledWith({
    order: ["amount", "name", "extra"],
    shown: { extra: true, name: false },
  });
  menu("Extra", "All columns as they were");
  expect(heads()).toEqual(["Name", "Amount"]);
  fireEvent.contextMenu(screen.getByRole("button", { name: "Name" }));
  await expectNoAxeFaults();
});

test("arrows go from head to head", () => {
  render(<List />);
  const [first, second] = [
    screen.getByRole("button", { name: "Name" }),
    screen.getByRole("button", { name: "Amount" }),
  ];
  first.focus();
  fireEvent.keyDown(first, { key: "ArrowRight" });
  expect(document.activeElement).toBe(second);
  expect([first.tabIndex, second.tabIndex]).toEqual([-1, 0]);
});

test("Ctrl+C copies the selected rows as a table", () => {
  render(<List />);
  mouse("Example");
  key("ArrowDown", { shiftKey: true });
  const copy = createEvent.copy(grid());
  const data = new Map<string, string>();
  Object.defineProperty(copy, "clipboardData", {
    value: { setData: (kind: string, text: string) => data.set(kind, text) },
  });
  fireEvent(grid(), copy);
  expect(data.get("text/plain")).toBe("Example\t2.00\r\nTrial\t4.00");
  expect(copy.defaultPrevented).toBe(true);
});

test("a right click on a selected row keeps the others, on another row it selects that", () => {
  const menu = vi.fn(() => [{ text: "Refund", onSelect: () => {}, needs: "Payment Edit" }]);
  render(<List menu={menu} />);
  mouse("Example");
  key("ArrowDown", { shiftKey: true });
  fireEvent.contextMenu(screen.getByRole("gridcell", { name: "Trial" }));
  expect(menu).toHaveBeenLastCalledWith([rows[1], rows[2]]);
  expect(
    within(screen.getByRole("menu"))
      .getAllByRole("menuitem")
      .map((item) => item.textContent),
  ).toEqual(['Refund You need the permission "Payment Edit".', "Copy Cell Text", "Copy RowsCtrl+C"]);
  fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
  fireEvent.contextMenu(screen.getByRole("gridcell", { name: "Model" }));
  expect(menu).toHaveBeenLastCalledWith([rows[4]]);
});

function Shrinking() {
  const [list, setList] = useState(rows);
  return (
    <>
      <button type="button" onClick={() => setList(rows.filter((row) => row.name !== "Trial"))}>
        Delete
      </button>
      <List rows={list} />
    </>
  );
}

test("when a colleague deletes the row one is on, the arrows go on from its place", () => {
  render(<Shrinking />);
  key("t");
  expect(active()).toBe("Trial");
  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
  expect(active()).toBe("Test");
  key("ArrowDown");
  expect(active()).toBe("Model");
});

test("on a tablet there are boxes to tick, and a finger selects when it is lifted", async () => {
  document.documentElement.dataset.density = "touch";
  render(<List />);
  const row = (name: string) =>
    screen.getByRole("gridcell", { name }).closest("[data-row]")?.firstElementChild as HTMLElement;
  fireEvent.pointerDown(row("Example"), { pointerType: "touch" });
  expect(screen.queryAllByRole("row", { selected: true })).toHaveLength(0);
  fireEvent.click(row("Example"), { detail: 1 });
  fireEvent.click(row("Test"), { detail: 1 });
  expect(screen.getAllByRole("row", { selected: true })).toHaveLength(2);
  await expectNoAxeFaults();
  fireEvent.click(screen.getByRole("checkbox", { name: "Select all" }));
  expect(screen.getAllByRole("row", { selected: true })).toHaveLength(5);
});

test("an empty list says so", () => {
  render(<List rows={[]} empty="No claims are waiting." />);
  expect(screen.getByText("No claims are waiting.")).toBeTruthy();
  key("ArrowDown");
});

/** Two groups with a subtotal each, and a total. */
const withSums: readonly Row[] = [
  { id: 1, name: "Sample", cents: 1 },
  { id: 2, name: "Example", cents: 2 },
  { id: -1, name: "Subtotal 1", cents: 3 },
  { id: 3, name: "Trial", cents: 4 },
  { id: 4, name: "Model", cents: 5 },
  { id: -2, name: "Subtotal 2", cents: 9 },
  { id: -3, name: "Total", cents: 12 },
];
const isSum = (row: Row) => row.id < 0;

test("a subtotal is no record: keys, mouse, Ctrl+A and a double click pass it by", async () => {
  const open = vi.fn();
  render(<List rows={withSums} isSum={isSum} onOpen={open} />);
  mouse("Example");
  key("ArrowDown");
  expect(selected()).toEqual(["Trial"]);
  key("ArrowUp", { shiftKey: true });
  expect(selected()).toEqual(["Example", "Trial"]);
  mouse("Subtotal 1");
  expect(selected()).toEqual(["Example", "Trial"]);
  key("End");
  expect(selected()).toEqual(["Model"]);
  key("ArrowDown");
  expect(active()).toBe("Model");
  key("t");
  key("o");
  expect(active()).not.toBe("Total");
  key("a", { ctrlKey: true });
  expect(selected()).toEqual(["Sample", "Example", "Trial", "Model"]);
  fireEvent.doubleClick(screen.getByRole("gridcell", { name: "Total" }));
  expect(open).not.toHaveBeenCalled();
  await expectNoAxeFaults();
});

test("sorting leaves a subtotal where it is and sorts the rows above it", () => {
  render(<List rows={withSums} isSum={isSum} />);
  fireEvent.click(screen.getByRole("button", { name: "Name" }));
  expect(shown()).toEqual(["Example", "Sample", "Subtotal 1", "Model", "Trial", "Subtotal 2", "Total"]);
});

test("a right click on a subtotal only copies", () => {
  const menu = vi.fn(() => [{ text: "Refund", onSelect: () => {} }]);
  render(<List rows={withSums} isSum={isSum} menu={menu} />);
  fireEvent.contextMenu(screen.getByRole("gridcell", { name: "Total" }));
  expect(within(screen.getByRole("menu")).queryByRole("menuitem", { name: "Refund" })).toBeNull();
  expect(within(screen.getByRole("menu")).getByRole("menuitem", { name: "Copy Cell Text" })).toBeTruthy();
});

const hinted: readonly Column<Row>[] = columns.map((column) =>
  column.id === "amount"
    ? { ...column, hint: (row) => (row.name === "Trial" ? "Once in six months" : undefined) }
    : column,
);

test("what has no room in a cell shows when the mouse rests, on a tap, and from the menu", async () => {
  vi.useFakeTimers();
  render(<List columns={hinted} />);
  const cell = screen.getByRole("gridcell", { name: "4.00" });
  fireEvent.pointerOver(cell, { pointerType: "mouse" });
  expect(screen.queryByText("Once in six months")).toBeNull();
  act(() => void vi.advanceTimersByTime(500));
  expect(screen.getByText("Once in six months")).toBeTruthy();
  fireEvent.pointerOver(screen.getByRole("gridcell", { name: "Trial" }), { pointerType: "mouse" });
  act(() => void vi.advanceTimersByTime(500));
  expect(screen.queryByText("Once in six months")).toBeNull();
  vi.useRealTimers();

  fireEvent.click(cell, { detail: 1 });
  expect(screen.getByText("Once in six months")).toBeTruthy();
  await expectNoAxeFaults();
  key("Escape");
  expect(screen.queryByText("Once in six months")).toBeNull();

  fireEvent.contextMenu(screen.getByRole("gridcell", { name: "Trial" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "More about Amount" }));
  expect(screen.getByText("Once in six months")).toBeTruthy();
});

test("the button of a row opens its menu, and keeps several marked rows together", () => {
  const menu = vi.fn(() => []);
  render(<List menu={menu} />);
  expect(document.querySelectorAll("[data-more]")).toHaveLength(5);
  mouse("Example");
  mouse("Trial", { ctrlKey: true });
  const more = [...document.querySelectorAll("[data-row]")][2]?.querySelector("[data-more]");
  if (!more) throw new Error("no button");
  fireEvent.pointerDown(more, { pointerType: "mouse", button: 0 });
  fireEvent.click(more);
  expect(menu).toHaveBeenLastCalledWith([rows[1], rows[2]]);
  expect(screen.getByRole("menu", { name: "People" })).toBeTruthy();
});

test("several marked rows bring the bar with what can be done with them", async () => {
  const actions = vi.fn(() => <button type="button">Schedule</button>);
  render(<List actions={actions} />);
  mouse("Example");
  expect(screen.queryByText("1 selected")).toBeNull();
  mouse("Test", { ctrlKey: true });
  expect(screen.getByText("2 selected")).toBeTruthy();
  expect(actions).toHaveBeenLastCalledWith([rows[1], rows[3]]);
  await expectNoAxeFaults();
  // The list is the same as before: one goes on with the keys.
  expect(selected()).toEqual(["Example", "Test"]);
  fireEvent.click(screen.getByRole("button", { name: "Select nothing" }));
  expect(selected()).toEqual([]);
  expect(screen.queryByText("2 selected")).toBeNull();
});

test("small rows and large ones, as the list begins or as the person has chosen", () => {
  const root = document.documentElement.style;
  root.setProperty("--row", "2.75rem");
  root.setProperty("--row-compact", "2rem");
  const arrange = vi.fn();
  const height = () => document.querySelector<HTMLElement>("[data-row]")?.style.height;
  const { rerender } = render(<List onArrange={arrange} />);
  expect(height()).toBe("44px");
  rerender(<List key="long" startsCompact onArrange={arrange} />);
  expect(height()).toBe("32px");
  fireEvent.contextMenu(screen.getByRole("button", { name: "Name" }), { button: 2 });
  fireEvent.click(screen.getByRole("menuitemradio", { name: "Small rows" }));
  expect(arrange).toHaveBeenLastCalledWith({ isCompact: false });
  expect(height()).toBe("44px");
});

test("a row with more to it opens by its arrow and by key, and what stands in it isn't the row", async () => {
  const details = (row: Row) =>
    row.name === "Example"
      ? () => (
          <button type="button" onClick={open}>
            Attachment
          </button>
        )
      : undefined;
  const open = vi.fn();
  const select = vi.fn();
  render(<List details={details} onSelect={select} />);
  const row = () => screen.getByRole("row", { name: /^Example/ });
  expect(screen.getByRole("treegrid", { name: "People" })).toBeTruthy();
  expect(row().getAttribute("aria-expanded")).toBe("false");
  expect(screen.getByRole("row", { name: /^Trial/ }).getAttribute("aria-expanded")).toBeNull();
  const arrow = row().querySelector("[data-opens]");
  if (arrow) fireEvent.click(arrow);
  expect(row().getAttribute("aria-expanded")).toBe("true");
  await expectNoAxeFaults();
  const inside = screen.getByRole("button", { name: "Attachment" });
  fireEvent.pointerDown(inside, { pointerType: "mouse", button: 0 });
  fireEvent.click(inside);
  expect(open).toHaveBeenCalledTimes(1);
  expect(select).not.toHaveBeenCalled();
  const list = screen.getByRole("treegrid");
  for (const name of ["ArrowDown", "ArrowDown", "ArrowLeft"]) fireEvent.keyDown(list, { key: name });
  expect(screen.queryByRole("button", { name: "Attachment" })).toBeNull();
  fireEvent.keyDown(list, { key: "ArrowRight" });
  expect(screen.getByRole("button", { name: "Attachment" })).toBeTruthy();
});

test("a list whose order says something isn't sorted by its heads", () => {
  render(<List keepsOrder arrangement={{ sorting: { column: "name", isDown: false } }} />);
  expect(shown()).toEqual(["Sample", "Example", "Trial", "Test", "Model"]);
  fireEvent.click(screen.getByRole("button", { name: "Name" }));
  expect(shown()).toEqual(["Sample", "Example", "Trial", "Test", "Model"]);
  fireEvent.contextMenu(screen.getByRole("button", { name: "Name" }), { button: 2 });
  expect(screen.queryByRole("menuitemradio", { name: "Sort up" })).toBeNull();
  expect(screen.getByRole("menuitem", { name: "Wider" })).toBeTruthy();
});

test("the page hears whether Ctrl was held", () => {
  const select = vi.fn();
  render(<List onSelect={select} />);
  mouse("Example");
  expect(select).toHaveBeenLastCalledWith(new Set([101]), { withControl: false });
  mouse("Trial", { ctrlKey: true });
  expect(select).toHaveBeenLastCalledWith(new Set([101, 102]), { withControl: true });
});

const long = Array.from({ length: 200 }, (_, index) => ({ id: index, name: `Row ${index}`, cents: 0 }));

test("it can begin at its end, be told where to go, and keeps its place when rows come above", () => {
  const scrolled: number[] = [];
  Object.defineProperty(HTMLElement.prototype, "scrollHeight", { configurable: true, get: () => 100_000 });
  Element.prototype.scrollTo = function (this: Element, to?: ScrollToOptions | number) {
    if (typeof to !== "object" || to.top === undefined) return;
    this.scrollTop = to.top;
    scrolled.push(to.top);
    fireEvent.scroll(this);
  } as Element["scrollTo"];
  const handle: { current: GridHandle | null } = { current: null };
  const { rerender } = render(<List rows={long} startsAtEnd handle={handle} />);
  expect(screen.getByRole("gridcell", { name: "Row 199" })).toBeTruthy();
  act(() => handle.current?.scrollTo(50));
  expect(screen.getByRole("gridcell", { name: "Row 50" })).toBeTruthy();
  expect(screen.queryByRole("gridcell", { name: "Row 199" })).toBeNull();
  const before = scrolled.at(-1) ?? 0;
  const older = Array.from({ length: 10 }, (_, index) => ({ id: 1000 + index, name: `Older ${index}`, cents: 0 }));
  rerender(<List rows={[...older, ...long]} startsAtEnd handle={handle} />);
  const height = Number.parseFloat(document.querySelector<HTMLElement>("[data-row]")?.style.height ?? "");
  expect(scrolled.at(-1)).toBe(before + 10 * height);
  act(() => handle.current?.toEnd());
  expect(screen.getByRole("gridcell", { name: "Row 199" })).toBeTruthy();
});

test("a color of the practice stands as a strip at the row's edge", () => {
  render(<List rowLook={(row) => (row.name === "Trial" ? { strip: "#2a9d67" } : undefined)} />);
  const strips = [...document.querySelectorAll<HTMLElement>("[data-row] > span[aria-hidden]")];
  expect(strips.map((one) => one.parentElement?.dataset.row)).toEqual(["2"]);
});

test("a note may begin below a column", () => {
  render(<List note={() => "Made up"} noteFrom="amount" isNotePlain />);
  const note = screen.getAllByRole("gridcell", { name: "Made up" })[0];
  expect(note?.getAttribute("aria-colindex")).toBe("2");
});

test("rows with the same key stay apart, and none of an earlier list is left on the page", () => {
  const told = vi.spyOn(console, "error").mockImplementation(() => {});
  const same = (names: readonly string[]) => names.map((name) => ({ id: 7, name, cents: 1 }));
  const { rerender } = render(<List rows={same(["Sample", "Example", "Trial"])} />);
  expect(shown()).toEqual(["Sample", "Example", "Trial"]);
  rerender(<List rows={same(["Test", "Model"])} />);
  expect(shown()).toEqual(["Test", "Model"]);
  rerender(<List />);
  expect(shown()).toEqual(["Sample", "Example", "Trial", "Test", "Model"]);
  // Whoever writes the page reads it, and nobody else.
  expect(told.mock.calls.flat().join()).toContain('The list "People" has rows with the same key.');
  expect(told.mock.calls.flat().join()).not.toContain("Encountered two children");
  told.mockRestore();
});

test("an amount has its room, also in the sum, and no cell has a class that isn't there", () => {
  const long: readonly Column<Row>[] = [
    { id: "name", head: "Name", width: 100, grow: 1, text: (row) => row.name },
    { id: "amount", head: "Amount", width: 30, align: "right", text: (row) => `${row.cents}.00`, total: "-12,345.67" },
  ];
  const widthOf = () => Number(/([\d.]+)em$/.exec(grid().style.getPropertyValue("--columns"))?.[1]) * 12;
  const { rerender } = render(<List columns={long} />);
  expect(widthOf()).toBeGreaterThan(65);
  // What somebody made narrower stays so.
  rerender(<List columns={long} arrangement={{ widths: { amount: 30 } }} />);
  expect(widthOf()).toBeCloseTo(30, 1);
  expect(document.querySelectorAll('[class*="undefined"]')).toHaveLength(0);
});

test("an old record that lacks an amount breaks no list", () => {
  const amount = { id: "amount", head: "Amount", width: 30, align: "right" as const };
  const lacking: readonly Column<Row>[] = [{ ...amount, text: () => undefined as unknown as string }];
  render(<List columns={lacking} />);
  expect(screen.getAllByRole("row").length).toBeGreaterThan(5);
});
