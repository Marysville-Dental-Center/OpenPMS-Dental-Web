// SPDX-License-Identifier: AGPL-3.0-or-later
// The copy of a printed or e-mailed plan among the patient's images.
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { newMemory } from "../../app/data";
import { NoticeProvider } from "../../app/notice";
import { AskProvider } from "../../ui/Dialog";
import { useFiling } from "./filing";

let asked: { method: string; path: string; body: unknown }[];
let refusal: number | null;
beforeEach(() => {
  asked = [];
  refusal = null;
  vi.stubGlobal("fetch", async (address: string, { method = "GET", body }: RequestInit = {}) => {
    const path = address.replace("/api/v1", "");
    if (method === "GET") return new Response("{}", { headers: { "Content-Type": "application/json" } });
    asked.push({ method, path, body: typeof body === "string" ? JSON.parse(body) : body });
    const say = (status: number, answer: object) =>
      new Response(JSON.stringify(answer), { status, headers: { "Content-Type": "application/json" } });
    if (body instanceof FormData) return say(201, { PatNum: 912, FileName: "made.pdf", Sha256: "ab".repeat(32) });
    return refusal ? say(refusal, { type: "", title: "No", status: refusal, code: "no" }) : say(201, { DocNum: 8 });
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const filing = (categories: readonly number[]) =>
  renderHook(() => useFiling(912, categories), {
    wrapper: ({ children }) => (
      <QueryClientProvider client={newMemory()}>
        <AskProvider>
          <NoticeProvider>{children}</NoticeProvider>
        </AskProvider>
      </QueryClientProvider>
    ),
  }).result.current;
const paper = () => new Blob(["%PDF-1.4 made up"], { type: "application/pdf" });
const records = () => asked.filter(({ body }) => !(body instanceof FormData));

test("one copy for each category, and the same paper isn't filed twice", async () => {
  const file = filing([4, 9]);
  const one = paper();
  await file(one);
  await file(one);
  expect(asked).toHaveLength(4);
  const uploaded = asked[0]?.body as FormData;
  const about = JSON.parse(await (uploaded.get("Document") as Blob).text());
  expect(about).toMatchObject({ PatNum: 912, Extension: ".pdf", Label: "TPArchive", Origin: "TreatPlan" });
  expect(records().map(({ body }) => body)).toEqual(
    [4, 9].map((DocCategory) => ({
      PatNum: 912,
      DocCategory,
      FileName: "made.pdf",
      Sha256: "ab".repeat(32),
      ImgType: "Document",
      Description: "TPArchive{DocNum}",
      FillDocNum: true,
      Origin: "TreatPlan",
    })),
  );
});

test("without a category for treatment plans nothing is filed", async () => {
  await filing([])(paper());
  expect(asked).toEqual([]);
});

test("what couldn't be filed is said, and its file taken back", async () => {
  refusal = 403;
  await filing([4])(paper());
  await screen.findByText(/^The copy of the plan isn't in the patient's images\. /);
  await waitFor(() => expect(asked).toHaveLength(3));
  expect(asked[2]?.body).toEqual({ FileKey: expect.any(String) });
});
