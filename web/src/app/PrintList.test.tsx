// SPDX-License-Identifier: AGPL-3.0-or-later
import { QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Column } from "../ui/grid/arrange";
import { Grid, type GridHandle } from "../ui/grid/Grid";
import { giveSizes } from "../ui/testing";
import { newMemory } from "./data";
import { NoticeProvider } from "./notice";
import { daysOnPaper, PrintList } from "./PrintList";

giveSizes();

interface Row {
  key: string;
  name: string;
  minutes: number;
  head?: string;
}
const columns: readonly Column<Row>[] = [
  { id: "name", head: "Patient", width: 100, text: (row) => row.name },
  { id: "minutes", head: "Min", width: 50, align: "right", text: (row) => String(row.minutes || "") },
  { id: "note", head: "Note", width: 80, text: () => "private", isExtra: true },
  { id: "act", head: "Next step", width: 50, text: () => "", show: () => <button type="button">Go To</button> },
];
const many: readonly Row[] = Array.from({ length: 400 }, (_, at) => ({
  key: `k${at}`,
  name: `Sample${String(at).padStart(3, "0")}`,
  minutes: at,
}));

const asked: unknown[] = [];
let status = 204;
const print = vi.fn();
beforeEach(() => {
  asked.length = 0;
  status = 204;
  print.mockClear();
  vi.stubGlobal("print", print);
  vi.stubGlobal("fetch", async (address: string, { body }: { body: string }) => {
    asked.push([address, JSON.parse(body)]);
    return status === 204
      ? new Response(null, { status })
      : Response.json({ type: "about:blank", title: "No.", status, code: "forbidden" }, { status });
  });
});
afterEach(() => void vi.unstubAllGlobals());

function List({ rows, isRead = true }: { rows: readonly Row[]; isRead?: boolean }) {
  const grid = useRef<GridHandle>(null);
  return (
    <>
      <PrintList grid={grid} log={{ Kind: "RecallList" }} title="Recall List" about={["All dates"]} isRead={isRead} />
      <Grid
        label="People"
        handle={grid}
        rows={rows}
        columns={columns}
        rowKey={(row) => row.key}
        heading={(row) => row.head}
        arrangement={{ sorting: { column: "name", isDown: true } }}
      />
    </>
  );
}
const show = (list: React.ReactNode) =>
  render(
    <QueryClientProvider client={newMemory()}>
      <NoticeProvider>{list}</NoticeProvider>
    </QueryClientProvider>,
  );
const press = () => fireEvent.click(screen.getByRole("button", { name: "Print" }));
const paper = () => document.querySelector<HTMLElement>("[data-paper]");

test("on paper stands what the list shows: its order, its columns, and every row", async () => {
  show(<List rows={many} />);
  expect(paper()).toBeNull();
  press();
  await waitFor(() => expect(print).toHaveBeenCalledTimes(1));
  // The entry comes first.
  expect(asked).toEqual([["/api/v1/audit/trail/Printing", { Kind: "RecallList", Action: "Previewed" }]]);
  const sheet = within(paper() as HTMLElement);
  expect(sheet.getByText("Recall List")).toBeTruthy();
  expect([...(paper()?.querySelectorAll("th") ?? [])].map((one) => one.textContent)).toEqual(["Patient", "Min"]);
  const rows = [...(paper()?.querySelectorAll("tbody tr") ?? [])].map((one) => one.textContent);
  expect(rows).toHaveLength(400);
  expect(rows[0]).toBe("Sample399399");
  act(() => void window.dispatchEvent(new Event("afterprint")));
  expect(paper()).toBeNull();
});

test("a group keeps its heading", async () => {
  const head = { key: "day", name: "", minutes: 0, head: "Monday · 1" };
  show(<List rows={[head, { key: "a", name: "Demo", minutes: 30 }]} />);
  press();
  await waitFor(() => expect(print).toHaveBeenCalled());
  expect(paper()?.querySelector("[data-heading]")?.textContent).toBe("Monday · 1");
});

test("nothing is printed without the entry, of an empty list, or while the list is read", async () => {
  const { unmount } = show(<List rows={many} isRead={false} />);
  press();
  expect(screen.getByRole("button", { name: "Print" }).getAttribute("aria-disabled")).toBe("true");
  expect(asked).toHaveLength(0);
  unmount();

  const empty = show(<List rows={[]} />);
  press();
  expect(await screen.findByText("There is nothing to print.")).toBeTruthy();
  expect(asked).toHaveLength(0);
  empty.unmount();

  status = 403;
  show(<List rows={many} />);
  press();
  expect(await screen.findByText(/^Not printed\./)).toBeTruthy();
  expect(print).not.toHaveBeenCalled();
  expect(paper()).toBeNull();
});

test("the days in words", () => {
  expect(daysOnPaper("2027-01-04", "2027-01-08")).toBe("01/04/2027 to 01/08/2027");
  expect(daysOnPaper("2027-01-04", null)).toBe("Since 01/04/2027");
  expect(daysOnPaper(null, null)).toBe("All dates");
});
