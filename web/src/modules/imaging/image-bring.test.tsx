// SPDX-License-Identifier: AGPL-3.0-or-later
// As a page of another module has it within itself: the files of an e-mail go among a patient's images.
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { StrictMode } from "react";
import { beforeEach, expect, test, vi } from "vitest";
import { PracticeTime } from "../../app/clock";
import { newMemory } from "../../app/data";
import { Inside } from "../../app/Inside";
import { NoticeProvider } from "../../app/notice";
import { SidePanelProvider } from "../../app/panel";
import { AskProvider } from "../../ui/Dialog";
import { expectNoAxeFaults } from "../../ui/testing";
import type { ImageBringProps } from "./inside/image-bring";
import "./inside/image-bring";
import { endingByContent, isHarmful } from "./incoming";
import { withImageLists } from "./made-up/images.mjs";

const patients = [
  { PatNum: 912, LName: "Sample", FName: "P912", Birthdate: "1985-03-12", PatStatus: "Patient" },
  { PatNum: 913, LName: "Sample", FName: "P913", Birthdate: "1990-07-04", PatStatus: "Patient" },
];
let permissions: { PermType: string }[];
/** What was sent, by its address. */
let sent: { to: string; body: Record<string, unknown> }[];
/** What comes in place of the next answers from an address. */
let instead: Map<string, { status: number; code: string }[]>;
/** Until somebody lets it go. */
let held: Promise<void> | null;
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const to = (address: string) => sent.filter((one) => one.to === address).map(({ body }) => body);

beforeEach(() => {
  permissions = [{ PermType: "ImageCreate" }];
  sent = [];
  instead = new Map();
  held = null;
  let count = 0;
  vi.stubGlobal("fetch", async (address: string, { method = "GET", body }: RequestInit = {}) => {
    const url = new URL(address, "http://localhost");
    const path = url.pathname.replace("/api/v1", "");
    if (path === "/capabilities") return json(200, { TimeZone: "America/Los_Angeles" });
    if (path === "/auth/me") return json(200, { Permissions: permissions });
    if (path === "/patients/Search") return json(200, { Items: patients, HasMore: false });
    if (path === "/referencedata") {
      const names = url.searchParams.get("Lists")?.split(",") ?? [];
      return json(200, withImageLists({ Items: names.map((Name) => ({ Name, Version: "1", Rows: [] })) }));
    }
    if (path === "/documents/Store") return json(200, { Kind: "Folder", AcceptsFiles: true, IsAvailable: true });
    if (method !== "POST")
      return json(404, { type: "about:blank", title: "Not there", status: 404, code: "not_found" });
    const given = JSON.parse(
      body instanceof FormData ? await (body.get("Document") as Blob).text() : String(body ?? "{}"),
    );
    sent.push({ to: path, body: given });
    await held;
    const other = instead.get(path)?.shift();
    if (other) return json(other.status, { type: "about:blank", title: "No", ...other });
    if (path === "/documents/Files") return json(200, { ...given, FileName: `Invented${given.Extension}`, Size: 1 });
    if (path === "/documents") return json(201, { ...given, DocNum: 912900 + count++ });
    return json(200, {});
  });
  return () => vi.unstubAllGlobals();
});

const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 0]);
const fileOf = (name: string, content: string | Uint8Array<ArrayBuffer>, date = "2026-05-01T20:30:00-07:00") => ({
  file: new File([content], name),
  name,
  date,
});
const letter = fileOf("Referral letter.pdf", "%PDF-1.7 made up");
const photo = fileOf("Smile.png", jpeg);

const onDone = vi.fn();
const onCancel = vi.fn();
beforeEach(() => {
  onDone.mockClear();
  onCancel.mockClear();
});
/** As a page does, it takes the part away when it is done. */
function start(files: ImageBringProps["files"], PatNum = 912) {
  const memory = newMemory();
  const page = (inputs: ImageBringProps | null) => {
    const root = createRootRoute({
      component: () => (
        <NoticeProvider>
          <AskProvider>
            <SidePanelProvider>{inputs && <Inside id="image-bring" {...inputs} />}</SidePanelProvider>
          </AskProvider>
        </NoticeProvider>
      ),
      notFoundComponent: () => null,
    });
    const router = createRouter({ routeTree: root, history: createMemoryHistory({ initialEntries: ["/"] }) });
    return (
      <StrictMode>
        <QueryClientProvider client={memory}>
          <PracticeTime>
            <RouterProvider router={router as never} />
          </PracticeTime>
        </QueryClientProvider>
      </StrictMode>
    );
  };
  return render(page({ PatNum, files, onDone, onCancel }));
}
const button = (name: string | RegExp) => screen.findByRole("button", { name }, { timeout: 15_000 });
const press = async (name: string | RegExp) => fireEvent.click(await button(name));
const lines = () => screen.getAllByRole("listitem").map((one) => one.textContent ?? "");
const ready = (name: string) =>
  waitFor(async () => expect((await button(name)).getAttribute("aria-disabled")).not.toBe("true"));

