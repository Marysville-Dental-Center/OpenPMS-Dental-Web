// SPDX-License-Identifier: AGPL-3.0-or-later
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { AskProvider } from "../../ui/Dialog";
import { expectNoAxeFaults } from "../../ui/testing";
import { newMemory } from "../data";
import type { ListRows } from "../lists";
import { SidePanelProvider } from "../panel";
import { PatientProvider } from "../patient";
import { kindOf } from "./changes";
import { PatientFields } from "./PatientFields";

type Def = ListRows["PatFieldDefs"];
const def = (PatFieldDefNum: number, FieldName: string, FieldType: Def["FieldType"]) =>
  ({ PatFieldDefNum, FieldName, FieldType, ItemOrder: PatFieldDefNum, IsHidden: false }) as Def;
const defs = [def(1, "Parking", "Text"), def(2, "Financing", "CareCreditStatus"), def(3, "Call on", "PickList")];
const items = ["Friday", "Monday"].map((Name, ItemOrder) => ({
  PatFieldPickItemNum: ItemOrder + 1,
  PatFieldDefNum: 3,
  Name,
  ItemOrder,
  IsHidden: false,
})) as ListRows["PatFieldPickItems"][];
const stored = [
  { PatFieldNum: 7, FieldName: "Parking", FieldValue: "Yard" },
  { PatFieldNum: 8, FieldName: "Financing", FieldValue: "Pre-approved" },
];

let onServer = "Yard";
/** The page's own read, which the live changes renew: the value with its version. */
let live: { value: string | null; etag: string } | null = null;
let renew: (now: NonNullable<typeof live>) => void = () => {};
const asked: { name: string; body: unknown; match: string | null }[] = [];
const onOld = vi.fn();
beforeEach(() => {
  onServer = "Yard";
  live = null;
  asked.length = 0;
  onOld.mockClear();
  vi.stubGlobal("fetch", async (address: string, { method, body, headers }: RequestInit) => {
    asked.push({
      name: `${method} ${address}`,
      body: typeof body === "string" ? JSON.parse(body) : undefined,
      match: (headers as Headers).get("If-Match"),
    });
    // As the real server does: the version has to be the one that is stored.
    const match = (headers as Headers).get("If-Match");
    if (live && match && match !== live.etag)
      return Response.json(
        { code: "changed_elsewhere", title: "Changed by someone else", status: 412 },
        { status: 412 },
      );
    return Response.json({ PatFieldNum: 7, FieldName: "Parking", FieldValue: onServer }, { headers: { ETag: '"5"' } });
  });
});
afterEach(() => void vi.unstubAllGlobals());

function Fields() {
  const [now, setNow] = useState(live);
  renew = (next) => {
    live = next;
    setNow(next);
  };
  const all = now
    ? stored.flatMap((one) =>
        one.PatFieldNum !== 7 ? one : now.value === null ? [] : { ...one, FieldValue: now.value },
      )
    : stored;
  return (
    <PatientFields
      PatNum={912}
      stored={all}
      items={items}
      screens={[]}
      onOld={onOld}
      {...(now && { etagOf: () => now.etag })}
      rows={defs.map((one) => ({
        key: String(one.PatFieldDefNum),
        name: one.FieldName ?? "",
        def: one,
        shown: all.find((each) => each.FieldName === one.FieldName)?.FieldValue ?? "",
      }))}
    />
  );
}

async function show() {
  const route = createRootRoute({
    component: () => (
      <AskProvider>
        <SidePanelProvider>
          <PatientProvider>
            <Fields />
          </PatientProvider>
        </SidePanelProvider>
      </AskProvider>
    ),
  });
  const router = createRouter({ routeTree: route, history: createMemoryHistory({ initialEntries: ["/"] }) });
  await act(async () => {
    render(
      <QueryClientProvider client={newMemory()}>
        <RouterProvider router={router as never} />
      </QueryClientProvider>,
    );
  });
  await screen.findByText("Parking");
}
async function type(text: string) {
  fireEvent.click(screen.getByRole("button", { name: /^Change Parking/ }));
  const box = screen.getByRole("textbox", { name: "Parking" });
  fireEvent.change(box, { target: { value: text } });
  fireEvent.keyDown(box, { key: "Enter" });
}
const saves = () => asked.filter(({ name }) => !name.startsWith("GET"));

