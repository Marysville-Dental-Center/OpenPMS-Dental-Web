// SPDX-License-Identifier: AGPL-3.0-or-later
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
const asked: { name: string; body: unknown; match: string | null }[] = [];
const onOld = vi.fn();
beforeEach(() => {
  onServer = "Yard";
  asked.length = 0;
  onOld.mockClear();
  vi.stubGlobal("fetch", async (address: string, { method, body, headers }: RequestInit) => {
    asked.push({
      name: `${method} ${address}`,
      body: typeof body === "string" ? JSON.parse(body) : undefined,
      match: (headers as Headers).get("If-Match"),
    });
    return Response.json({ PatFieldNum: 7, FieldName: "Parking", FieldValue: onServer }, { headers: { ETag: '"5"' } });
  });
});
afterEach(() => void vi.unstubAllGlobals());

async function show() {
  const route = createRootRoute({
    component: () => (
      <AskProvider>
        <SidePanelProvider>
          <PatientProvider>
            <PatientFields
              PatNum={912}
              stored={stored}
              items={items}
              screens={[]}
              onOld={onOld}
              rows={defs.map((one) => ({
                key: String(one.PatFieldDefNum),
                name: one.FieldName ?? "",
                def: one,
                shown: stored.find((each) => each.FieldName === one.FieldName)?.FieldValue ?? "",
              }))}
            />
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
