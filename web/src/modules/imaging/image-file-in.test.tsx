// SPDX-License-Identifier: AGPL-3.0-or-later
// The button of another module with which one file goes among a patient's images.
import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { PracticeTime } from "../../app/clock";
import { newMemory } from "../../app/data";
import { NoticeProvider } from "../../app/notice";
import { AskProvider } from "../../ui/Dialog";
import { expectNoAxeFaults } from "../../ui/testing";
import ImageFileIn from "./inside/image-file-in";

let sent: { to: string; body: Record<string, unknown> }[];
/** In place of the next answers from an address. */
let instead: Map<string, { status: number; code: string }[]>;
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const to = (address: string) => sent.filter((one) => one.to === address).map(({ body }) => body);

beforeEach(() => {
  sent = [];
  instead = new Map();
  vi.stubGlobal("fetch", async (address: string, { method = "GET", body }: RequestInit = {}) => {
    const path = new URL(address, "http://localhost").pathname.replace("/api/v1", "");
    if (path === "/capabilities") return json(200, { TimeZone: "America/Los_Angeles" });
    if (path === "/documents/Store") return json(200, { AcceptsFiles: true, IsAvailable: true, MaxFileBytes: 1000 });
    if (method !== "POST") return json(404, { type: "", title: "Not there", status: 404, code: "not_found" });
    const given = body instanceof FormData ? await (body.get("Document") as Blob).text() : String(body);
    sent.push({ to: path, body: JSON.parse(given) });
    const other = instead.get(path)?.shift();
    if (other) return json(other.status, { type: "", title: "Refused", ...other });
    if (path === "/documents/Files") return json(200, { PatNum: 912, FileName: "TA1.pdf", Sha256: "x" });
    return json(200, { DocNum: 8102 });
  });
});

const onThere = vi.fn();
function start() {
  onThere.mockClear();
  render(
    <QueryClientProvider client={newMemory()}>
      <PracticeTime>
        <NoticeProvider>
          <AskProvider>
            <ImageFileIn PatNum={912} category={7801} origin="TaskAttachment" TaskNum={502} onThere={onThere} />
          </AskProvider>
        </NoticeProvider>
      </PracticeTime>
    </QueryClientProvider>,
  );
}
const give = async (file: File) =>
  fireEvent.change(await screen.findByLabelText("File to import"), { target: { files: [file] } });
const letter = () => new File(["%PDF-1.4 made up"], "Letter.pdf", { type: "application/pdf" });

test("the file goes into the category, as what it is for, and the page gets its number", async () => {
  start();
  await give(letter());
  await waitFor(() => expect(onThere).toHaveBeenCalledWith({ DocNum: 8102, name: "Letter.pdf" }));
  const same = { PatNum: 912, Origin: "TaskAttachment", TaskNum: 502 };
  expect(to("/documents/Files")).toEqual([expect.objectContaining({ ...same, Extension: ".pdf" })]);
  expect(to("/documents")).toEqual([
    expect.objectContaining({ ...same, DocCategory: 7801, FileName: "TA1.pdf", ImgType: "Document" }),
  ]);
  await expectNoAxeFaults();
});

test("one that is too large isn't sent; one that is refused goes again as the same", async () => {
  start();
  await give(new File(["x".repeat(2000)], "Long.pdf"));
  await screen.findByText(/^Too large/);
  expect(sent).toEqual([]);
  instead.set("/documents/Files", [{ status: 503, code: "store_unavailable" }]);
  await give(letter());
  fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
  await waitFor(() => expect(onThere).toHaveBeenCalledOnce());
  const [first, second] = to("/documents/Files");
  expect(second?.FileKey).toBe(first?.FileKey);
});