test("what a financing company tells is only read, as in the Windows app", async () => {
  await show();
  expect(screen.getByText("Pre-approved")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Financing/ })).toBeNull();
  for (const type of ["CareCreditStatus", "CareCreditPreApprovalAmt", "CareCreditAvailableCredit"] as const)
    expect(kindOf({ FieldType: type })).toBeNull();
  expect(kindOf({ FieldType: "Currency" })).toBe("Currency");
  await expectNoAxeFaults();
});

test("a page without the version looks it up, and saves with it", async () => {
  await show();
  await type("Street");
  await waitFor(() => expect(saves()).toHaveLength(1));
  expect(saves()[0]).toEqual({ name: "PUT /api/v1/patfields/7", body: { FieldValue: "Street" }, match: '"5"' });
  expect(await screen.findByRole("button", { name: /^Change Parking/ })).toBeTruthy();
});

test("a colleague's value isn't written over, and what was typed stays", async () => {
  await show();
  onServer = "Blue garage";
  await type("Street");
  expect(await screen.findByText(/Someone else changed this just now/)).toBeTruthy();
  expect(saves()).toHaveLength(0);
  expect(onOld).toHaveBeenCalledTimes(1);
  expect((screen.getByRole("textbox", { name: "Parking" }) as HTMLInputElement).value).toBe("Street");
});

test("a pick list makes a field that the patient didn't have", async () => {
  await show();
  fireEvent.click(screen.getByRole("button", { name: /^Change Call on/ }));
  const list = screen.getByRole("combobox", { name: "Call on" });
  await expectNoAxeFaults();
  const monday = within(list).getByRole<HTMLOptionElement>("option", { name: "Monday" });
  fireEvent.change(list, { target: { value: monday.value } });
  fireEvent.keyDown(list, { key: "Enter" });
  await waitFor(() =>
    expect(saves()[0]).toMatchObject({
      name: "POST /api/v1/patfields",
      body: { PatNum: 912, FieldName: "Call on", FieldValue: "Monday" },
    }),
  );
});

// ---- A colleague is faster, and the page knows it at once ---------------------------------------------------------------------------------

const box = () => screen.getByRole("textbox", { name: "Parking" }) as HTMLInputElement;
const begin = async (value: string | null) => {
  live = { value, etag: '"1"' };
  await show();
  fireEvent.click(screen.getByRole("button", { name: /^Change Parking/ }));
};
const settled = () => act(async () => void (await new Promise((done) => setTimeout(done, 30))));
const enter = () => fireEvent.keyDown(box(), { key: "Enter" });

test("what a colleague saves while one types isn't written over: the save goes with the version one began with", async () => {
  await begin("Yard");
  fireEvent.change(box(), { target: { value: "Mine" } });
  act(() => renew({ value: "Second", etag: '"2"' }));
  // It is said before anything is saved, and what one typed stays.
  expect(screen.getByRole("status").textContent).toBe("Someone else changed this just now.");
  expect(screen.getByText("Stored now: Second")).toBeTruthy();
  expect(box().value).toBe("Mine");
  await expectNoAxeFaults();
  enter();
  await screen.findByText(/Changed by someone else|changed/i, { selector: "[role=alert], [role=alert] *, p" });
  await waitFor(() => expect(saves().map(({ match }) => match)).toEqual(['"1"']));
  await waitFor(() => expect(onOld).toHaveBeenCalledTimes(1));
  expect(box().value).toBe("Mine");
  // Theirs was seen. Who saves once more puts one's own in its place.
  await settled();
  enter();
  await waitFor(() => expect(saves().at(-1)).toMatchObject({ body: { FieldValue: "Mine" }, match: '"2"' }));
  await waitFor(() => expect(screen.queryByRole("textbox", { name: "Parking" })).toBeNull());
});

test("a field that a colleague has entered meanwhile isn't entered a second time", async () => {
  await begin(null);
  fireEvent.change(box(), { target: { value: "Mine" } });
  act(() => renew({ value: "Second", etag: '"2"' }));
  enter();
  await settled();
  expect(saves()).toEqual([]);
  expect(screen.getByText("Stored now: Second")).toBeTruthy();
  enter();
  await waitFor(() => expect(saves()).toHaveLength(1));
  expect(saves()[0]).toMatchObject({ name: "PUT /api/v1/patfields/7", match: '"2"' });
});

test("who began and leaves it as it was saves nothing, whatever a colleague did", async () => {
  await begin("Yard");
  act(() => renew({ value: "Second", etag: '"2"' }));
  enter();
  await waitFor(() => expect(screen.queryByRole("textbox", { name: "Parking" })).toBeNull());
  expect(saves()).toEqual([]);
  expect(screen.getByRole("button", { name: /^Change Parking/ }).textContent).toContain("Second");
});