test("each file goes by itself with its date and description, and the page learns their numbers", async () => {
  start([letter, photo, fileOf("Signature.gif", "GIF89a made up")]);
  await ready("Import 3 files");
  expect(screen.getByText("For Sample, P912, born 03/12/1985.")).toBeTruthy();
  // The practice's usual category.
  const category = screen.getByRole("combobox", { name: "Category" }).textContent;
  await expectNoAxeFaults();

  const ofPhoto = within(screen.getByRole("group", { name: "Smile.png" }));
  expect((ofPhoto.getByLabelText(/Date/) as HTMLInputElement).value).toBe("05/01/2026");
  expect((ofPhoto.getByLabelText("Description") as HTMLInputElement).value).toBe("Smile");
  fireEvent.change(ofPhoto.getByLabelText(/Date/), { target: { value: "13/45" } });
  expect((await button("Import 3 files")).getAttribute("aria-disabled")).toBe("true");
  fireEvent.change(ofPhoto.getByLabelText(/Date/), { target: { value: "04/30/2026" } });
  fireEvent.change(ofPhoto.getByLabelText("Description"), { target: { value: "Before whitening" } });
  fireEvent.click(screen.getByRole("checkbox", { name: "Signature.gif" }));
  await press("Import 2 files");
  await screen.findByText("2 of 3 files are there");

  const records = to("/documents");
  expect(records).toHaveLength(2);
  expect(records[0]).toMatchObject({
    PatNum: 912,
    ImgType: "Document",
    Description: "Referral letter",
    DateCreated: "2026-05-01T20:30:00-07:00",
  });
  // Its first bytes say what it is, not its name.
  expect(to("/documents/Files").map(({ Extension }) => Extension)).toEqual([".pdf", ".jpg"]);
  expect(records[1]).toMatchObject({
    ImgType: "Photo",
    Description: "Before whitening",
    DateCreated: "2026-04-30T20:30:00-07:00",
  });
  expect(records[0]?.DocCategory).toBe(records[1]?.DocCategory);
  expect(category).toBeTruthy();
  expect(screen.getByRole("link", { name: "Open the image: Smile.png" }).getAttribute("href")).toBe("/images/912901");
  await expectNoAxeFaults();
  // The one that stayed out can still go.
  await button("Import");
  await press("Done");
  expect(onDone).toHaveBeenCalledWith([
    { ...letter, DocNum: 912900 },
    { ...photo, DocNum: 912901 },
  ]);
  expect(onCancel).not.toHaveBeenCalled();
});

test("one that failed goes again with the same key, and one that nobody knows of never does", async () => {
  instead.set("/documents/Files", [{ status: 503, code: "store_unavailable" }]);
  instead.set("/documents", [{ status: 504, code: "save_in_doubt" }]);
  start([letter, photo]);
  await ready("Import 2 files");
  await press("Import 2 files");
  await screen.findByText(/^Nobody knows whether it is there\./);
  expect(screen.queryByRole("button", { name: "Try again: Smile.png" })).toBeNull();
  await press("Try again: Referral letter.pdf");
  await screen.findByRole("link", { name: "Open the image: Referral letter.pdf" });
  const keys = to("/documents/Files").map(({ FileKey }) => FileKey);
  expect(keys[2]).toBe(keys[0]);
  expect(to("/documents")).toHaveLength(2);
  await press("Done");
  expect(onDone).toHaveBeenCalledWith([{ ...letter, DocNum: 912900 }]);
});

test("without the permission it says so, and who closes it without anything hears that too", async () => {
  permissions = [];
  start([letter]);
  await screen.findByText(/Image Create/);
  await press("Import 1 file");
  expect(sent).toEqual([]);
  await press("Cancel");
  expect(onCancel).toHaveBeenCalledTimes(1);
  expect(onDone).not.toHaveBeenCalled();
});

