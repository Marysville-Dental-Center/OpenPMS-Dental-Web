// SPDX-License-Identifier: AGPL-3.0-or-later
// The page opens the patient's chart first, as the Chart module does.
import { readFileSync } from "node:fs";
import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, renderHook, screen, waitFor } from "@testing-library/react";
import { lazy, type ReactNode, Suspense } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { newMemory, takeChange, useApi } from "../../app/data";
import { useOpening } from "./opening";
import { asked, begin, known, problem, serve } from "./testServer";
import { usePerio } from "./usePerio";

let memory: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={memory}>{children}</QueryClientProvider>
);
beforeEach(() => {
  begin();
  memory = newMemory();
  vi.stubGlobal("fetch", serve);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const chartAnswer = () => new Response("{}", { headers: { "Content-Type": "application/json" } });
/** What was read of the patient, in order. */
const read = () =>
  asked.map(({ address }) => address).flatMap((one) => /(chartmodules|PerioChart)/.exec(one)?.slice(1) ?? []);
const openings = () => asked.filter(({ address }) => address.includes("/chartmodules/"));

test("the chart is opened once, and only then the perio chart is read", async () => {
  let answer = (_: Response) => {};
  known.instead.push(["GET", "/chartmodules/912", () => new Promise((resolve) => (answer = resolve))]);
  const { result, unmount } = renderHook(() => usePerio(912), { wrapper });
  await waitFor(() => expect(result.current.rights.isKnown).toBe(true));
  expect(read()).toEqual(["chartmodules"]);
  expect(openings()[0]?.headers.get("Openpms-Background")).toBeNull();
  await act(async () => answer(chartAnswer()));
  await waitFor(() => expect(result.current.isReady).toBe(true));
  expect(read().filter((one) => one === "PerioChart")).toHaveLength(1);

  // Whatever a colleague changes in the chart: it stays open.
  const Type = "system.changes_unknown";
  await act(async () => takeChange(memory, { EventNum: 9, Type, ServerDateTime: "2026-12-31T18:00:00Z" }));
  await waitFor(() => expect(read().filter((one) => one === "PerioChart")).toHaveLength(2));
  expect(openings()).toHaveLength(1);

  // To come back later is to open it again.
  unmount();
  const again = renderHook(() => usePerio(912), { wrapper });
  await waitFor(() => expect(again.result.current.isReady).toBe(true));
  expect(openings()).toHaveLength(2);
  expect(openings().at(-1)?.headers.get("Openpms-Background")).toBeNull();
});

test("when it is refused nothing else of the patient is read, and Retry asks for the chart", async () => {
  const no = () => problem(403, "patient_archived");
  known.instead.push(["GET", "/chartmodules/912", no], ["GET", "/chartmodules/912", no]);
  const { result } = renderHook(() => usePerio(912), { wrapper });
  await waitFor(() => expect(result.current.error).toMatchObject({ code: "patient_archived" }));
  expect(result.current.isReady).toBe(false);
  await act(async () => result.current.retry());
  await waitFor(() => expect(openings()).toHaveLength(2));
  expect(read()).toEqual(["chartmodules", "chartmodules"]);
  await act(async () => result.current.retry());
  await waitFor(() => expect(result.current.isReady).toBe(true));
  expect(result.current.error).toBeNull();
});

const wholeChart = { Path: { PatNum: 912 }, Query: { Parts: ["ProgressNotes" as const, "ToothChart" as const] } };
const Chart = () => <p>{useApi("getChartModule", wholeChart, { opens: 912 }).data ? "Chart" : ""}</p>;
const states: boolean[] = [];
function Here({ PatNum }: { PatNum: number }) {
  const { isOpen } = useOpening(PatNum);
  states.push(isOpen);
  return <p>{isOpen ? `Open ${PatNum}` : ""}</p>;
}
const Late = lazy(async () => {
  await new Promise((resolve) => setTimeout(resolve, 20));
  return { default: Here };
});

test("who comes from the patient's Chart has it open already, also while this page is still on its way", async () => {
  const page = (inside: ReactNode) => wrapper({ children: <Suspense fallback="Loading">{inside}</Suspense> });
  const { rerender } = render(page(<Chart key="chart" />));
  await screen.findByText("Chart");
  rerender(page(<Late key="here" PatNum={912} />));
  await screen.findByText("Open 912");
  expect(states[0]).toBe(true);
  expect(openings()).toHaveLength(1);

  // Another patient's chart isn't open with it.
  known.instead.push(["GET", "/chartmodules/913", chartAnswer]);
  rerender(page(<Late key="other" PatNum={913} />));
  await screen.findByText("Open 913");
  expect(openings().map(({ address }) => address.slice(0, 27))).toEqual([
    "/api/v1/chartmodules/912?Pa",
    "/api/v1/chartmodules/913?Pa",
  ]);
});

test("Medical opens it the same way", () => {
  const [own, other] = ["perio", "medical"].map((name) => readFileSync(`src/modules/${name}/opening.ts`, "utf8"));
  expect(other?.replace("Perio has", "Medical has")).toBe(own);
});
