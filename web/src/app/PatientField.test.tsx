// SPDX-License-Identifier: AGPL-3.0-or-later
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { AskProvider } from "../ui/Dialog";
import { expectNoAxeFaults } from "../ui/testing";
import { newMemory } from "./data";
import { PatientField } from "./PatientField";
import { SidePanelProvider } from "./panel";
import { PatientProvider, usePatient } from "./patient";

const person = (PatNum: number, FName: string, LName: string, more = {}) => ({
  PatNum,
  FName,
  LName,
  Birthdate: "1979-03-14",
  WirelessPhone: "(503)555-0142",
  HmPhone: "",
  PatStatus: "Patient",
  MayOpen: true,
  ...more,
});
const people = [
  person(912, "Ines", "Demo"),
  person(911, "Jon", "Demo"),
  person(287, "Ines", "Sample", { MayOpen: false }),
  person(440, "Carla", "Model"),
];
const asked: { PatNums?: number[]; [name: string]: unknown }[] = [];
/** While it is set, a search waits for it. */
let held: Promise<void> | null = null;
beforeEach(() => {
  asked.length = 0;
  held = null;
  vi.stubGlobal("fetch", async (_: string, { body = "{}" }: { body?: string }) => {
    const wanted = JSON.parse(body);
    asked.push(wanted);
    if (!wanted.PatNums) await held;
    const text = JSON.stringify(wanted).toLowerCase();
    const Items = people.filter((one) =>
      wanted.PatNums
        ? wanted.PatNums.includes(one.PatNum)
        : [one.LName, one.FName].some((name) => text.includes(name.toLowerCase())),
    );
    return new Response(JSON.stringify({ Items, HasMore: false }), { headers: { "Content-Type": "application/json" } });
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const change = vi.fn();
beforeEach(() => void change.mockClear());
let selected: ReturnType<typeof usePatient>;
function Form({ first }: { first: number | null }) {
  const [value, setValue] = useState(first);
  selected = usePatient();
  return (
    <PatientField
      label="Responsible Party"
      value={value}
      canBeNone
      onChange={(next, row) => {
        change(next, row?.LName ?? null);
        setValue(next);
      }}
    />
  );
}
async function start(first: number | null = null) {
  const root = createRootRoute({
    component: () => (
      <AskProvider>
        <SidePanelProvider>
          <PatientProvider>
            <Form first={first} />
          </PatientProvider>
        </SidePanelProvider>
      </AskProvider>
    ),
    notFoundComponent: () => null,
  });
  const router = createRouter({
    routeTree: root,
    history: createMemoryHistory({ initialEntries: ["/patients/912/family"] }),
  });
  render(
    <QueryClientProvider client={newMemory()}>
      <RouterProvider router={router as never} />
    </QueryClientProvider>,
  );
  await screen.findByRole("combobox", { name: "Responsible Party" });
}
const field = () => screen.getByRole("combobox", { name: "Responsible Party" });
const type = (value: string) =>
  fireEvent.change(screen.getByRole("combobox", { name: "Search Responsible Party" }), { target: { value } });
const key = (name: string) => fireEvent.keyDown(document.activeElement ?? document.body, { key: name });
const names = () => screen.queryAllByRole("option").map((one) => one.textContent);

test("the recent ones first, then whoever is found; the page's own patient stays selected", async () => {
  await start();
  fireEvent.click(field());
  await waitFor(() => expect(names()).toEqual(["Demo, Ines03/14/1979 · (503)555-0142 · #912"]));
  expect(screen.getByText("Recent")).toBeTruthy();
  await expectNoAxeFaults();
  type("carla");
  await waitFor(() => expect(names()).toEqual(["Model, Carla03/14/1979 · (503)555-0142 · #440"]));
  expect(screen.getByText("1 found")).toBeTruthy();
  expect(screen.queryByText("Recent")).toBeNull();
  fireEvent.click(screen.getByRole("option"));
  expect(change).toHaveBeenLastCalledWith(440, "Model");
  expect(field().textContent).toBe("Model, Carla");
  expect(selected.PatNum).toBe(912);
  // The name is known: nobody asks for it again.
  expect(asked.some(({ PatNums }) => PatNums?.includes(440))).toBe(false);
  fireEvent.click(field());
  fireEvent.click(screen.getByRole("button", { name: "None" }));
  expect(change).toHaveBeenLastCalledWith(null, null);
});

test("Enter before the answer takes the only one who is found, and nobody when there are several", async () => {
  await start();
  for (const [typed, now] of [
    ["jon", "Demo, Jon"],
    ["demo", "Demo, Jon"],
  ] as const) {
    let answer = () => {};
    held = new Promise((done) => {
      answer = done;
    });
    fireEvent.click(field());
    type(typed);
    key("Enter");
    expect(screen.getByText("Searching")).toBeTruthy();
    await act(async () => answer());
    if (typed === "demo") await screen.findByText("2 found");
    await waitFor(() => expect(field().textContent).toBe(now));
    expect(screen.queryByRole("listbox") !== null).toBe(typed === "demo");
  }
  expect(change).toHaveBeenCalledOnce();
});

test("who is stored is named, and somebody of another clinic can't be taken", async () => {
  await start(911);
  await waitFor(() => expect(field().textContent).toBe("Demo, Jon"));
  fireEvent.click(field());
  type("sample");
  await waitFor(() => expect(names()).toHaveLength(1));
  key("Enter");
  expect(change).not.toHaveBeenCalled();
  expect(field().textContent).toBe("Demo, Jon");
  expect(screen.getByText(/not authorized for/)).toBeTruthy();
});