test("who leaves while files are on their way is asked, and nothing more is sent after that", async () => {
  let letGo = () => {};
  held = new Promise((done) => {
    letGo = done;
  });
  const { unmount } = start([letter, photo]);
  await ready("Import 2 files");
  await press("Import 2 files");
  await waitFor(() => expect(to("/documents/Files")).toHaveLength(1));
  await press("Cancel");
  await press("Stay");
  expect(onCancel).not.toHaveBeenCalled();
  await press("Cancel");
  await press("Stop importing");
  await waitFor(() => expect(onCancel).toHaveBeenCalledTimes(1));
  unmount();
  letGo();
  await waitFor(() => expect(to("/documents")).toHaveLength(1));
  await new Promise((done) => setTimeout(done, 50));
  expect(to("/documents/Files")).toHaveLength(1);
});

test("what isn't what its name says can't go, nor the same one twice, nor an empty one", async () => {
  start([fileOf("Scan.pdf", "made up"), letter, fileOf("Again.pdf", "%PDF-1.7 made up"), fileOf("None.pdf", "")]);
  await ready("Import 1 file");
  expect(lines()[0]).toMatch(/It isn't a \.pdf file, though its name says so\./);
  expect(lines()[2]).toMatch(/The same file as "Referral letter\.pdf"\. It goes in once\./);
  expect(lines()[3]).toMatch(/This file is empty\./);
  expect(screen.getAllByRole("checkbox")).toHaveLength(1);
});

test("only pictures and PDFs begin ticked, and programs, scripts and web pages never go", async () => {
  start([
    letter,
    fileOf("Notes.docx", "PK made up"),
    fileOf("Invoice.pdf.exe", "made up"),
    fileOf("Photo.jpg", "MZ made up"),
    fileOf("Page.pdf", "\n<!DOCTYPE html><p>made up"),
  ]);
  await ready("Import 1 file");
  const ticks = screen.getAllByRole("checkbox") as HTMLInputElement[];
  expect(ticks.map(({ checked }) => checked)).toEqual([true, false]);
  expect(lines()[1]).toMatch(/neither a picture nor a PDF/);
  for (const at of [2, 3, 4])
    expect(lines()[at]).toMatch(/Programs, scripts and web pages can't be imported from here\./);
  fireEvent.click(ticks[1] as HTMLElement);
  await press("Import 2 files");
  await screen.findByText("2 of 5 files are there");
  expect(to("/documents/Files").map(({ Extension }) => Extension)).toEqual([".pdf", ".docx"]);
});

test("what could do harm is known by its name and by its first bytes", () => {
  const bytes = (text: string) => Uint8Array.from(text, (one) => one.charCodeAt(0));
  const plain = bytes("made up");
  for (const end of "exe dll msi bat cmd ps1 js vbs hta lnk html svg iso docm url jar".split(" "))
    expect(isHarmful(`a.${end.toUpperCase()}`, plain), end).toBe(true);
  for (const name of ["a.exe.", "a.bat ", "a.pdf.scr"]) expect(isHarmful(name, plain), name).toBe(true);
  for (const name of ["a.pdf", "exe", "a.docx", "a.txt", "a.zip", "a.eps", "a"])
    expect(isHarmful(name, plain), name).toBe(false);
  for (const text of [
    "MZ",
    "#!/bin/sh",
    "\xef\xbb\xbf <svg>",
    "<?xml version='1.0'?>\n<svg/>",
    "\xff\xfe<\0h\0t\0m\0l\0>\0",
    "<!-- a --><html>",
  ])
    expect(isHarmful("a.pdf", bytes(text)), text).toBe(true);
  for (const text of ["%PDF-1.7", "<?xml version='1.0'?><Letter/>", "A <html> in a text"])
    expect(isHarmful("a.xml", bytes(text)), text).toBe(false);
});

test("the ending fits the first bytes", () => {
  const bytes = (text: string) => new TextEncoder().encode(text);
  expect(endingByContent(".JPEG", jpeg)).toBe(".JPEG");
  expect(endingByContent(".dat", jpeg)).toBe(".jpg");
  expect(endingByContent("", bytes("%PDF-1.4"))).toBe(".pdf");
  expect(endingByContent(".pdf", bytes("\r\n%PDF-1.4"))).toBe(".pdf");
  expect(endingByContent(".txt", bytes("How a %PDF- begins"))).toBe(".txt");
  expect(endingByContent(".txt", bytes("BMW"))).toBe(".txt");
  expect(endingByContent("", bytes(`${"\0".repeat(128)}DICM`))).toBe(".dcm");
  expect(endingByContent(".docx", bytes("PK"))).toBe(".docx");
  expect(endingByContent("", bytes("only text"))).toBe(".txt");
  expect(endingByContent(".jpg", bytes("<html>"))).toBeNull();
  // Older X-rays have no mark at their beginning.
  expect(endingByContent(".dcm", bytes("made up"))).toBe(".dcm");
});
