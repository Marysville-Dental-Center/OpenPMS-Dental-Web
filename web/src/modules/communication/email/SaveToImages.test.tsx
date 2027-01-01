// SPDX-License-Identifier: AGPL-3.0-or-later
// What the part of Imaging gets, and when. What it does with it has its tests there (image-bring.test.tsx).
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { newMemory } from "../../../app/data";
import type { InsideInputs } from "../../../app/Inside";
import { NoticeProvider } from "../../../app/notice";
import { SidePanelProvider } from "../../../app/panel";
import { PatientProvider } from "../../../app/patient";
import { AskProvider } from "../../../ui/Dialog";
import { expectNoAxeFaults } from "../../../ui/testing";
import { SaveToImages } from "./SaveToImages";

type Given = InsideInputs["image-bring"] & { id: string };
let given: Given | null;
vi.mock("../../../app/Inside", () => ({
  Inside: (inputs: Given) => {
    given = inputs;
    return <p>The part of Imaging</p>;
  },
}));

let granted: string[];
let asked: string[];
/** Attachments that can't be read. */
let broken: number[];
const ines = { PatNum: 912, LName: "Demo", FName: "Ines", Birthdate: "1979-03-14", PatStatus: "Patient" };
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
beforeEach(() => {
  given = null;
  granted = ["ImageCreate"];
  asked = [];
  broken = [];
  vi.stubGlobal("fetch", async (address: string, { method = "GET" }: RequestInit = {}) => {
    const path = new URL(address, "http://localhost").pathname.replace("/api/v1", "");
    asked.push(`${method} ${path}`);
    if (path === "/auth/me") return json(200, { Permissions: granted.map((PermType) => ({ PermType })) });
    if (path === "/patients/Search") return json(200, { Items: [ines], HasMore: false });
    const file = /^\/emailattaches\/(\d+)\/File$/.exec(path);
    if (file && !broken.includes(Number(file[1])))
      return new Response(`content ${file[1]}`, { headers: { "Content-Type": "application/octet-stream" } });
    return json(404, { type: "about:blank", title: "Not there", status: 404, code: "not_found" });
  });
  return () => vi.unstubAllGlobals();
});

const attaches = [
  { EmailAttachNum: 71, DisplayedFileName: "photo1.jpg" },
  { EmailAttachNum: 72, DisplayedFileName: "<b>x</b>.exe" },
];
const date = "2026-12-31T17:42:00-08:00";
const onFile = vi.fn(async (_: number) => true);
beforeEach(() => void onFile.mockClear());
function start(PatNum: number | null) {
  const root = createRootRoute({
    component: () => (
      <NoticeProvider>
        <AskProvider>
          <SidePanelProvider>
            <PatientProvider>
              <SaveToImages attaches={attaches} date={date} PatNum={PatNum} onFile={onFile} />
            </PatientProvider>
          </SidePanelProvider>
        </AskProvider>
      </NoticeProvider>
    ),
    notFoundComponent: () => null,
  });
  const router = createRouter({ routeTree: root, history: createMemoryHistory({ initialEntries: ["/"] }) });
  render(
    <QueryClientProvider client={newMemory()}>
      <RouterProvider router={router as never} />
    </QueryClientProvider>,
  );
}
const isOff = (name: string) => screen.getByRole("button", { name }).getAttribute("aria-disabled") === "true";
const press = async (name: string) => {
  await screen.findByRole("button", { name });
  // A button that says why it can't be pressed is another element.
  await waitFor(() => expect(isOff(name)).toBe(false));
  await act(async () => void fireEvent.click(screen.getByRole("button", { name })));
};
const files = () => asked.filter((one) => one.startsWith("GET /emailattaches"));

test("nothing is read until somebody asks; then all files go to the patient of the message, with its time", async () => {
  start(912);
  await screen.findByRole("button", { name: "Save to Images" });
  expect(files()).toEqual([]);
  await press("Save to Images");
  await screen.findByText("The part of Imaging");
  expect(given).toMatchObject({ id: "image-bring", PatNum: 912 });
  expect(given?.files.map(({ name, date }) => [name, date])).toEqual([
    ["photo1.jpg", date],
    ["<b>x</b>.exe", date],
  ]);
  expect(await given?.files[1]?.file.text()).toBe("content 72");
  expect(onFile).not.toHaveBeenCalled();
  const [one] = given?.files ?? [];
  await act(async () => given?.onDone(one ? [{ ...one, DocNum: 5 }] : []));
  expect(screen.getByText("Saved to Images: 1")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Save to Images" })).toBeTruthy();
});

const choose = async () => {
  await press("Save to Images");
  expect(isOff("Continue")).toBe(true);
  await act(async () => void fireEvent.click(screen.getByRole("combobox", { name: "Patient" })));
  fireEvent.change(screen.getByRole("combobox", { name: "Search Patient" }), { target: { value: "Demo" } });
  const option = await screen.findByRole("option", { name: /Demo, Ines/ });
  await act(async () => void fireEvent.click(option));
};

test("one of nobody asks for the patient, and is filed there too unless one unticks it", async () => {
  start(null);
  await choose();
  await expectNoAxeFaults();
  await press("Continue");
  expect(onFile).toHaveBeenCalledWith(912);
  await screen.findByText("The part of Imaging");
  expect(given?.PatNum).toBe(912);

  await act(async () => given?.onCancel());
  onFile.mockClear();
  await choose();
  fireEvent.click(screen.getByRole("checkbox", { name: "File the e-mail under this patient too" }));
  await press("Continue");
  await screen.findByText("The part of Imaging");
  expect(onFile).not.toHaveBeenCalled();
});

test("when it can't be filed, no file goes on", async () => {
  onFile.mockResolvedValueOnce(false);
  start(null);
  await choose();
  await press("Continue");
  expect(screen.queryByText("The part of Imaging")).toBeNull();
  expect(files()).toEqual([]);
});

test("one attachment that can't be read stops all of them, until one tries again", async () => {
  broken = [72];
  start(912);
  await press("Save to Images");
  await screen.findByText(/^Nothing was saved\./);
  expect(given).toBeNull();
  broken = [];
  await press("Retry");
  await screen.findByText("The part of Imaging");
  expect(given?.files).toHaveLength(2);
});

test("it needs the right to create images", async () => {
  granted = [];
  start(912);
  await screen.findByRole("button", { name: "Save to Images" });
  await waitFor(() => expect(isOff("Save to Images")).toBe(true));
});
